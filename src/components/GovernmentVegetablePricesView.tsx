import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, BarChart3, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DistrictOption,
  GovernmentVegetableHistoryResponse,
  GovernmentVegetablePrice,
  GovernmentVegetablePriceResponse,
  Lang,
} from '../types';

interface Props {
  lang: Lang;
  district: DistrictOption;
}

interface PriceFilters {
  commodity: string;
  state: string;
  district: string;
  date: string;
  market: string;
}

const VEGETABLES = [
  { label: 'Potato', commodity: 'Potato' },
  { label: 'Tomato', commodity: 'Tomato' },
  { label: 'Onion', commodity: 'Onion' },
  { label: 'Brinjal', commodity: 'Brinjal' },
  { label: 'Cauliflower', commodity: 'Cauliflower' },
  { label: 'Cabbage', commodity: 'Cabbage' },
  { label: 'Green Chilli', commodity: 'Green Chilli' },
  { label: 'Lady Finger (Bhindi)', commodity: 'Bhindi' },
  { label: 'Carrot', commodity: 'Carrot' },
  { label: 'Cucumber', commodity: 'Cucumber' },
  { label: 'Peas', commodity: 'Peas(Dry)' },
  { label: 'Garlic', commodity: 'Garlic' },
  { label: 'Ginger', commodity: 'Ginger' },
  { label: 'Spinach', commodity: 'Spinach' },
];

const STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

function getIndiaDate(): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function formatPrice(value: number): string {
  return `₹${value.toLocaleString('en-IN')}`;
}

function fieldClassName(): string {
  return 'w-full min-h-[46px] rounded-xl border border-[#CBD6C8] bg-white px-3 text-sm text-[#111B14] focus:border-[#15663A] focus:outline-none';
}

