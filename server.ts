import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { AGRI_INPUT_CATALOG } from './src/data/agriData.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '10mb' }));

// Shared server-side Gemini client
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 429) return true;
  const text = getErrorText(err);
  return text.includes('RESOURCE_EXHAUSTED') || text.includes('"code":429') || text.toLowerCase().includes('quota');
}

function isTransientServerError(err: unknown): boolean {
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 503 || status === 500) return true;
  const text = getErrorText(err);
  return text.includes('UNAVAILABLE') || text.includes('ECONNRESET') || text.includes('ETIMEDOUT');
}

function formatGeminiError(err: unknown, fallback: string): { status: number; message: string; code: string } {
  const text = getErrorText(err);
  if (isQuotaOrRateLimitError(err)) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'AI request quota limit was reached. Please wait a moment and try again, or attach a billing-enabled API key in Settings > Secrets for higher limits.',
    };
  }
  if (text.includes('API_KEY_INVALID') || text.includes('PERMISSION_DENIED') || text.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message: 'Gemini API key is missing or invalid. Please check your API key in Settings > Secrets.',
    };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: fallback,
  };
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isTransientServerError(err)) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

// Simple in-memory caches (1–2 hours) and in-flight deduping to reduce upstream quota load
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const weatherCache = new Map<string, CacheEntry<unknown>>();
const mandiCache = new Map<string, CacheEntry<unknown>>();
const mandiInFlight = new Map<string, Promise<unknown>>();
const schemesCache = new Map<string, CacheEntry<unknown>>();

// Track when Google Search Grounding hits 429 so we gracefully fall back without hammering quota
let searchGroundingCooldownUntil = 0;

// ==================== 1. WEATHER API (Open-Meteo + Retry + MET Norway Live Fallback + Rain Alert) ====================
const weatherInFlight = new Map<string, Promise<unknown>>();

function mapMetSymbolToWmo(symbolCode: string): number {
  const s = (symbolCode || '').toLowerCase();
  if (s.includes('thunder')) return 95;
  if (s.includes('heavyrain') || s.includes('rainshowers')) return 65;
  if (s.includes('rain')) return 61;
  if (s.includes('sleet') || s.includes('drizzle')) return 51;
  if (s.includes('fog')) return 45;
  if (s.includes('cloudy') && !s.includes('partly')) return 3;
  if (s.includes('partlycloudy') || s.includes('fair')) return 2;
  return 0;
}

function estimateRainProb(symbolCode: string, rainMm: number): number {
  const s = (symbolCode || '').toLowerCase();
  if (rainMm >= 8 || s.includes('heavyrain') || s.includes('thunder')) return 85;
  if (rainMm >= 2 || s.includes('rain')) return 65;
  if (rainMm > 0 || s.includes('drizzle') || s.includes('showers')) return 40;
  if (s.includes('cloudy')) return 15;
  return 5;
}

