import dotenv from 'dotenv';
import express from 'express';
import { createHash } from 'crypto';
import { MongoClient, type Collection } from 'mongodb';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { AGRI_INPUT_CATALOG } from './src/data/agriData.ts';
import type {
  GovernmentVegetablePrice,
  GovernmentVegetablePriceResponse,
} from './src/types.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '10mb' }));

const OGD_RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';
const OGD_RESOURCE_URL = `https://data.gov.in/resource/${OGD_RESOURCE_ID}`;
const OGD_API_URL = `https://api.data.gov.in/resource/${OGD_RESOURCE_ID}`;
const VEGETABLE_COMMODITIES = new Set([
  'Potato',
  'Tomato',
  'Onion',
  'Brinjal',
  'Cauliflower',
  'Cabbage',
  'Green Chilli',
  'Bhindi',
  'Carrot',
  'Cucumber',
  'Peas(Dry)',
  'Garlic',
  'Ginger',
  'Spinach',
]);
const vegetablePriceCache = new Map<
  string,
  { data: GovernmentVegetablePriceResponse; expiresAt: number }
>();

interface GovernmentPriceDocument extends GovernmentVegetablePrice {
  recordId: string;
  source: string;
  sourceUrl: string;
}

let governmentPriceCollectionPromise: Promise<Collection<GovernmentPriceDocument>> | null = null;

function getGovernmentPriceCollection(): Promise<Collection<GovernmentPriceDocument>> | null {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return null;

  if (!governmentPriceCollectionPromise) {
    governmentPriceCollectionPromise = (async () => {
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
      await client.connect();
      const collection = client
        .db(process.env.MONGODB_DATABASE?.trim() || 'kisan_sahayak')
        .collection<GovernmentPriceDocument>('government_mandi_prices');
      await collection.createIndex({ recordId: 1 }, { unique: true });
      await collection.createIndex({ commodity: 1, state: 1, district: 1, arrivalDateIso: 1 });
      return collection;
    })().catch((error: unknown) => {
      governmentPriceCollectionPromise = null;
      throw error;
    });
  }
  return governmentPriceCollectionPromise;
}

