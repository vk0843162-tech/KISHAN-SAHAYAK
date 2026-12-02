import React, { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, ExternalLink, Landmark, Loader2, Search } from 'lucide-react';
import { GOVERNMENT_SCHEMES } from '../data/agriData';
import { DistrictOption, GroundingSource, Lang } from '../types';

interface Props {
  lang: Lang;
  district: DistrictOption;
  defaultLandAcres: number;
  onSpeak: (text: string) => void;
}

export const SchemesLoansView: React.FC<Props> = ({ lang, district, defaultLandAcres, onSpeak }) => {
  const [landAcres, setLandAcres] = useState(defaultLandAcres || 2);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  // Search-grounded live government updates
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchAnswer, setSearchAnswer] = useState<string | null>(null);
  const [searchSources, setSearchSources] = useState<GroundingSource[]>([]);
  const [searchQuotaLimited, setSearchQuotaLimited] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Loan EMI Calculator state (pure frontend math)
  const [loanAmount, setLoanAmount] = useState(150000);
  const [interestRate, setInterestRate] = useState(4.0); // KCC effective 4%
  const [tenureMonths, setTenureMonths] = useState(36);

  const emiSummary = useMemo(() => {
    const P = Math.max(1000, loanAmount);
    const r = Math.max(0.1, interestRate) / 12 / 100;
    const n = Math.max(1, tenureMonths);
    const factor = Math.pow(1 + r, n);
    const emi = (P * r * factor) / (factor - 1);
    const totalPayable = emi * n;
    const totalInterest = totalPayable - P;
    return {
      emi: Math.round(emi),
      totalPayable: Math.round(totalPayable),
      totalInterest: Math.round(totalInterest),
    };
  }, [loanAmount, interestRate, tenureMonths]);

  const categories = ['All', 'Income Support', 'Crop Insurance', 'Credit & Loan', 'Soil & Irrigation', 'Equipment Subsidy'];

  const filteredSchemes = GOVERNMENT_SCHEMES.filter(
    (s) => categoryFilter === 'All' || s.category === categoryFilter
  );

  const handleLiveSchemeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch('/api/search-schemes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: searchQuery.trim(),
          state: district.state,
          landAcres,
          lang,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Search failed');
      setSearchAnswer(json.answer || '');
      setSearchSources(Array.isArray(json.sources) ? json.sources : []);
      setSearchQuotaLimited(Boolean(json.searchQuotaLimited));
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to fetch scheme updates');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Live Google Search Grounding for Latest Schemes */}
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 lg:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[#111B14]">
              {lang === 'hi' ? 'सरकारी योजनाएं, सब्सिडी व कृषि ऋण' : 'Government Schemes, Subsidies & Loans'}
            </h2>
            <p className="text-sm text-[#4A5D50] mt-1">
              {district.state} · {lang === 'hi' ? 'आधिकारिक पोर्टल लिंक व पात्रता जाँच' : 'Eligibility matching, live web updates, and KCC loan EMI calculator'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-[#546659]">
              {lang === 'hi' ? 'आपकी ज़मीन (एकड़):' : 'Your Land (Acres):'}
            </label>
            <input
              type="number"
              min={0.25}
              max={200}
              step={0.25}
              value={landAcres}
              onChange={(e) => setLandAcres(Number(e.target.value))}
              className="w-24 min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm font-semibold text-[#111B14]"
            />
          </div>
        </div>

        {/* Live Search Grounding Form */}
        <form onSubmit={handleLiveSchemeSearch} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              lang === 'hi'
                ? `${district.state} में नई कृषि सब्सिडी, PM-KISAN किस्त या सोलर पंप के बारे में पूछें...`
                : `Search latest ${district.state} agri subsidies, PM-KISAN installment dates, or tractor loans...`
            }
            className="flex-1 min-h-[48px] px-4 rounded-xl border border-[#CBD6C8] text-sm text-[#111B14] focus:outline-none focus:border-[#15663A]"
          />
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-2.5 rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60 whitespace-nowrap"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            {lang === 'hi' ? 'ताज़ा जानकारी खोजें' : 'Search Live Updates'}
          </button>
        </form>

        {searchError && (
          <p className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3">{searchError}</p>
        )}

        {searchAnswer && (
          <div className="rounded-xl bg-[#F4F8F3] border border-[#DCE4DA] p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-bold text-[#15663A]">
                {searchQuotaLimited
                  ? lang === 'hi'
                    ? 'कृषि योजना मार्गदर्शन (आधिकारिक पोर्टल पर पुष्टि करें)'
                    : 'Scheme Guidance (Verify latest dates on official portal)'
                  : lang === 'hi'
                    ? 'Google Search से ताज़ा जानकारी'
                    : 'Grounded Live Scheme Information'}
              </p>
              <button
                type="button"
                onClick={() => onSpeak(searchAnswer)}
                className="text-xs font-semibold text-[#15663A] hover:underline"
              >
                {lang === 'hi' ? 'सुनें' : 'Read Aloud'}
              </button>
            </div>
            <div className="text-sm text-[#1F2D23] leading-relaxed whitespace-pre-line">{searchAnswer}</div>
            {searchSources.length > 0 && (
              <div className="pt-2 border-t border-[#DCE4DA] flex flex-wrap gap-x-4 gap-y-1.5">
                {searchSources.map((src, i) => (
                  <a
                    key={i}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#15663A] hover:underline"
                  >
                    {src.title.slice(0, 44)}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Split: Eligible Schemes + Loan EMI Calculator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          {/* Category Filter Tabs */}
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-[#15663A] text-white'
                    : 'bg-white border border-[#DCE4DA] text-[#35463B] hover:bg-[#F3F7F2]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            {filteredSchemes.map((scheme) => {
              const eligible = scheme.maxLandAcres === null || landAcres <= scheme.maxLandAcres;
              return (
                <div key={scheme.id} className="rounded-2xl bg-white border border-[#DCE4DA] p-5 lg:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#546659]">
                        {scheme.category}
                        {scheme.interestRate ? ` · ${scheme.interestRate}` : ''}
                      </p>
                      <h3 className="text-lg font-bold text-[#111B14] mt-1">
                        {lang === 'hi' ? scheme.nameHi : scheme.name}
                      </h3>
                    </div>
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className={`w-4 h-4 ${eligible ? 'text-[#15663A]' : 'text-[#B45309]'}`} />
                      <span className={eligible ? 'text-[#15663A]' : 'text-[#B45309]'}>
                        {eligible
                          ? lang === 'hi'
                            ? `आप पात्र हैं (${landAcres} एकड़)`
                            : `Eligible for ${landAcres} ac`
                          : lang === 'hi'
                            ? `सीमा: ≤ ${scheme.maxLandAcres} एकड़`
                            : `Standard limit ≤ ${scheme.maxLandAcres} ac`}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm text-[#243329] leading-relaxed">
                    {lang === 'hi' ? scheme.benefitSummaryHi : scheme.benefitSummary}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#ECF1EB] text-xs text-[#35463B]">
                    <div>
                      <p className="font-bold text-[#111B14] mb-1.5">
                        {lang === 'hi' ? 'आवश्यक दस्तावेज़' : 'Documents Needed'}
                      </p>
                      <ul className="list-disc list-inside space-y-1">
                        {scheme.documentsNeeded.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-bold text-[#111B14] mb-1.5">
                        {lang === 'hi' ? 'आवेदन प्रक्रिया' : 'How to Apply'}
                      </p>
                      <ol className="list-decimal list-inside space-y-1">
                        {scheme.steps.map((st, i) => (
                          <li key={i}>{st}</li>
                        ))}
                      </ol>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <a
                      href={scheme.officialLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-[#EEF5EF] text-[#15663A] text-sm font-semibold hover:bg-[#E1EFE4]"
                    >
                      <Landmark className="w-4 h-4" />
                      {lang === 'hi' ? 'आधिकारिक पोर्टल पर जाएं' : 'Open Official Portal'}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onSpeak(
                          lang === 'hi'
                            ? `${scheme.nameHi}. ${scheme.benefitSummaryHi}`
                            : `${scheme.name}. ${scheme.benefitSummary}`
                        )
                      }
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCE4DA] text-xs font-semibold text-[#111B14] hover:bg-[#F3F7F2]"
                    >
                      {lang === 'hi' ? 'सुनें' : 'Listen'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Loan EMI Calculator */}
        <div className="lg:col-span-4 rounded-2xl bg-white border border-[#DCE4DA] p-6 space-y-5 lg:sticky lg:top-24">
          <div>
            <h3 className="text-lg font-bold text-[#111B14] flex items-center gap-2">
              <Calculator className="w-5 h-5 text-[#15663A]" />
              {lang === 'hi' ? 'कृषि ऋण EMI कैलकुलेटर' : 'Agri Loan EMI Calculator'}
            </h3>
            <p className="text-xs text-[#546659] mt-1">
              {lang === 'hi' ? 'KCC (4%), ट्रैक्टर या पंप ऋण की मासिक किस्त जांचें।' : 'Compare KCC 4% crop loans, tractor finance, or cooperative credit.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setLoanAmount(150000);
                setInterestRate(4);
                setTenureMonths(12);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F3F7F2] text-xs font-semibold text-[#15663A] hover:bg-[#E4EFE4]"
            >
              KCC (4%)
            </button>
            <button
              type="button"
              onClick={() => {
                setLoanAmount(500000);
                setInterestRate(9.5);
                setTenureMonths(60);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F3F7F2] text-xs font-semibold text-[#28382D] hover:bg-[#E4EFE4]"
            >
              Tractor (9.5%)
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold text-[#35463B] mb-1.5">
                <span>{lang === 'hi' ? 'ऋण राशि' : 'Loan Amount'}</span>
                <span className="font-mono tabular-nums text-[#111B14]">₹{loanAmount.toLocaleString('en-IN')}</span>
              </div>
              <input
                type="range"
                min={10000}
                max={1500000}
                step={10000}
                value={loanAmount}
                onChange={(e) => setLoanAmount(Number(e.target.value))}
                className="w-full accent-[#15663A]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-[#35463B] mb-1.5">
                <span>{lang === 'hi' ? 'ब्याज दर (सालाना)' : 'Annual Interest Rate'}</span>
                <span className="font-mono tabular-nums text-[#111B14]">{interestRate.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={18}
                step={0.5}
                value={interestRate}
                onChange={(e) => setInterestRate(Number(e.target.value))}
                className="w-full accent-[#15663A]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-[#35463B] mb-1.5">
                <span>{lang === 'hi' ? 'अवधि (महीने)' : 'Tenure (Months)'}</span>
                <span className="font-mono tabular-nums text-[#111B14]">{tenureMonths} mo</span>
              </div>
              <input
                type="range"
                min={6}
                max={84}
                step={6}
                value={tenureMonths}
                onChange={(e) => setTenureMonths(Number(e.target.value))}
                className="w-full accent-[#15663A]"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F8F3] border border-[#DCE4DA] p-4 space-y-3">
            <div>
              <p className="text-xs font-semibold text-[#546659]">
                {lang === 'hi' ? 'मासिक किस्त (Monthly EMI)' : 'Monthly EMI'}
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums text-[#15663A] mt-0.5">
                ₹{emiSummary.emi.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#DCE4DA] text-xs">
              <div>
                <p className="text-[#546659]">{lang === 'hi' ? 'कुल ब्याज' : 'Total Interest'}</p>
                <p className="font-mono tabular-nums font-bold text-[#111B14] mt-0.5">
                  ₹{emiSummary.totalInterest.toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-[#546659]">{lang === 'hi' ? 'कुल भुगतान' : 'Total Payable'}</p>
                <p className="font-mono tabular-nums font-bold text-[#111B14] mt-0.5">
                  ₹{emiSummary.totalPayable.toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