export const GovernmentVegetablePricesView: React.FC<Props> = ({ lang, district: userDistrict }) => {
  const initialDistrict = userDistrict.state === 'Bihar' ? 'Munger' : userDistrict.district;
  const [filters, setFilters] = useState<PriceFilters>(() => ({
    commodity: 'Potato',
    state: userDistrict.state,
    district: initialDistrict,
    date: getIndiaDate(),
    market: '',
  }));
  const [vegetableSearch, setVegetableSearch] = useState('');
  const [data, setData] = useState<GovernmentVegetablePriceResponse | null>(null);
  const [history, setHistory] = useState<GovernmentVegetableHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const loadPrices = useCallback(async (query: PriceFilters) => {
    setLoading(true);
    setHistoryLoading(true);
    setError(null);
    setData(null);
    setHistory(null);
    try {
      const params = new URLSearchParams({
        commodity: query.commodity,
        state: query.state,
        district: query.district,
        ...(query.date ? { date: query.date } : {}),
        ...(query.market ? { market: query.market } : {}),
        refresh: 'true',
      });
      const response = await fetch(`/api/government/vegetable-prices?${params.toString()}`);
      const payload = await response.json() as GovernmentVegetablePriceResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Could not load official vegetable prices.');
      setData(payload);

      const historyParams = new URLSearchParams({
        commodity: query.commodity,
        state: query.state,
        district: query.district,
      });
      const historyResponse = await fetch(`/api/government/vegetable-price-history?${historyParams.toString()}`);
      const historyPayload = await historyResponse.json() as GovernmentVegetableHistoryResponse;
      setHistory(historyPayload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load official vegetable prices.');
    } finally {
      setLoading(false);
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPrices({
      commodity: 'Potato',
      state: userDistrict.state,
      district: initialDistrict,
      date: getIndiaDate(),
      market: '',
    });
  }, [initialDistrict, loadPrices, userDistrict.state]);

  const records = useMemo(() => {
    return [...(data?.records ?? [])]
      .filter((record) => !filters.market || record.market === filters.market)
      .sort((a, b) => sortOrder === 'asc'
        ? a.modalPrice - b.modalPrice
        : b.modalPrice - a.modalPrice);
  }, [data?.records, filters.market, sortOrder]);

  const historyByDate = useMemo(() => {
    const grouped = new Map<string, { total: number; count: number }>();
    for (const record of history?.records ?? []) {
      const point = grouped.get(record.arrivalDateIso) ?? { total: 0, count: 0 };
      point.total += record.modalPrice;
      point.count += 1;
      grouped.set(record.arrivalDateIso, point);
    }
    return [...grouped.entries()]
      .map(([date, prices]) => ({
        date,
        modalPrice: Math.round(prices.total / prices.count),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [history?.records]);

  const lowestModal = records.length ? Math.min(...records.map((record) => record.modalPrice)) : 0;
  const highestModal = records.length ? Math.max(...records.map((record) => record.modalPrice)) : 0;
  const selectedVegetable = VEGETABLES.find((item) => item.commodity === filters.commodity)?.label ?? filters.commodity;
  const visibleVegetables = VEGETABLES.filter((item) =>
    item.label.toLowerCase().includes(vegetableSearch.toLowerCase()) ||
    item.commodity.toLowerCase().includes(vegetableSearch.toLowerCase()) ||
    item.commodity === filters.commodity,
  );
  const marketOptions = [...new Set((data?.records ?? []).map((record) => record.market))].sort();

  const updateFilter = <K extends keyof PriceFilters>(key: K, value: PriceFilters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    void loadPrices(filters);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#DCE4DA] bg-white p-5 lg:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#111B14]">
              {lang === 'hi' ? 'सरकारी सब्ज़ी मंडी भाव' : 'Government Vegetable Mandi Prices'}
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-[#546659]">
              {lang === 'hi'
                ? 'data.gov.in के आधिकारिक मंडी रिकॉर्ड। ये भाव स्रोत में दर्ज आवक तारीख के हैं, लाइव अनुमान नहीं।'
                : 'Official mandi records from data.gov.in. Prices are tied to the source arrival date, not presented as estimates or real-time quotes.'}
            </p>
          </div>
          <a
            href="https://data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-[#15663A] underline underline-offset-2"
          >
            {lang === 'hi' ? 'डेटा स्रोत' : 'Official data source'}
          </a>
        </div>

        <form onSubmit={handleSearch} className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="space-y-1 text-xs font-semibold text-[#35463B]">
            <span>{lang === 'hi' ? 'सब्ज़ी खोजें' : 'Search vegetables'}</span>
            <input
              type="search"
              value={vegetableSearch}
              onChange={(event) => setVegetableSearch(event.target.value)}
              placeholder="Search by name"
              className={fieldClassName()}
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-[#35463B]">
            <span>{lang === 'hi' ? 'सब्ज़ी' : 'Vegetable'}</span>
            <select
              value={filters.commodity}
              onChange={(event) => updateFilter('commodity', event.target.value)}
              className={fieldClassName()}
            >
              {visibleVegetables.map((item) => (
                <option key={item.commodity} value={item.commodity}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-semibold text-[#35463B]">
            <span>{lang === 'hi' ? 'राज्य' : 'State'}</span>
            <select
              value={filters.state}
              onChange={(event) => updateFilter('state', event.target.value)}
              className={fieldClassName()}
            >
              {!STATES.includes(filters.state) && <option value={filters.state}>{filters.state}</option>}
              {STATES.map((state) => <option key={state} value={state}>{state}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs font-semibold text-[#35463B]">
            <span>{lang === 'hi' ? 'ज़िला' : 'District'}</span>
            <input
              value={filters.district}
              onChange={(event) => updateFilter('district', event.target.value)}
              maxLength={80}
              required
              className={fieldClassName()}
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-[#35463B]">
            <span>{lang === 'hi' ? 'आवक तारीख' : 'Arrival date'}</span>
            <input
              type="date"
              value={filters.date}
              onChange={(event) => updateFilter('date', event.target.value)}
              className={fieldClassName()}
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#15663A] px-4 text-sm font-semibold text-white hover:bg-[#11522E] disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {loading
                ? (lang === 'hi' ? 'लोड हो रहा है' : 'Loading')
                : (lang === 'hi' ? 'सरकारी भाव खोजें' : 'Load official prices')}
            </button>
          </div>
          <label className="space-y-1 text-xs font-semibold text-[#35463B] sm:col-span-2 lg:col-span-3">
            <span>{lang === 'hi' ? 'मंडी चुनें' : 'Select mandi'}</span>
            <select
              value={filters.market}
              onChange={(event) => updateFilter('market', event.target.value)}
              className={fieldClassName()}
            >
              <option value="">{lang === 'hi' ? 'सभी उपलब्ध मंडियां' : 'All available mandis'}</option>
              {marketOptions.map((market) => <option key={market} value={market}>{market}</option>)}
            </select>
          </label>
          <div className="flex items-end text-xs text-[#546659] sm:col-span-2 lg:col-span-3">
            <span>
              {lang === 'hi' ? 'डिफ़ॉल्ट स्थानीय खोज: बिहार · मुंगेर' : 'Suggested local search: Bihar · Munger'}
            </span>
          </div>
        </form>
      </section>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-sm text-[#9A3412]">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {data && (
        <>
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#DCE4DA] bg-white p-4">
              <p className="text-xs font-semibold text-[#546659]">{lang === 'hi' ? 'उपलब्ध मंडियां' : 'Markets found'}</p>
              <p className="mt-1 text-2xl font-bold text-[#111B14]">{records.length}</p>
              <p className="text-xs text-[#546659]">{selectedVegetable} · {filters.district}, {filters.state}</p>
            </div>
            <div className="rounded-2xl border border-[#DCE4DA] bg-white p-4">
              <p className="flex items-center gap-1 text-xs font-semibold text-[#546659]">
                <TrendingDown className="h-4 w-4 text-[#15663A]" />
                {lang === 'hi' ? 'सबसे कम मॉडल भाव' : 'Lowest modal price'}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#15663A]">{lowestModal ? formatPrice(lowestModal) : '—'}</p>
            </div>
            <div className="rounded-2xl border border-[#DCE4DA] bg-white p-4">
              <p className="flex items-center gap-1 text-xs font-semibold text-[#546659]">
                <TrendingUp className="h-4 w-4 text-[#B45309]" />
                {lang === 'hi' ? 'सबसे अधिक मॉडल भाव' : 'Highest modal price'}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#B45309]">{highestModal ? formatPrice(highestModal) : '—'}</p>
            </div>
          </section>

          <section className="rounded-2xl border border-[#DCE4DA] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#111B14]">
                  {lang === 'hi' ? 'मंडी भाव तुलना' : 'Mandi price comparison'}
                </h3>
                <p className="text-xs text-[#546659]">
                  {lang === 'hi' ? 'मॉडल भाव · रुपये प्रति क्विंटल' : 'Modal price · ₹ per quintal'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSortOrder((current) => current === 'asc' ? 'desc' : 'asc')}
                className="min-h-[40px] rounded-lg border border-[#DCE4DA] px-3 text-xs font-semibold text-[#35463B] hover:bg-[#F3F7F2]"
              >
                {sortOrder === 'asc'
                  ? (lang === 'hi' ? 'कम से अधिक' : 'Low to high')
                  : (lang === 'hi' ? 'अधिक से कम' : 'High to low')}
              </button>
            </div>

            {records.length === 0 ? (
              <p className="mt-4 rounded-xl bg-[#F5F9F4] p-4 text-sm text-[#546659]">
                {lang === 'hi'
                  ? 'इस फ़िल्टर के लिए आधिकारिक स्रोत में कोई रिकॉर्ड उपलब्ध नहीं है। तारीख या स्थान बदलकर देखें।'
                  : 'No official source records matched these filters. Try another date or location.'}
              </p>
            ) : (
              <>
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={records} margin={{ top: 8, right: 12, bottom: 42, left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE2" />
                      <XAxis dataKey="market" angle={-30} textAnchor="end" interval={0} height={60} tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(value) => [formatPrice(Number(value)), 'Modal price']} />
                      <Bar dataKey="modalPrice" fill="#15663A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E4EAE2] text-xs font-semibold text-[#546659]">
                        <th className="px-3 py-3">{lang === 'hi' ? 'मंडी' : 'Market'}</th>
                        <th className="px-3 py-3">{lang === 'hi' ? 'ज़िला / राज्य' : 'District / State'}</th>
                        <th className="px-3 py-3 text-right">{lang === 'hi' ? 'न्यूनतम' : 'Min (₹/q)'}</th>
                        <th className="px-3 py-3 text-right">{lang === 'hi' ? 'मॉडल' : 'Modal (₹/q)'}</th>
                        <th className="px-3 py-3 text-right">{lang === 'hi' ? 'अधिकतम' : 'Max (₹/q)'}</th>
                        <th className="px-3 py-3">{lang === 'hi' ? 'आवक तारीख' : 'Arrival date'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF3ED] text-sm">
                      {records.map((record) => (
                        <tr key={record.id} className="hover:bg-[#F9FBF8]">
                          <td className="px-3 py-3 font-semibold text-[#111B14]">{record.market}</td>
                          <td className="px-3 py-3 text-[#546659]">{record.district}, {record.state}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{formatPrice(record.minPrice)}</td>
                          <td className={`px-3 py-3 text-right font-bold tabular-nums ${
                            record.modalPrice === lowestModal ? 'text-[#15663A]' : record.modalPrice === highestModal ? 'text-[#B45309]' : 'text-[#111B14]'
                          }`}>{formatPrice(record.modalPrice)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{formatPrice(record.maxPrice)}</td>
                          <td className="px-3 py-3 text-[#546659]">{record.arrivalDate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4EAE2] pt-3 text-xs text-[#546659]">
              <p>
                {lang === 'hi' ? 'अंतिम जाँच (IST)' : 'Last checked (IST)'}:{' '}
                {new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Asia/Kolkata',
                }).format(new Date(data.retrievedAt))}
              </p>
              <p>
                {lang === 'hi' ? 'स्रोत' : 'Source'}:{' '}
                <a className="font-semibold text-[#15663A] underline" href={data.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {data.source}
                </a>
              </p>
            </div>
            {data.historyStorage.status !== 'saved' && (
              <p className="mt-2 text-xs text-[#9A3412]">{data.historyStorage.message}</p>
            )}
          </section>

          <section className="rounded-2xl border border-[#DCE4DA] bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-[#15663A]" />
              <div>
                <h3 className="text-lg font-bold text-[#111B14]">
                  {lang === 'hi' ? 'मूल्य इतिहास' : 'Price history'}
                </h3>
                <p className="text-xs text-[#546659]">
                  {lang === 'hi' ? 'MongoDB में सहेजे गए आधिकारिक रिकॉर्ड · पिछले 90 दिन' : 'Official records saved in MongoDB · last 90 days'}
                </p>
              </div>
            </div>
            {historyLoading ? (
              <p className="rounded-xl bg-[#F5F9F4] p-4 text-sm text-[#546659]">
                {lang === 'hi' ? 'इतिहास लोड हो रहा है…' : 'Loading price history…'}
              </p>
            ) : history?.status !== 'available' ? (
              <p className="rounded-xl bg-[#FFF7ED] p-4 text-sm text-[#9A3412]">
                {history?.message || (lang === 'hi' ? 'मूल्य इतिहास उपलब्ध नहीं है।' : 'Price history is unavailable.')}
              </p>
            ) : historyByDate.length === 0 ? (
              <p className="rounded-xl bg-[#F5F9F4] p-4 text-sm text-[#546659]">
                {lang === 'hi'
                  ? 'अभी कोई सहेजा हुआ इतिहास नहीं है। MongoDB कॉन्फ़िगर होने पर खोजे गए आधिकारिक रिकॉर्ड सहेजे जाएंगे।'
                  : 'No saved history yet. Official records will be stored as they are queried after MongoDB is configured.'}
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={historyByDate} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE2" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value) => [formatPrice(Number(value)), 'Average modal price']} />
                    <Line type="monotone" dataKey="modalPrice" stroke="#15663A" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </>
      )}

      {!data && !error && !loading && (
        <p className="rounded-xl border border-[#DCE4DA] bg-white p-4 text-sm text-[#546659]">
          {lang === 'hi'
            ? 'लोड हो रहा है…'
            : 'Fetching official mandi records. No prices are displayed until the government source responds.'}
        </p>
      )}
    </div>
  );
};