function parseGovernmentPrice(value: unknown): number | null {
  const normalized = String(value ?? '').replace(/,/g, '').trim();
  if (!normalized) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function parseArrivalDate(value: unknown): { display: string; iso: string } | null {
  const display = String(value ?? '').trim();
  const match = display.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) {
    const [, dayText, monthText, yearText] = match;
    const day = Number(dayText);
    const month = Number(monthText);
    const year = Number(yearText);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return { display, iso: date.toISOString().slice(0, 10) };
  }

  const isoMatch = display.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!isoMatch) return null;
  const date = new Date(`${display}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== display) return null;
  return { display, iso: date.toISOString().slice(0, 10) };
}

function priceRecordId(record: GovernmentVegetablePrice): string {
  return createHash('sha256')
    .update([
      record.commodity,
      record.variety,
      record.market,
      record.district,
      record.state,
      record.arrivalDateIso,
    ].join('|').toLowerCase())
    .digest('hex');
}

async function saveGovernmentPrices(
  records: GovernmentVegetablePrice[],
): Promise<GovernmentVegetablePriceResponse['historyStorage']> {
  let collectionPromise: Promise<Collection<GovernmentPriceDocument>> | null;
  try {
    collectionPromise = getGovernmentPriceCollection();
    if (!collectionPromise) {
      return {
        status: 'not-configured',
        message: 'MongoDB history is not enabled. Configure MONGODB_URI to save price history.',
      };
    }

    const collection = await collectionPromise;
    if (records.length === 0) {
      return { status: 'saved', message: 'MongoDB history is configured; this query returned no records to store.' };
    }

    await collection.bulkWrite(
      records.map((record) => ({
        updateOne: {
          filter: { recordId: priceRecordId(record) },
          update: {
            $set: {
              ...record,
              recordId: priceRecordId(record),
              source: 'Open Government Data Platform (data.gov.in)',
              sourceUrl: OGD_RESOURCE_URL,
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    return { status: 'saved', message: 'Official price history is being stored in MongoDB.' };
  } catch (error) {
    console.error('Government mandi price history could not be saved:', error instanceof Error ? error.name : 'Unknown error');
    return {
      status: 'failed',
      message: 'Official prices were fetched, but MongoDB history could not be saved. Check the server MongoDB connection.',
    };
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getErrorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

// ==================== GEMINI HELPERS ====================
const GEMINI_TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-2.1';

function getAi(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key ? new GoogleGenAI({ apiKey: key }) : null;
}

function geminiHttpStatus(err: unknown): number {
  const s = (err as { status?: number })?.status;
  return typeof s === 'number' ? s : 0;
}

function geminiUserMessage(err: unknown, fallback: string): { status: number; message: string } {
  const s = geminiHttpStatus(err);
  if (s === 429) {
    return {
      status: 429,
      message: 'Gemini API quota/billing limit reached. Enable billing or check model access and quota in Google AI Studio, then retry.',
    };
  }
  if (s === 404) {
    return {
      status: 503,
      message: 'The configured Gemini model is unavailable. Update GEMINI_TEXT_MODEL or GEMINI_IMAGE_MODEL in .env.local and restart.',
    };
  }
  if (s === 400 || s === 401 || s === 403) return { status: 403, message: 'Gemini API key invalid hai ya permission nahi hai. GEMINI_API_KEY check karo.' };
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return { status: 502, message: 'Request time out ho gayi. Dobara try karo.' };
  }
  return { status: 502, message: fallback };
}

function extractGroundingSources(res: any, defaultTitle: string) {
  const chunks: any[] = res?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  return chunks
    .filter((c) => typeof c?.web?.uri === 'string')
    .map((c) => ({ title: c.web.title || defaultTitle, uri: c.web.uri as string }))
    .filter((s, i, list) => list.findIndex((x) => x.uri === s.uri) === i)
    .slice(0, 6);
}

function parseJsonLoose(text: string): any {
  const cleaned = text.replace(/```json|```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
}

// Generic helper: send any prompt to Gemini and get text back
async function askGemini(prompt: string, model = 'gemini-2.5-flash'): Promise<string> {
  const ai = getAi();
  if (!ai) throw new Error('GEMINI_API_KEY is not configured on the server.');

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
    });

    return response.text ?? '';
  } catch (error: any) {
    console.error('Gemini API Error:', getErrorText(error));

    if (error.status === 429) {
      return 'API limit reached. Please try again later.';
    }

    if (error.status === 503) {
      return 'AI service temporarily unavailable.';
    }

    if (error.status === 404) {
      return 'Please check Gemini model and API endpoint.';
    }

    throw error;
  }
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

// ==================== 2. MANDI PRICES (Gemini + Google Search grounding) ====================
async function fetchMandiPricesPayload(crop: string, district: string, state: string, lang: 'en' | 'hi') {
  const ai = getAi();
  if (!ai) throw new Error('GEMINI_API_KEY is not configured on the server.');

  const todayIso = new Date().toISOString().slice(0, 10);
  const prompt =
    `Search the web for current Agmarknet, eNAM, or official Indian APMC mandi prices for ${crop} ` +
    `in or near ${district}, ${state}, India, in INR per quintal. Today is ${todayIso}. ` +
    `Prefer official government sources and never invent prices. If you cannot verify a price, omit that mandi. ` +
    `Return 4 to 6 nearby mandi records when sources support them. ` +
    `Write summary and mspNote in ${lang === 'hi' ? 'simple Hindi in Devanagari' : 'clear English'}.\n` +
    `Respond with ONLY valid JSON, no markdown, in exactly this shape:\n` +
    `{"summary":"","mspNote":"","records":[{"crop":"","mandi":"","district":"","state":"","min_price":0,"max_price":0,"modal_price":0,"date":"","variety":""}]}`;

  const res = await ai.models.generateContent({
    model: GEMINI_TEXT_MODEL,
    contents: prompt,
    config: { tools: [{ googleSearch: {} }], abortSignal: AbortSignal.timeout(120_000) },
  });

  const text = res.text;
  if (!text) throw new Error('Could not read the mandi price response.');
  const parsed = parseJsonLoose(text) as {
    summary: string;
    mspNote: string;
    records: Array<Record<string, unknown>>;
  };
  const sources = extractGroundingSources(res, 'Market Source');

  return {
    crop,
    district,
    state,
    fetchedAt: new Date().toISOString(),
    summary: parsed.summary ?? '',
    mspNote: parsed.mspNote ?? '',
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
    const isKeyError = text.includes('GEMINI_API_KEY');
    const mapped = geminiUserMessage(err, 'Live mandi prices fetch nahi ho paaye. Thodi der baad try karo.');
    const notConfigured = text.includes('not configured');
    const status = isKeyError ? (notConfigured ? 503 : 403) : mapped.status;
    const message = isKeyError
      ? 'Gemini API key set nahi hai. .env.local mein GEMINI_API_KEY add karo aur server restart karo.'
      : mapped.message;
    console.error('Mandi prices API error:', isKeyError ? 'Gemini key config issue.' : text);
    res.status(status).json({ error: message, code: status === 429 ? 'RESOURCE_EXHAUSTED' : 'UPSTREAM_ERROR' });
  }
});

app.get('/api/government/vegetable-prices', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const commodity = typeof req.query.commodity === 'string' ? req.query.commodity.trim() : '';
  const state = typeof req.query.state === 'string' ? req.query.state.trim().slice(0, 80) : '';
  const district = typeof req.query.district === 'string' ? req.query.district.trim().slice(0, 80) : '';
  const market = typeof req.query.market === 'string' ? req.query.market.trim().slice(0, 100) : '';
  const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';

  if (!VEGETABLE_COMMODITIES.has(commodity)) {
    res.status(400).json({ error: 'Select a supported vegetable commodity.' });
    return;
  }
  if (!state || !district) {
    res.status(400).json({ error: 'State and district are required to search official mandi prices.' });
    return;
  }
  if (date && !parseArrivalDate(date)) {
    res.status(400).json({ error: 'Date must use the YYYY-MM-DD format.' });
    return;
  }

  const apiKey = process.env.DATA_GOV_IN_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      error: 'Official mandi data is not configured. Add DATA_GOV_IN_API_KEY to .env.local and restart the server.',
      code: 'OGD_NOT_CONFIGURED',
    });
    return;
  }

  const cacheKey = [commodity, state, district, market, date].join('|').toLowerCase();
  const cached = vegetablePriceCache.get(cacheKey);
  if (req.query.refresh !== 'true' && cached && cached.expiresAt > Date.now()) {
    res.json(cached.data);
    return;
  }

  try {
    const url = new URL(OGD_API_URL);
    url.searchParams.set('api-key', apiKey);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1000');
    url.searchParams.set('filters[commodity]', commodity);
    url.searchParams.set('filters[state]', state);
    url.searchParams.set('filters[district]', district);
    if (market) url.searchParams.set('filters[market]', market);
    if (date) {
      const [year, month, day] = date.split('-');
      url.searchParams.set('filters[arrival_date]', `${Number(day)}/${Number(month)}/${year}`);
    }

    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        res.status(502).json({
          error: 'The official data.gov.in API rejected the configured key or access. Check DATA_GOV_IN_API_KEY and the dataset subscription.',
          code: 'OGD_ACCESS_ERROR',
        });
        return;
      }
      if (response.status === 429) {
        res.status(503).json({
          error: 'The official data.gov.in service rate limit was reached. Please retry later.',
          code: 'OGD_RATE_LIMIT',
        });
        return;
      }
      res.status(502).json({
        error: 'The official data.gov.in service is temporarily unavailable.',
        code: 'OGD_UPSTREAM_ERROR',
      });
      return;
    }

    const payload = await response.json() as { records?: Array<Record<string, unknown>> };
    const retrievedAt = new Date().toISOString();
    const records: GovernmentVegetablePrice[] = (Array.isArray(payload.records) ? payload.records : [])
      .map((row) => {
        const arrival = parseArrivalDate(row.arrival_date);
        const minPrice = parseGovernmentPrice(row.min_price);
        const maxPrice = parseGovernmentPrice(row.max_price);
        const modalPrice = parseGovernmentPrice(row.modal_price);
        const marketName = String(row.market ?? '').trim();
        const actualDistrict = String(row.district ?? '').trim();
        const actualState = String(row.state ?? '').trim();
        const actualCommodity = String(row.commodity ?? '').trim();
        if (
          !arrival ||
          minPrice === null ||
          maxPrice === null ||
          modalPrice === null ||
          !marketName ||
          !actualDistrict ||
          !actualState ||
          !actualCommodity
        ) {
          return null;
        }

        const record: GovernmentVegetablePrice = {
          id: '',
          commodity: actualCommodity,
          variety: String(row.variety ?? '').trim(),
          market: marketName,
          district: actualDistrict,
          state: actualState,
          minPrice,
          maxPrice,
          modalPrice,
          arrivalDate: arrival.display,
          arrivalDateIso: arrival.iso,
          retrievedAt,
        };
        record.id = priceRecordId(record);
        return record;
      })
      .filter((record): record is GovernmentVegetablePrice => record !== null);

    const historyStorage = await saveGovernmentPrices(records);
    const result: GovernmentVegetablePriceResponse = {
      commodity,
      district,
      state,
      retrievedAt,
      source: 'Open Government Data Platform (data.gov.in)',
      sourceUrl: OGD_RESOURCE_URL,
      records,
      historyStorage,
    };
    vegetablePriceCache.set(cacheKey, { data: result, expiresAt: Date.now() + 15 * 60 * 1000 });
    res.json(result);
  } catch (error) {
    console.error('Official vegetable mandi prices request failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(502).json({
      error: 'Could not retrieve official mandi prices. Check the server connection and retry.',
      code: 'OGD_REQUEST_FAILED',
    });
  }
});

app.get('/api/government/vegetable-price-history', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const commodity = typeof req.query.commodity === 'string' ? req.query.commodity.trim() : '';
  const state = typeof req.query.state === 'string' ? req.query.state.trim().slice(0, 80) : '';
  const district = typeof req.query.district === 'string' ? req.query.district.trim().slice(0, 80) : '';

  if (!VEGETABLE_COMMODITIES.has(commodity) || !state || !district) {
    res.status(400).json({ error: 'A supported commodity, state, and district are required.' });
    return;
  }

  try {
    const collectionPromise = getGovernmentPriceCollection();
    if (!collectionPromise) {
      res.status(503).json({
        status: 'not-configured',
        records: [],
        message: 'Price history is unavailable until MONGODB_URI is configured on the server.',
      });
      return;
    }

    const collection = await collectionPromise;
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const records = await collection
      .find({
        commodity: new RegExp(`^${escapeRegex(commodity)}$`, 'i'),
        state: new RegExp(`^${escapeRegex(state)}$`, 'i'),
        district: new RegExp(`^${escapeRegex(district)}$`, 'i'),
        arrivalDateIso: { $gte: since },
      })
      .sort({ arrivalDateIso: 1, market: 1 })
      .limit(1000)
      .toArray();

    res.json({
      status: 'available',
      records: records.map(({ recordId: _recordId, source: _source, sourceUrl: _sourceUrl, ...record }) => record),
    });
  } catch (error) {
    console.error('Government mandi price history could not be loaded:', error instanceof Error ? error.name : 'Unknown error');
    res.status(503).json({
      status: 'failed',
      records: [],
      message: 'Could not read government price history from MongoDB. Check the server database connection.',
    });
  }
});

// ==================== 3. DISEASE & PEST DETECTION (Gemini Vision) ====================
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

  const ai = getAi();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is missing. Add GEMINI_API_KEY to .env.local and restart the server.',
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
    const result = await ai.models.generateContent({
      model: GEMINI_TEXT_MODEL,
      contents: [
        {
          role: 'user',
          parts: [{ inlineData: { mimeType: safeMime, data: imageBase64 } }, { text: promptText }],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cropDetected: { type: Type.STRING },
            diseaseName: { type: Type.STRING },
            isHealthy: { type: Type.BOOLEAN },
            confidence: { type: Type.INTEGER },
            severity: { type: Type.STRING },
            symptoms: { type: Type.ARRAY, items: { type: Type.STRING } },
            organicRemedy: { type: Type.STRING },
            chemicalRemedy: { type: Type.STRING },
            dosage: { type: Type.STRING },
            preventiveSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
            expertNote: { type: Type.STRING },
          },
          required: [
            'cropDetected', 'diseaseName', 'isHealthy', 'confidence', 'severity', 'symptoms',
            'organicRemedy', 'chemicalRemedy', 'dosage', 'preventiveSteps', 'expertNote',
          ],
        },
        abortSignal: AbortSignal.timeout(120_000),
      },
    });

    if (!result.text) {
      res.status(502).json({ error: 'Could not read the crop analysis. Please try again.' });
      return;
    }
    res.json(JSON.parse(result.text));
  } catch (err) {
    console.error('Disease detection request failed:', getErrorText(err));
    const m = geminiUserMessage(err, 'Crop photo analyze nahi ho paayi. Dobara try karo.');
    res.status(m.status).json({ error: m.message });
  }
});

// ==================== AI IMAGE GENERATION (Gemini Interactions API) ====================
app.post('/api/generate-image', async (req, res) => {
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) {
    res.status(400).json({ error: 'Enter an image description up to 2,000 characters.' });
    return;
  }

  const ai = getAi();
  if (!ai) {
    res.status(503).json({ error: 'Image generation is not configured. Add GEMINI_API_KEY to .env.local.' });
    return;
  }

  try {
    const result = await ai.interactions.create({
      model: GEMINI_IMAGE_MODEL,
      input: prompt,
    });

    const image = result.output_image;
    if (!image?.data) {
      res.status(502).json({ error: 'The image service returned no image. Please try again.' });
      return;
    }
    const mime = image.mime_type || 'image/png';
    res.json({ image: `data:${mime};base64,${image.data}` });
  } catch (err) {
    console.error('Image generation request failed:', getErrorText(err));
    const m = geminiUserMessage(err, 'Image service request complete nahi kar paayi. Dobara try karo.');
    res.status(m.status).json({ error: m.message });
  }
});

// ==================== 4. GOVERNMENT SCHEMES & SUBSIDIES SEARCH (Gemini + Google Search) ====================
app.post('/api/search-schemes', async (req, res) => {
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

  const ai = getAi();
  if (!ai) {
    res.status(503).json({
      error: 'Scheme search is not configured. Add GEMINI_API_KEY to .env.local and restart the server.',
      code: 'GEMINI_API_KEY_MISSING',
    });
    return;
  }

  try {
    const prompt =
      `An Indian farmer in ${state} with ${landAcres} acres of farmland asks: "${query}". ` +
      `Use web search to find current, accurate information on relevant Indian central and ${state} state agricultural schemes, subsidies, or Kisan Credit Card (KCC) rules. ` +
      `Prefer official government sources. Include eligibility for this landholding, documents, application steps, and dates only when verified. ` +
      `Never invent scheme details. Write in ${lang === 'hi' ? 'simple Hindi in Devanagari' : 'clear concise English'}, under 220 words.`;

    const result = await ai.models.generateContent({
      model: GEMINI_TEXT_MODEL,
      contents: prompt,
      config: { tools: [{ googleSearch: {} }], abortSignal: AbortSignal.timeout(120_000) },
    });

    const answer = result.text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'Could not read scheme search results. Please try again.' });
      return;
    }

    const sources = extractGroundingSources(result, 'Official Source');
    const payload = {
      answer,
      sources,
      grounded: sources.length > 0,
      searchQuotaLimited: false,
      fetchedAt: new Date().toISOString(),
    };
    schemesCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 60 * 60 * 1000 });
    res.json(payload);
  } catch (err) {
    console.error('Scheme search request failed:', getErrorText(err));
    const m = geminiUserMessage(err, 'Scheme search tak pahunch nahi paaye. Dobara try karo.');
    res.status(m.status).json({ error: m.message });
  }
});

// ==================== 5. VOICE EXPENSE/SALE PARSER (Gemini) ====================
app.post('/api/parse-voice-expense', async (req, res) => {
  const transcript = String(req.body?.transcript || '').trim().slice(0, 300);
  if (!transcript) {
    res.status(400).json({ error: 'Voice transcript is required.' });
    return;
  }

  const ai = getAi();
  if (!ai) {
    res.status(503).json({
      error: 'Voice ledger parsing is not configured. Add GEMINI_API_KEY to .env.local and restart the server.',
      code: 'GEMINI_API_KEY_MISSING',
    });
    return;
  }

  try {
    const result = await ai.models.generateContent({
      model: GEMINI_TEXT_MODEL,
      contents:
        `Parse this Indian farmer's voice note (Hindi, Hinglish, or English) into a structured farm ledger entry:\n` +
        `"${transcript}"\n` +
        `Examples:\n` +
        `- "Aaj 500 rupaye ka khad kharida gehu ke liye" -> entryType: "expense", category: "Fertilizer", cropName: "Wheat", amount: 500\n` +
        `- "Sold 10 quintal paddy at 2300" -> entryType: "sale", category: "Harvest Sale", cropName: "Paddy", quantity: 10, rate: 2300, amount: 23000\n` +
        `If crop is not mentioned, default cropName to "General Farm". If category is unclear, choose from: Seeds, Fertilizer, Pesticide, Labor, Diesel & Tractor, Irrigation, Harvest Sale, Other. ` +
        `Use 0 for quantity or rate when not applicable.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            entryType: { type: Type.STRING, enum: ['expense', 'sale'] },
            cropName: { type: Type.STRING },
            category: { type: Type.STRING },
            amount: { type: Type.NUMBER },
            quantity: { type: Type.NUMBER },
            rate: { type: Type.NUMBER },
            notes: { type: Type.STRING },
          },
          required: ['entryType', 'cropName', 'category', 'amount', 'quantity', 'rate', 'notes'],
        },
        abortSignal: AbortSignal.timeout(60_000),
      },
    });

    if (!result.text) {
      res.status(502).json({ error: 'Could not read the voice entry. Please try again.' });
      return;
    }
    res.json(JSON.parse(result.text));
  } catch (err) {
    console.error('Voice parsing request failed:', getErrorText(err));
    const m = geminiUserMessage(err, 'Voice entry parse nahi ho paayi. Dobara try karo.');
    res.status(m.status).json({ error: m.message });
  }
});

// ==================== GENERIC AI ASK (uses askGemini helper) ====================
app.post('/api/ask-ai', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim().slice(0, 2000);
  if (!prompt) {
    res.status(400).json({ error: 'Prompt is required.' });
    return;
  }

  try {
    const answer = await askGemini(prompt);
    res.json({ answer });
  } catch (err) {
    const m = geminiUserMessage(err, 'AI request complete nahi ho paayi. Dobara try karo.');
    res.status(m.status).json({ error: m.message });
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