import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Bell, CheckCircle2, ExternalLink, Landmark, RefreshCw, Search, Trash2, TrendingUp } from 'lucide-react';
import { cleanText, FIELD_LIMITS, loadPriceAlerts, makeSafeDocId, savePriceAlerts } from '../lib/localStore';
import { POPULAR_CROPS } from '../data/agriData';
import { loadFromOfflineCache, saveToOfflineCache } from '../hooks/usePWA';
import { DistrictOption, GpsState, Lang, MandiResponse, PriceAlertDoc } from '../types';
import { AgriMapPanel } from './AgriMapPanel';
import { GovernmentVegetablePricesView } from './GovernmentVegetablePricesView';

interface Props {
  lang: Lang;
  district: DistrictOption;
  gps?: GpsState;
  onLocateGps?: () => void;
  onToggleLiveGps?: () => void;
  onSpeak: (text: string) => void;
}

export const MandiPricesView: React.FC<Props> = ({
  lang,
  district,
  gps,
  onLocateGps,
  onToggleLiveGps,
  onSpeak,
}) => {
  const [selectedCrop, setSelectedCrop] = useState('Wheat');
  const [data, setData] = useState<MandiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usingCache, setUsingCache] = useState(false);
  const [showGovernmentVegetablePrices, setShowGovernmentVegetablePrices] = useState(false);

  // Price alerts persisted locally on device
  const [alerts, setAlerts] = useState<PriceAlertDoc[]>(() => loadPriceAlerts());
  const [targetPrice, setTargetPrice] = useState('2600');
  const [savingAlert, setSavingAlert] = useState(false);

  const fetchPrices = useCallback(async (crop: string, dist: DistrictOption) => {
    const cacheKey = `mandi_${crop}_${dist.district}_${lang}`;
    const cached = loadFromOfflineCache<MandiResponse>(cacheKey, 6 * 60 * 60 * 1000);
    if (cached) {
      setData(cached);
      setUsingCache(true);
    }

    if (!navigator.onLine) {
      if (!cached) {
        setError(lang === 'hi' ? 'ऑफ़लाइन हैं और कोई सहेजा गया भाव उपलब्ध नहीं है।' : 'You are offline and no cached rates exist for this crop yet.');
      }
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        crop,
        district: dist.district,
        state: dist.state,
        lang,
      });
      const res = await fetch(`/api/prices?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to fetch mandi rates');
      setData(json as MandiResponse);
      setUsingCache(false);
      saveToOfflineCache(cacheKey, json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load mandi prices');
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    fetchPrices(selectedCrop, district);
  }, [selectedCrop, district, fetchPrices]);

  const handleSaveAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = Number(targetPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0 || priceNum > 1000000) return;

    setSavingAlert(true);
    const alertId = makeSafeDocId('alert');
    const newAlert: PriceAlertDoc = {
      id: alertId,
      ownerId: 'local_farmer',
      crop: cleanText(selectedCrop, FIELD_LIMITS.crop) || 'Wheat',
      district: cleanText(district.district, FIELD_LIMITS.district) || 'Patna',
      targetPrice: priceNum,
      active: true,
    };
    const updated = [newAlert, ...alerts];
    setAlerts(updated);
    savePriceAlerts(updated);
    setSavingAlert(false);
  };

  const handleDeleteAlert = (id: string) => {
    const updated = alerts.filter((a) => a.id !== id);
    setAlerts(updated);
    savePriceAlerts(updated);
  };

  if (showGovernmentVegetablePrices) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setShowGovernmentVegetablePrices(false)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE4DA] bg-white px-4 text-sm font-semibold text-[#35463B] hover:bg-[#F3F7F2]"
        >
          <ArrowLeft className="h-4 w-4" />
          {lang === 'hi' ? 'मंडी भाव पर वापस जाएं' : 'Back to mandi prices'}
        </button>
        <GovernmentVegetablePricesView lang={lang} district={district} />
      </div>
    );
  }

  const highestModal = data?.records?.reduce((max, r) => Math.max(max, Number(r.modal_price || 0)), 0) ?? 0;

  return (
    <div className="space-y-6">
      {/* Header & Crop Filter Bar */}
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[#111B14]">
              {lang === 'hi' ? 'ताज़ा मंडी भाव' : 'Live Mandi Prices'}
            </h2>
            <p className="text-sm text-[#4A5D50] mt-1">
              {district.district}, {district.state} · {lang === 'hi' ? 'प्रति क्विंटल दर (₹)' : 'Rates in ₹ per Quintal (100 kg)'}
              {usingCache ? (lang === 'hi' ? ' · कैश डेटा' : ' · Cached offline copy') : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGovernmentVegetablePrices(true)}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#B7D2BB] bg-[#F3F7F2] px-4 py-2 text-sm font-semibold text-[#15663A] hover:bg-[#E5EFE4] whitespace-nowrap"
            >
              <Landmark className="h-4 w-4" />
              {lang === 'hi' ? 'सरकारी सब्ज़ी भाव' : 'Government vegetable prices'}
            </button>
            {data?.summary && (
              <button
                type="button"
                onClick={() => onSpeak(`${selectedCrop} mandi update. ${data.summary}`)}
                className="min-h-[48px] px-4 py-2 rounded-xl border border-[#DCE4DA] text-sm font-semibold text-[#111B14] hover:bg-[#F3F7F2] whitespace-nowrap"
              >
                {lang === 'hi' ? 'भाव सुनें' : 'Read Rates'}
              </button>
            )}
            <button
              type="button"
              onClick={() => fetchPrices(selectedCrop, district)}
              disabled={loading}
              className="inline-flex items-center gap-2 min-h-[48px] px-4 py-2 rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {lang === 'hi' ? 'ताज़ा भाव लाएं' : 'Refresh Live'}
            </button>
          </div>
        </div>

        {/* Interactive Crop Selector Buttons */}
        <div className="mt-5 -mx-1 px-1 flex flex-nowrap sm:flex-wrap gap-2 overflow-x-auto pb-1 sm:pb-0">
          {POPULAR_CROPS.map((c) => {
            const active = selectedCrop === c.en;
            return (
              <button
                key={c.en}
                type="button"
                onClick={() => setSelectedCrop(c.en)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#15663A] text-white'
                    : 'bg-[#F3F7F2] text-[#28382D] hover:bg-[#E5EFE4]'
                }`}
              >
                {lang === 'hi' ? `${c.hi} (${c.en})` : c.en}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Grid: Rates Table + Target Price Alert Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-2xl bg-white border border-[#DCE4DA] overflow-hidden">
            {error && data && (
              <div className="px-5 py-3 text-xs font-medium text-[#9A3412] bg-[#FFF7ED] border-b border-[#FED7AA]">
                {error}
              </div>
            )}
            {loading && !data ? (
              <div className="p-8 space-y-3">
                <div className="h-5 w-48 bg-[#EDF2EC] rounded animate-pulse" />
                <div className="h-10 w-full bg-[#F3F7F2] rounded animate-pulse" />
                <div className="h-10 w-full bg-[#F3F7F2] rounded animate-pulse" />
                <div className="h-10 w-full bg-[#F3F7F2] rounded animate-pulse" />
              </div>
            ) : error && !data ? (
              <div className="p-6 text-sm text-[#9A3412] bg-[#FFF7ED]">{error}</div>
            ) : data ? (
              <>
                {(data.summary || data.mspNote) && (
                  <div className="p-5 bg-[#F5F9F4] border-b border-[#E4EAE2] space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#15663A]">
                        <TrendingUp className="w-4 h-4 shrink-0" />
                        <span>{lang === 'hi' ? 'बाज़ार का रुझान' : 'Market Trend'}</span>
                      </div>
                      {data.searchQuotaLimited && (
                        <span className="text-xs font-medium text-[#854D0E] bg-[#FEFCE8] border border-[#FEF08A] px-2.5 py-0.5 rounded-md">
                          {lang === 'hi'
                            ? 'संदर्भ MSP/मंडी अनुमान · लाइव वेब सर्च सीमा पूरी'
                            : 'Reference MSP & Mandi Estimate · Live web search quota reached'}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#243329] leading-relaxed">{data.summary}</p>
                    {data.mspNote && (
                      <p className="text-xs font-medium text-[#4A5D50] pt-1">
                        {lang === 'hi' ? 'सरकारी MSP: ' : 'Govt MSP Reference: '}
                        {data.mspNote}
                      </p>
                    )}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E4EAE2] text-xs font-semibold text-[#546659]">
                        <th className="py-3.5 px-5">{lang === 'hi' ? 'मंडी / ज़िला' : 'Mandi & District'}</th>
                        <th className="py-3.5 px-4 text-right">{lang === 'hi' ? 'न्यूनतम' : 'Min (₹/q)'}</th>
                        <th className="py-3.5 px-4 text-right">{lang === 'hi' ? 'मॉडल भाव' : 'Modal (₹/q)'}</th>
                        <th className="py-3.5 px-5 text-right">{lang === 'hi' ? 'अधिकतम' : 'Max (₹/q)'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF3ED] text-sm">
                      {data.records.map((rec, idx) => (
                        <tr key={`${rec.mandi}_${idx}`} className="hover:bg-[#F9FBF8]">
                          <td className="py-3.5 px-5">
                            <p className="font-semibold text-[#111B14]">{rec.mandi}</p>
                            <p className="text-xs text-[#546659] mt-0.5">
                              {rec.district}, {rec.state} · {rec.variety || 'FAQ'} · {rec.date}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#4A5D50]">
                            ₹{Number(rec.min_price).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#15663A]">
                            ₹{Number(rec.modal_price).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono tabular-nums text-[#111B14]">
                            ₹{Number(rec.max_price).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {data.sources.length > 0 && (
                  <div className="px-5 py-3.5 border-t border-[#E4EAE2] bg-[#FAFCFA]">
                    <p className="text-xs font-semibold text-[#546659] flex items-center gap-1.5">
                      <Search className="w-3.5 h-3.5" />
                      {lang === 'hi' ? 'सत्यापित वेब स्रोत (Google Search)' : 'Grounded Web Sources'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                      {data.sources.map((s, i) => (
                        <a
                          key={i}
                          href={s.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#15663A] hover:underline"
                        >
                          {s.title.slice(0, 42)}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </div>

          {/* Interactive Google Maps Nearby Mandis */}
          <AgriMapPanel
            center={{ lat: district.lat, lng: district.lng }}
            district={district.district}
            stateName={district.state}
            mode="mandi"
            lang={lang}
            userGps={gps?.position ?? null}
            gpsStatus={gps?.status}
            isWatchingGps={gps?.isWatching}
            onLocateGps={onLocateGps}
            onToggleLiveGps={onToggleLiveGps}
          />
        </div>

        {/* Target Price Alerts Column */}
        <div className="lg:col-span-4 rounded-2xl bg-white border border-[#DCE4DA] p-5 space-y-5">
          <div>
            <h3 className="text-lg font-bold text-[#111B14] flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#15663A]" />
              {lang === 'hi' ? 'लक्ष्य भाव अलर्ट' : 'Target Price Alerts'}
            </h3>
            <p className="text-xs text-[#546659] mt-1 leading-relaxed">
              {lang === 'hi'
                ? 'अपना मनचाहा दाम सेट करें। जब मंडी भाव इस लक्ष्य तक पहुँचेगा तो यहाँ अलर्ट दिखेगा।'
                : 'Save your target selling rate per quintal. Matching rates are highlighted automatically.'}
            </p>
          </div>

          <form onSubmit={handleSaveAlert} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#35463B] mb-1">
                {lang === 'hi' ? `लक्ष्य दाम (₹/क्विंटल) — ${selectedCrop}` : `Target Rate (₹/Quintal) for ${selectedCrop}`}
              </label>
              <input
                type="number"
                min={100}
                max={1000000}
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                required
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] text-base font-mono tabular-nums text-[#111B14] focus:outline-none focus:border-[#15663A]"
              />
            </div>
            <button
              type="submit"
              disabled={savingAlert}
              className="w-full min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] transition-colors disabled:opacity-60"
            >
              {lang === 'hi' ? 'अलर्ट सेव करें' : 'Save Price Alert'}
            </button>
          </form>

          <div className="border-t border-[#E8EEE6] pt-4 space-y-3">
            <p className="text-xs font-semibold text-[#546659]">
              {lang === 'hi' ? 'आपके सक्रिय अलर्ट' : 'Your Saved Alerts'} ({alerts.length})
            </p>
            {alerts.length === 0 ? (
              <p className="text-xs text-[#6B7D70]">
                {lang === 'hi' ? 'अभी कोई अलर्ट सेव नहीं है।' : 'No price alerts saved yet.'}
              </p>
            ) : (
              <div className="divide-y divide-[#EEF3ED]">
                {alerts.map((a) => {
                  const isHit =
                    a.crop.toLowerCase() === selectedCrop.toLowerCase() &&
                    highestModal >= a.targetPrice &&
                    highestModal > 0;
                  return (
                    <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111B14]">
                          {a.crop} · <span className="font-mono tabular-nums">₹{a.targetPrice.toLocaleString('en-IN')}</span>
                        </p>
                        <p className="text-xs text-[#546659] mt-0.5">
                          {a.district}
                          {isHit && (
                            <span className="ml-2 inline-flex items-center gap-1 font-semibold text-[#15663A]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {lang === 'hi' ? 'लक्ष्य पूरा!' : 'Target reached'}
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteAlert(a.id)}
                        aria-label="Delete alert"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6B7D70] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