async function fetchFromOpenMeteo(lat: number, lng: number) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max` +
    `&timezone=auto&forecast_days=7`;

  let lastStatus = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (response.ok) {
      const raw = await response.json();
      const dailyTimes: string[] = raw.daily?.time ?? [];
      const daily = dailyTimes.map((date: string, i: number) => ({
        date,
        weatherCode: raw.daily?.weather_code?.[i] ?? 0,
        tempMax: Math.round(raw.daily?.temperature_2m_max?.[i] ?? 0),
        tempMin: Math.round(raw.daily?.temperature_2m_min?.[i] ?? 0),
        rainProb: raw.daily?.precipitation_probability_max?.[i] ?? 0,
        rainMm: Number((raw.daily?.precipitation_sum?.[i] ?? 0).toFixed(1)),
        windMax: Math.round(raw.daily?.wind_speed_10m_max?.[i] ?? 0),
      }));

      const tomorrowRainProb = daily[1]?.rainProb ?? 0;
      return {
        lat,
        lng,
        fetchedAt: new Date().toISOString(),
        current: {
          temp: Math.round(raw.current?.temperature_2m ?? 0),
          feelsLike: Math.round(raw.current?.apparent_temperature ?? 0),
          humidity: Math.round(raw.current?.relative_humidity_2m ?? 0),
          windSpeed: Math.round(raw.current?.wind_speed_10m ?? 0),
          precipitation: Number((raw.current?.precipitation ?? 0).toFixed(1)),
          weatherCode: raw.current?.weather_code ?? 0,
        },
        daily,
        rainAlert: tomorrowRainProb >= 60,
        tomorrowRainProb,
      };
    }

    lastStatus = response.status;
    if ((response.status === 502 || response.status === 503 || response.status === 504 || response.status === 429) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 500));
      continue;
    }
    break;
  }

  throw new Error(`Open-Meteo returned HTTP ${lastStatus}`);
}

async function fetchFromMetNorway(lat: number, lng: number) {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'KisanSahayak/1.0 (+https://kisansahayak.local)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!response.ok) {
    throw new Error(`MET Norway returned HTTP ${response.status}`);
  }

  interface MetTimeseriesEntry {
    time: string;
    data?: {
      instant?: {
        details?: {
          air_temperature?: number;
          relative_humidity?: number;
          wind_speed?: number;
        };
      };
      next_1_hours?: {
        summary?: { symbol_code?: string };
        details?: { precipitation_amount?: number };
      };
      next_6_hours?: {
        summary?: { symbol_code?: string };
        details?: { precipitation_amount?: number };
      };
    };
  }

  const raw = (await response.json()) as { properties?: { timeseries?: MetTimeseriesEntry[] } };
  const series = raw.properties?.timeseries ?? [];
  if (series.length === 0) {
    throw new Error('MET Norway returned empty forecast');
  }

  const first = series[0];
  const currentTemp = Math.round(first.data?.instant?.details?.air_temperature ?? 25);
  const currentHumidity = Math.round(first.data?.instant?.details?.relative_humidity ?? 55);
  const currentWindKmh = Math.round((first.data?.instant?.details?.wind_speed ?? 2) * 3.6);
  const currentSymbol =
    first.data?.next_1_hours?.summary?.symbol_code ||
    first.data?.next_6_hours?.summary?.symbol_code ||
    'clearsky_day';
  const currentPrecip = Number(
    (
      first.data?.next_1_hours?.details?.precipitation_amount ??
      first.data?.next_6_hours?.details?.precipitation_amount ??
      0
    ).toFixed(1)
  );

  const byDate = new Map<
    string,
    { temps: number[]; windKmh: number[]; rainMm: number; symbols: string[] }
  >();

  for (const item of series) {
    const date = item.time.slice(0, 10);
    const bucket = byDate.get(date) ?? { temps: [], windKmh: [], rainMm: 0, symbols: [] };
    const tVal = item.data?.instant?.details?.air_temperature;
    const wVal = item.data?.instant?.details?.wind_speed;
    if (typeof tVal === 'number') bucket.temps.push(tVal);
    if (typeof wVal === 'number') bucket.windKmh.push(wVal * 3.6);
    const p1 = item.data?.next_1_hours?.details?.precipitation_amount;
    const p6 = item.data?.next_6_hours?.details?.precipitation_amount;
    if (typeof p1 === 'number') bucket.rainMm += p1;
    else if (typeof p6 === 'number') bucket.rainMm += p6 / 2;
    const sym = item.data?.next_6_hours?.summary?.symbol_code || item.data?.next_1_hours?.summary?.symbol_code;
    if (sym) bucket.symbols.push(sym);
    byDate.set(date, bucket);
  }

  const daily = Array.from(byDate.entries())
    .slice(0, 7)
    .map(([date, b]) => {
      const tempMax = b.temps.length ? Math.round(Math.max(...b.temps)) : currentTemp;
      const tempMin = b.temps.length ? Math.round(Math.min(...b.temps)) : Math.max(currentTemp - 6, 5);
      const windMax = b.windKmh.length ? Math.round(Math.max(...b.windKmh)) : currentWindKmh;
      const rainMm = Number(b.rainMm.toFixed(1));
      const representativeSymbol =
        b.symbols.find((s) => s.includes('rain') || s.includes('thunder')) ||
        b.symbols[Math.floor(b.symbols.length / 2)] ||
        currentSymbol;
      return {
        date,
        weatherCode: mapMetSymbolToWmo(representativeSymbol),
        tempMax,
        tempMin,
        rainProb: estimateRainProb(representativeSymbol, rainMm),
        rainMm,
        windMax,
      };
    });

  const tomorrowRainProb = daily[1]?.rainProb ?? 0;

  return {
    lat,
    lng,
    fetchedAt: new Date().toISOString(),
    current: {
      temp: currentTemp,
      feelsLike: currentTemp,
      humidity: currentHumidity,
      windSpeed: currentWindKmh,
      precipitation: currentPrecip,
      weatherCode: mapMetSymbolToWmo(currentSymbol),
    },
    daily,
    rainAlert: tomorrowRainProb >= 60,
    tomorrowRainProb,
  };
}

app.get('/api/weather', async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
      return;
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = weatherCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    let pending = weatherInFlight.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        try {
          return await fetchFromOpenMeteo(lat, lng);
        } catch (openMeteoErr) {
          console.warn('Open-Meteo unavailable; switching to live MET Norway fallback:', getErrorText(openMeteoErr));
          return await fetchFromMetNorway(lat, lng);
        }
      })().finally(() => {
        weatherInFlight.delete(cacheKey);
      });
      weatherInFlight.set(cacheKey, pending);
    }

    const payload = await pending;
    weatherCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 2 * 60 * 60 * 1000 });
    res.json(payload);
  } catch (err) {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const stale = weatherCache.get(cacheKey);
    if (stale) {
      res.json(stale.data);
      return;
    }
    console.warn('Weather providers temporarily unreachable:', getErrorText(err));
    res.status(503).json({
      error: 'Live weather providers are temporarily busy. Please tap Update in a moment.',
    });
  }
});

// ==================== 2. MANDI PRICES (OpenAI Responses API + Web Search) ====================
async function fetchMandiPricesPayload(crop: string, district: string, state: string, lang: 'en' | 'hi') {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured on the server.');
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env.OPENAI_SEARCH_MODEL || 'gpt-6.2-astra',
      tools: [{ type: 'web_search' }],
      include: ['web_search_call.action.sources'],
      input:
        `Search the web for current Agmarknet, eNAM, or official Indian APMC mandi prices for ${crop} ` +
        `in or near ${district}, ${state}, India, in INR per quintal. Today is ${todayIso}. ` +
        `Use current sources, prefer official government sources, and do not invent prices. ` +
        `If you cannot verify a price, omit that mandi rather than estimate it. Return 4 to 6 nearby mandi records when sources support them. ` +
        `Write summary and MSP note in ${lang === 'hi' ? 'simple Hindi in Devanagari' : 'clear English'}.`,
      text: {
        format: {
          type: 'json_schema',
          name: 'mandi_prices',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              mspNote: { type: 'string' },
              records: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    crop: { type: 'string' },
                    mandi: { type: 'string' },
                    district: { type: 'string' },
                    state: { type: 'string' },
                    min_price: { type: 'integer' },
                    max_price: { type: 'integer' },
                    modal_price: { type: 'integer' },
                    date: { type: 'string' },
                    variety: { type: 'string' },
                  },
                  required: ['crop', 'mandi', 'district', 'state', 'min_price', 'max_price', 'modal_price', 'date', 'variety'],
                  additionalProperties: false,
                },
              },
            },
            required: ['summary', 'mspNote', 'records'],
            additionalProperties: false,
          },
        },
      },
    }),
    signal: AbortSignal.timeout(120_000),
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('OPENAI_API_KEY is invalid or does not have permission.');
    }
    if (response.status === 429) {
      throw new Error('OpenAI API rate limit or usage quota was reached.');
    }
    console.error(`Mandi search API returned HTTP ${response.status}.`);
    throw new Error('The live mandi search service could not complete the request.');
  }

  const result = (await response.json()) as {
    output?: Array<{
      type?: string;
      action?: { sources?: Array<{ title?: string; url?: string }> };
      content?: Array<{
        type?: string;
        text?: string;
        annotations?: Array<{ type?: string; title?: string; url?: string }>;
      }>;
    }>;
  };
  const messageContent = result.output
    ?.filter((item) => item.type === 'message')
    .flatMap((item) => item.content ?? [])
    .find((item) => item.type === 'output_text');
  if (!messageContent?.text) {
    throw new Error('Could not read the structured mandi price response.');
  }

  const parsed = JSON.parse(messageContent.text) as {
    summary: string;
    mspNote: string;
    records: Array<Record<string, unknown>>;
  };
  const sourceCandidates = [
    ...(result.output ?? []).flatMap((item) => item.action?.sources ?? []),
    ...(messageContent.annotations ?? []),
  ];
  const sources = sourceCandidates
    .filter((source): source is { title?: string; url: string } => typeof source.url === 'string')
    .map((source) => ({ title: source.title || 'Market Source', uri: source.url }))
    .filter((source, index, list) => list.findIndex((candidate) => candidate.uri === source.uri) === index)
    .slice(0, 6);

  return {
    crop,
    district,
    state,
    fetchedAt: new Date().toISOString(),
    summary: parsed.summary,
    mspNote: parsed.mspNote,
    records: Array.isArray(parsed.records) ? parsed.records : [],
    sources,
    grounded: sources.length > 0,
    searchQuotaLimited: false,
  };
}

app.get('/api/prices', async (req, res) => {
  try {
    const crop = String(req.query.crop || 'Wheat').trim().slice(0, 60);
    const district = String(req.query.district || 'Patna').trim().slice(0, 80);
    const state = String(req.query.state || 'Bihar').trim().slice(0, 80);
    const lang: 'en' | 'hi' = req.query.lang === 'hi' ? 'hi' : 'en';

    const cacheKey = `${crop.toLowerCase()}|${district.toLowerCase()}|${state.toLowerCase()}|${lang}`;
    const cached = mandiCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    let pending = mandiInFlight.get(cacheKey);
    if (!pending) {
      pending = fetchMandiPricesPayload(crop, district, state, lang).finally(() => {
        mandiInFlight.delete(cacheKey);
      });
      mandiInFlight.set(cacheKey, pending);
    }

    const payload = await pending;
    mandiCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 60 * 60 * 1000 });
    res.json(payload);
  } catch (err) {
    const text = getErrorText(err);
    const isQuota = text.includes('quota') || text.includes('rate limit');
    const isKeyError = text.includes('OPENAI_API_KEY');
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    const status = isQuota ? 429 : isKeyError ? (text.includes('not configured') ? 503 : 403) : 502;
    const message = isQuota
      ? 'OpenAI API usage limit reached. Check your API billing or try again later.'
      : isKeyError
        ? text.includes('not configured')
          ? 'OpenAI API key is not configured. Add OPENAI_API_KEY to .env.local and restart the server.'
          : 'OpenAI API key is invalid. Add a valid OPENAI_API_KEY to .env.local and restart the server.'
        : timedOut
          ? 'Live mandi search timed out. Please try again.'
          : 'Failed to fetch live mandi prices. Please try again shortly.';
    console.error('Mandi prices API error:', isKeyError ? 'OpenAI API key configuration issue.' : text);
    res.status(status).json({ error: message, code: isQuota ? 'RESOURCE_EXHAUSTED' : isKeyError ? 'OPENAI_API_KEY_ERROR' : 'UPSTREAM_ERROR' });
  }
});

// ==================== 3. DISEASE & PEST DETECTION (OpenAI Vision) ====================
app.post('/api/disease-detect', async (req, res) => {
  const { imageBase64, mimeType, cropHint, lang } = req.body ?? {};
  if (typeof imageBase64 !== 'string' || imageBase64.length < 100) {
    res.status(400).json({ error: 'A valid leaf or plant image is required.' });
    return;
  }
  if (imageBase64.length > 8_000_000) {
    res.status(413).json({ error: 'The image is too large. Please choose a smaller photo.' });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: 'OpenAI API key is missing. Add OPENAI_API_KEY to .env.local and restart the server.',
      code: 'API_KEY_MISSING',
    });
    return;
  }

  const safeMime = ['image/jpeg', 'image/png', 'image/webp'].includes(mimeType) ? mimeType : 'image/jpeg';
  const isHindi = lang === 'hi';
  const promptText =
    `You are an experienced Indian Krishi Vigyan Kendra (KVK) plant pathologist. ` +
    `Examine this crop leaf/plant photo carefully${cropHint ? ` (farmer suspects crop: ${String(cropHint).slice(0, 40)})` : ''}. ` +
    `Identify if the plant is healthy or affected by a specific fungal, bacterial, viral disease, pest, or nutrient deficiency. ` +
    `Provide practical, safe organic and chemical remedies. Never guess a chemical dosage; when uncertain, tell the farmer to follow the product label and consult a local KVK expert. ` +
    `Respond in ${isHindi ? 'simple, clear Hindi (Devanagari script)' : 'plain, farmer-friendly English'}. ` +
    `Be honest about visual uncertainty and give a confidence score from 0 to 100.`;

  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_VISION_MODEL || 'gpt-4.1-mini',
        input: [
          {
            role: 'user',
            content: [
              { type: 'input_text', text: promptText },
              {
                type: 'input_image',
                image_url: `data:${safeMime};base64,${imageBase64}`,
                detail: 'auto',
              },
            ],
          },
        ],
        text: {
          format: {
            type: 'json_schema',
            name: 'disease_analysis',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                cropDetected: { type: 'string' },
                diseaseName: { type: 'string' },
                isHealthy: { type: 'boolean' },
                confidence: { type: 'integer' },
                severity: { type: 'string' },
                symptoms: { type: 'array', items: { type: 'string' } },
                organicRemedy: { type: 'string' },
                chemicalRemedy: { type: 'string' },
                dosage: { type: 'string' },
                preventiveSteps: { type: 'array', items: { type: 'string' } },
                expertNote: { type: 'string' },
              },
              required: [
                'cropDetected',
                'diseaseName',
                'isHealthy',
                'confidence',
                'severity',
                'symptoms',
                'organicRemedy',
                'chemicalRemedy',
                'dosage',
                'preventiveSteps',
                'expertNote',
              ],
              additionalProperties: false,
            },
          },
        },
      }),
      signal: AbortSignal.timeout(120_000),
    });

    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? 'OpenAI API key is invalid or does not have permission. Check OPENAI_API_KEY.'
          : response.status === 429
            ? 'The OpenAI API rate limit or usage quota was reached. Please try again later.'
            : 'Could not analyze the crop photo. Please try again.';
      console.error(`Disease detection API returned HTTP ${response.status}.`);
      res.status(response.status === 429 ? 429 : 502).json({ error: message });
      return;
    }

    const result = (await response.json()) as {
      output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
    };
    const resultText = result.output
      ?.filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
      .find((item) => item.type === 'output_text')?.text;
    if (!resultText) {
      console.error('Disease detection API response did not contain structured output.');
      res.status(502).json({ error: 'Could not read the crop analysis. Please try again.' });
      return;
    }

    res.json(JSON.parse(resultText));
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    console.error('Disease detection request failed:', timedOut ? 'request timed out' : getErrorText(err));
    res.status(502).json({
      error: timedOut ? 'Crop analysis timed out. Please try again.' : 'Unable to reach the crop analysis service. Please try again.',
    });
  }
});

// ==================== AI IMAGE GENERATION ====================
app.post('/api/generate-image', async (req, res) => {
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) {
    res.status(400).json({ error: 'Enter an image description up to 2,000 characters.' });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'Image generation is not configured. Add OPENAI_API_KEY to .env.local.' });
    return;
  }

  try {
    const response = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2',
        prompt,
        size: '1024x1024',
        quality: 'medium',
        output_format: 'png',
        n: 1,
      }),
      signal: AbortSignal.timeout(120_000),
    });

    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? 'The image API key is invalid or does not have permission. Check OPENAI_API_KEY.'
          : response.status === 429
            ? 'The image API rate limit or usage quota was reached. Please try again later.'
            : 'The image service could not complete the request. Please try again.';
      console.error(`Image generation API returned HTTP ${response.status}.`);
      res.status(response.status === 429 ? 429 : 502).json({ error: message });
      return;
    }

    const result = (await response.json()) as { data?: Array<{ b64_json?: string }> };
    const imageBase64 = result.data?.[0]?.b64_json;
    if (!imageBase64) {
      console.error('Image generation API response did not contain image data.');
      res.status(502).json({ error: 'The image service returned no image. Please try again.' });
      return;
    }

    res.json({ image: `data:image/png;base64,${imageBase64}` });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    console.error('Image generation request failed:', timedOut ? 'request timed out' : getErrorText(err));
    res.status(502).json({
      error: timedOut ? 'Image generation timed out. Please try again.' : 'Unable to reach the image service. Please try again.',
    });
  }
});

// ==================== 4. GOVERNMENT SCHEMES & SUBSIDIES SEARCH (Search Grounding + Quota Fallback) ====================
app.post('/api/search-schemes', async (req, res) => {
  try {
    const query = String(req.body?.query || 'latest farmer subsidies and PM-KISAN update').trim().slice(0, 200);
    const state = String(req.body?.state || 'Bihar').trim().slice(0, 80);
    const landAcres = Number(req.body?.landAcres ?? 2);
    const lang = req.body?.lang === 'hi' ? 'hi' : 'en';

    const cacheKey = `${query.toLowerCase()}|${state.toLowerCase()}|${landAcres}|${lang}`;
    const cached = schemesCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    const ai = getGeminiClient();
    const prompt =
      `An Indian farmer in ${state} with ${landAcres} acres of farmland asks: "${query}". ` +
      `Provide accurate, practical information on relevant Indian central and ${state} state government agricultural schemes, subsidies, or Kisan Credit Card (KCC) loan rules. ` +
      `Write clearly in ${lang === 'hi' ? 'simple Hindi (Devanagari)' : 'clear concise English'}. ` +
      `Include eligibility highlights, required documents, and official government portal names (e.g., pmkisan.gov.in, pmfby.gov.in, state agri portal). Keep response under 220 words in clean short paragraphs/bullets.`;

    let answer = '';
    let sources: { title: string; uri: string }[] = [];
    let grounded = false;
    let searchQuotaLimited = false;

    const runStandard = async (quotaFlag: boolean) => {
      const resp = await withTransientRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );
      answer = (resp.text ?? '').trim();
      sources = [];
      grounded = false;
      searchQuotaLimited = quotaFlag;
    };

    if (Date.now() < searchGroundingCooldownUntil) {
      await runStandard(true);
    } else {
      try {
        const response = await withTransientRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              tools: [{ googleSearch: {} }],
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );
        answer = (response.text ?? '').trim();
        const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        sources = chunks
          .filter((c: { web?: { uri?: string; title?: string } }) => c.web?.uri)
          .map((c: { web?: { uri?: string; title?: string } }) => ({
            title: c.web?.title || 'Official Source',
            uri: c.web?.uri || '',
          }))
          .slice(0, 6);
        grounded = true;
      } catch (err) {
        if (isQuotaOrRateLimitError(err)) {
          searchGroundingCooldownUntil = Date.now() + 5 * 60 * 1000;
          console.warn('Google Search Grounding quota reached for /api/search-schemes; falling back to standard Gemini 4 Hydrogen.');
          await runStandard(true);
        } else {
          throw err;
        }
      }
    }

    const payload = {
      answer,
      sources,
      grounded,
      searchQuotaLimited,
      fetchedAt: new Date().toISOString(),
    };

    schemesCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 60 * 60 * 1000 });
    res.json(payload);
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to search schemes. Please try again shortly.');
    console.error(`Schemes search API error (${formatted.code}):`, getErrorText(err));
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// ==================== 5. VOICE EXPENSE/SALE PARSER (Gemini 4 Hydrogen) ====================
app.post('/api/parse-voice-expense', async (req, res) => {
  try {
    const transcript = String(req.body?.transcript || '').trim().slice(0, 300);
    if (!transcript) {
      res.status(400).json({ error: 'Voice transcript is required.' });
      return;
    }

    const ai = getGeminiClient();
    const response = await withTransientRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          `Parse this Indian farmer's voice note (Hindi, Hinglish, or English) into a structured farm ledger entry:\n` +
          `"${transcript}"\n` +
          `Examples:\n` +
          `- "Aaj 500 rupaye ka khad kharida gehu ke liye" -> entryType: "expense", category: "Fertilizer", cropName: "Wheat", amount: 500\n` +
          `- "Sold 10 quintal paddy at 2300" -> entryType: "sale", category: "Harvest Sale", cropName: "Paddy", quantity: 10, rate: 2300, amount: 23000\n` +
          `If crop is not mentioned, default cropName to "General Farm". If category is unclear, choose from: Seeds, Fertilizer, Pesticide, Labor, Diesel & Tractor, Irrigation, Harvest Sale, Other.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              entryType: { type: Type.STRING, description: 'Must be "expense" or "sale"' },
              cropName: { type: Type.STRING, description: 'Crop name in English, e.g., Wheat, Rice, Mustard, General Farm' },
              category: { type: Type.STRING, description: 'Expense or sale category' },
              amount: { type: Type.NUMBER, description: 'Total amount in INR' },
              quantity: { type: Type.NUMBER, description: 'Quantity in quintals/bags if mentioned, else 0' },
              rate: { type: Type.NUMBER, description: 'Rate per unit if mentioned, else 0' },
              notes: { type: Type.STRING, description: 'Clean concise summary note' },
            },
            required: ['entryType', 'cropName', 'category', 'amount', 'quantity', 'rate', 'notes'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to parse voice entry. Please try again.');
    console.error(`Voice parse API error (${formatted.code}):`, getErrorText(err));
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// ==================== 6. SUPABASE ORDER DATABASE PROXY ====================
const DEFAULT_SUPABASE_URL = 'https://wtukggjihxcpdmmhmzok.supabase.co';
const ALLOWED_DELIVERY_TYPES = new Set(['shop_pickup', 'home_delivery']);
const CATALOG_BY_ID = new Map(AGRI_INPUT_CATALOG.map((item) => [item.id, item]));

function getSupabaseRestConfig():
  | { ok: true; origin: string; ordersEndpoint: string; headers: Record<string, string> }
  | { ok: false; status: number; code: string; error: string } {
  const apiKey = (
    process.env.SUPABASE_API_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      error:
        'Supabase API key is not set on the server yet. Add SUPABASE_API_KEY in Settings -> Secrets to enable Supabase orders and authentication.',
    };
  }

  const rawUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      status: 500,
      code: 'SUPABASE_URL_INVALID',
      error: 'Configured SUPABASE_URL is not a valid HTTPS URL.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isAllowedSupabaseHost =
    parsed.protocol === 'https:' &&
    (host.endsWith('.supabase.co') || host.endsWith('.supabase.in')) &&
    host !== 'localhost' &&
    !host.startsWith('127.') &&
    !host.startsWith('10.') &&
    !host.startsWith('192.168.');

  if (!isAllowedSupabaseHost) {
    return {
      ok: false,
      status: 500,
      code: 'SUPABASE_URL_INVALID',
      error: 'SUPABASE_URL must be a valid https://*.supabase.co project URL.',
    };
  }

  const cleanOrigin = parsed.origin;
  const ordersEndpoint = `${cleanOrigin}/rest/v1/orders`;

  const headers: Record<string, string> = {
    apikey: apiKey,
    Accept: 'application/json',
  };
  if (apiKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return { ok: true, origin: cleanOrigin, ordersEndpoint, headers };
}

function formatSupabaseError(status: number, rawBody: string): { status: number; code: string; error: string } {
  let parsed: { code?: string; message?: string } | null = null;
  try {
    parsed = JSON.parse(rawBody) as { code?: string; message?: string };
  } catch {
    parsed = null;
  }

  const pgCode = parsed?.code || '';
  if (pgCode === 'PGRST205' || rawBody.includes('public.orders')) {
    return {
      status: 404,
      code: 'SUPABASE_TABLE_MISSING',
      error:
        'The public.orders table was not found in Supabase yet. Run supabase/orders_schema.sql once in your Supabase SQL Editor.',
    };
  }
  if (pgCode === '42501' || status === 401 || status === 403) {
    return {
      status: 403,
      code: 'SUPABASE_RLS_BLOCKED',
      error:
        'Supabase rejected the request due to permissions or Row Level Security. Verify your API key and RLS policies from supabase/orders_schema.sql.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    code: pgCode || 'SUPABASE_ERROR',
    error: parsed?.message || 'Unable to complete the order request with Supabase.',
  };
}

function sanitizeOrderString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

app.get('/api/orders', async (req, res) => {
  const cfg = getSupabaseRestConfig();
  if (!cfg.ok) {
    res.status(cfg.status).json({ code: cfg.code, error: cfg.error, orders: [] });
    return;
  }

  try {
    const rawLimit = Number(req.query.limit ?? 30);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 30;

    const params = new URLSearchParams();
    params.set('select', 'id,first_name,last_name,email,street_address,city,zip_code,product_name,total_amount,created_at');
    params.set('order', 'created_at.desc');
    params.set('limit', String(limit));

    const response = await fetch(`${cfg.ordersEndpoint}?${params.toString()}`, {
      method: 'GET',
      headers: cfg.headers,
    });

    const text = await response.text();
    if (!response.ok) {
      const formatted = formatSupabaseError(response.status, text);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.error, orders: [] });
      return;
    }

    const rows = JSON.parse(text);
    res.json({ orders: Array.isArray(rows) ? rows : [] });
  } catch (err) {
    console.error('Supabase GET /api/orders error:', getErrorText(err));
    res.status(502).json({ code: 'SUPABASE_NETWORK_ERROR', error: 'Could not reach Supabase right now.', orders: [] });
  }
});

app.post('/api/orders', async (req, res) => {
  const cfg = getSupabaseRestConfig();
  if (!cfg.ok) {
    res.status(cfg.status).json({ code: cfg.code, error: cfg.error });
    return;
  }

  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const firstName = sanitizeOrderString(body.first_name, 60);
    const lastName = sanitizeOrderString(body.last_name, 60);
    const email = sanitizeOrderString(body.email, 120).toLowerCase();
    const streetAddress = sanitizeOrderString(body.street_address, 240);
    const city = sanitizeOrderString(body.city, 80);
    const zipCode = sanitizeOrderString(body.zip_code, 12).replace(/[^a-zA-Z0-9-]/g, '');
    const deliveryType = sanitizeOrderString(body.delivery_type || 'home_delivery', 24);

    if (firstName.length < 1) {
      res.status(400).json({ error: 'First name is required.' });
      return;
    }
    if (lastName.length < 1) {
      res.status(400).json({ error: 'Last name is required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (streetAddress.length < 3) {
      res.status(400).json({ error: 'Street address is required.' });
      return;
    }
    if (city.length < 2) {
      res.status(400).json({ error: 'City is required.' });
      return;
    }
    if (!/^[a-zA-Z0-9-]{4,10}$/.test(zipCode)) {
      res.status(400).json({ error: 'Please enter a valid ZIP / PIN code.' });
      return;
    }
    if (!ALLOWED_DELIVERY_TYPES.has(deliveryType)) {
      res.status(400).json({ error: 'Invalid delivery option selected.' });
      return;
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0 || rawItems.length > 25) {
      res.status(400).json({ error: 'At least one cart item is required to place an order.' });
      return;
    }

    // Authoritatively validate items and compute pricing on the server from the trusted catalog
    const verifiedItems: Array<{ name: string; quantity: number; line_total: number }> = [];

    for (const entry of rawItems) {
      if (!entry || typeof entry !== 'object') {
        res.status(400).json({ error: 'Invalid cart item format.' });
        return;
      }
      const itemObj = entry as Record<string, unknown>;
      const productId = sanitizeOrderString(itemObj.product_id, 40);
      const qty = Math.trunc(Number(itemObj.quantity));
      const catalogItem = CATALOG_BY_ID.get(productId);
      if (!catalogItem || !Number.isFinite(qty) || qty < 1 || qty > 100) {
        res.status(400).json({ error: 'Cart contains an unrecognized product or invalid quantity.' });
        return;
      }
      verifiedItems.push({
        name: catalogItem.name,
        quantity: qty,
        line_total: catalogItem.price * qty,
      });
    }

    const subtotal = verifiedItems.reduce((sum, item) => sum + item.line_total, 0);
    const deliveryFee = deliveryType === 'home_delivery' && subtotal < 1500 ? 60 : 0;
    const totalAmount = subtotal + deliveryFee;
    const productName = verifiedItems.map((i) => `${i.name} × ${i.quantity}`).join(', ').slice(0, 500);

    // Payload matches the exact Supabase public.orders table columns
    const orderPayload = {
      first_name: firstName,
      last_name: lastName,
      email,
      street_address: streetAddress,
      city,
      zip_code: zipCode,
      product_name: productName,
      total_amount: totalAmount,
    };

    const response = await fetch(cfg.ordersEndpoint, {
      method: 'POST',
      headers: {
        ...cfg.headers,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(orderPayload),
    });

    const text = await response.text();
    if (!response.ok) {
      const formatted = formatSupabaseError(response.status, text);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.error });
      return;
    }

    const inserted = JSON.parse(text);
    const savedOrder = Array.isArray(inserted) ? inserted[0] : inserted;
    res.status(201).json({ order: savedOrder });
  } catch (err) {
    console.error('Supabase POST /api/orders error:', getErrorText(err));
    res.status(502).json({ code: 'SUPABASE_NETWORK_ERROR', error: 'Failed to submit order to Supabase.' });
  }
});

// ==================== 7. SUPABASE AUTH PROXY (EMAIL / PASSWORD) ====================
function normalizeSupabaseUser(raw: Record<string, unknown> | null | undefined) {
  if (!raw || typeof raw !== 'object') return null;
  const meta = (raw.user_metadata && typeof raw.user_metadata === 'object'
    ? raw.user_metadata
    : {}) as Record<string, unknown>;
  const fullName =
    typeof meta.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim().slice(0, 80)
      : typeof meta.name === 'string' && meta.name.trim()
        ? meta.name.trim().slice(0, 80)
        : null;
  return {
    id: String(raw.id || ''),
    email: typeof raw.email === 'string' && raw.email ? raw.email : null,
    phone: typeof raw.phone === 'string' && raw.phone ? (raw.phone.startsWith('+') ? raw.phone : `+${raw.phone}`) : null,
    fullName,
    phoneConfirmedAt: typeof raw.phone_confirmed_at === 'string' ? raw.phone_confirmed_at : null,
    emailConfirmedAt: typeof raw.email_confirmed_at === 'string' ? raw.email_confirmed_at : null,
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : null,
  };
}

function formatSupabaseAuthError(status: number, rawBody: string): { status: number; code: string; error: string } {
  let parsed: { error_code?: string; code?: string | number; msg?: string; message?: string; error_description?: string } | null = null;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    parsed = null;
  }

  const rawCode = String(parsed?.error_code || parsed?.code || '').toLowerCase();
  const rawMsg = String(parsed?.msg || parsed?.message || parsed?.error_description || '').trim();
  const lowerMsg = rawMsg.toLowerCase();

  if (rawCode.includes('over_request_rate_limit') || status === 429) {
    return {
      status: 429,
      code: 'AUTH_RATE_LIMITED',
      error: 'Too many login attempts. Please wait 60 seconds and try again.',
    };
  }
  if (rawCode.includes('invalid_credentials') || lowerMsg.includes('invalid login credentials')) {
    return {
      status: 401,
      code: 'INVALID_CREDENTIALS',
      error: 'Incorrect email or password. Please check your details and try again.',
    };
  }
  if (rawCode.includes('email_not_confirmed') || lowerMsg.includes('email not confirmed')) {
    return {
      status: 403,
      code: 'EMAIL_NOT_CONFIRMED',
      error: 'Please check your inbox and confirm your email address before logging in.',
    };
  }
  if (rawCode.includes('user_already_exists') || lowerMsg.includes('already registered')) {
    return {
      status: 409,
      code: 'USER_ALREADY_EXISTS',
      error: 'An account with this email already exists. Switch to Login instead.',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 502,
    code: rawCode || 'SUPABASE_AUTH_ERROR',
    error: rawMsg || 'Authentication request could not be completed right now.',
  };
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 10 && token.length < 4096 ? token : null;
}

app.post('/api/auth/signup', async (req, res) => {
  const cfg = getSupabaseRestConfig();
  if (!cfg.ok) {
    res.status(cfg.status).json({ code: cfg.code, error: cfg.error });
    return;
  }

  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const fullName = sanitizeOrderString(body.fullName, 80);
    const email = sanitizeOrderString(body.email, 120).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const metadata: Record<string, string> = { full_name: fullName };

    const response = await fetch(`${cfg.origin}/auth/v1/signup`, {
      method: 'POST',
      headers: {
        ...cfg.headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        password,
        data: metadata,
      }),
    });

    const text = await response.text();
    if (!response.ok) {
      const formatted = formatSupabaseAuthError(response.status, text);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.error });
      return;
    }

    const data = JSON.parse(text) as Record<string, unknown>;
    const accessToken = typeof data.access_token === 'string' ? data.access_token : '';
    const rawUser = (data.user as Record<string, unknown>) || (data.id ? data : null);
    const user = normalizeSupabaseUser(rawUser);

    if (accessToken && user) {
      res.status(201).json({
        requiresEmailConfirmation: false,
        session: {
          accessToken,
          tokenType: typeof data.token_type === 'string' ? data.token_type : 'bearer',
          expiresIn: typeof data.expires_in === 'number' ? data.expires_in : undefined,
          user,
        },
      });
      return;
    }

    res.status(201).json({
      requiresEmailConfirmation: true,
      user,
      message: 'Account created! Please check your email inbox to verify your account, then sign in.',
    });
  } catch (err) {
    console.error('Supabase POST /api/auth/signup error:', getErrorText(err));
    res.status(502).json({ code: 'SUPABASE_NETWORK_ERROR', error: 'Could not reach Supabase Auth right now.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const cfg = getSupabaseRestConfig();
  if (!cfg.ok) {
    res.status(cfg.status).json({ code: cfg.code, error: cfg.error });
    return;
  }

  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = sanitizeOrderString(body.email, 120).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 1 || password.length > 128) {
      res.status(400).json({ error: 'Please enter your password.' });
      return;
    }

    const response = await fetch(`${cfg.origin}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        ...cfg.headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });

    const text = await response.text();
    if (!response.ok) {
      const formatted = formatSupabaseAuthError(response.status, text);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.error });
      return;
    }

    const data = JSON.parse(text) as Record<string, unknown>;
    const user = normalizeSupabaseUser((data.user as Record<string, unknown>) || null);
    const accessToken = typeof data.access_token === 'string' ? data.access_token : '';

    if (!user || !accessToken) {
      res.status(502).json({ code: 'SESSION_MISSING', error: 'Sign in succeeded, but session token was missing.' });
      return;
    }

    res.json({
      session: {
        accessToken,
        tokenType: typeof data.token_type === 'string' ? data.token_type : 'bearer',
        expiresIn: typeof data.expires_in === 'number' ? data.expires_in : undefined,
        user,
      },
    });
  } catch (err) {
    console.error('Supabase POST /api/auth/login error:', getErrorText(err));
    res.status(502).json({ code: 'SUPABASE_NETWORK_ERROR', error: 'Could not reach Supabase Auth right now.' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const cfg = getSupabaseRestConfig();
  if (!cfg.ok) {
    res.status(cfg.status).json({ code: cfg.code, error: cfg.error });
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Missing Bearer token.' });
    return;
  }

  try {
    const response = await fetch(`${cfg.origin}/auth/v1/user`, {
      method: 'GET',
      headers: {
        ...cfg.headers,
        Authorization: `Bearer ${token}`,
      },
    });

    const text = await response.text();
    if (!response.ok) {
      const formatted = formatSupabaseAuthError(response.status, text);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.error });
      return;
    }

    const user = normalizeSupabaseUser(JSON.parse(text) as Record<string, unknown>);
    res.json({ user });
  } catch (err) {
    console.error('Supabase GET /api/auth/me error:', getErrorText(err));
    res.status(502).json({ code: 'SUPABASE_NETWORK_ERROR', error: 'Could not verify session right now.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  const cfg = getSupabaseRestConfig();
  if (!cfg.ok) {
    res.json({ ok: true });
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.json({ ok: true });
    return;
  }

  try {
    await fetch(`${cfg.origin}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        ...cfg.headers,
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Ignore network failures during logout; client clears in-memory session regardless
  }
  res.json({ ok: true });
});

// ==================== VITE DEV / STATIC PRODUCTION SERVING ====================
const NO_HMR_VITE_CLIENT_SHIM = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || !queryToInject) return url;
  const [base, hash] = url.split('#');
  const sep = base.includes('?') ? '&' : '?';
  return base + sep + queryToInject + (hash ? '#' + hash : '');
}
export class ErrorOverlay extends HTMLElement {}
`;

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NO_HMR_VITE_CLIENT_SHIM);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kisan Sahayak server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
