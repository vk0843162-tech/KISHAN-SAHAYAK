import React, { useMemo, useState } from 'react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Loader2, Mic, Plus, Trash2 } from 'lucide-react';
import { cleanText, FIELD_LIMITS, loadLedgerEntries, makeSafeDocId, saveLedgerEntries } from '../lib/localStore';
import { Lang, LedgerEntryDoc } from '../types';

interface Props {
  lang: Lang;
  isListening: boolean;
  onStartVoice: (onTranscript: (text: string) => void, onErr?: (msg: string) => void) => void;
}

const EXPENSE_CATEGORIES = ['Seeds', 'Fertilizer', 'Pesticide', 'Labor', 'Diesel & Tractor', 'Irrigation', 'Other'];
const PIE_COLORS = ['#15663A', '#2E8B57', '#D97706', '#0284C7', '#7C3AED', '#DC2626', '#64748B'];

export const LedgerView: React.FC<Props> = ({
  lang,
  isListening,
  onStartVoice,
}) => {
  const [allEntries, setAllEntries] = useState<LedgerEntryDoc[]>(() =>
    loadLedgerEntries().sort((a, b) => b.entryDate.localeCompare(a.entryDate))
  );

  // Entry form
  const [entryType, setEntryType] = useState<'expense' | 'sale'>('expense');
  const [cropName, setCropName] = useState('Wheat');
  const [category, setCategory] = useState('Fertilizer');
  const [amount, setAmount] = useState('');
  const [quantity, setQuantity] = useState('');
  const [rate, setRate] = useState('');
  const [notes, setNotes] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  // Voice parsing state
  const [voiceInputText, setVoiceInputText] = useState('');
  const [parsingVoice, setParsingVoice] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  const totals = useMemo(() => {
    let sales = 0;
    let expenses = 0;
    const byCrop: Record<string, { crop: string; sales: number; expenses: number }> = {};
    const byCategory: Record<string, number> = {};

    for (const e of allEntries) {
      if (!byCrop[e.cropName]) {
        byCrop[e.cropName] = { crop: e.cropName, sales: 0, expenses: 0 };
      }
      if (e.entryType === 'sale') {
        sales += e.amount;
        byCrop[e.cropName].sales += e.amount;
      } else {
        expenses += e.amount;
        byCrop[e.cropName].expenses += e.amount;
        byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
      }
    }

    return {
      sales,
      expenses,
      profit: sales - expenses,
      cropChartData: Object.values(byCrop),
      categoryChartData: Object.entries(byCategory).map(([name, value]) => ({ name, value })),
    };
  }, [allEntries]);

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount =
      entryType === 'sale' && Number(quantity) > 0 && Number(rate) > 0
        ? Number(quantity) * Number(rate)
        : Number(amount);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return;

    setSaving(true);
    const newItem: LedgerEntryDoc = {
      id: makeSafeDocId('ledger'),
      ownerId: 'local_farmer',
      entryType,
      cropName: cleanText(cropName, FIELD_LIMITS.crop) || 'General Farm',
      category: cleanText(entryType === 'sale' ? 'Harvest Sale' : category, FIELD_LIMITS.category) || 'Other',
      amount: Math.min(100000000, Math.max(1, Math.round(numericAmount))),
      quantity: Math.min(100000, Math.max(0, Number(quantity) || 0)),
      rate: Math.min(1000000, Math.max(0, Number(rate) || 0)),
      notes: cleanText(notes, FIELD_LIMITS.notes),
      entryDate,
    };

    const updated = [newItem, ...allEntries].sort((a, b) => b.entryDate.localeCompare(a.entryDate));
    setAllEntries(updated);
    saveLedgerEntries(updated);
    setAmount('');
    setQuantity('');
    setRate('');
    setNotes('');
    setSaving(false);
  };

  const handleParseVoiceText = async (transcript: string) => {
    setVoiceInputText(transcript);
    if (!navigator.onLine) {
      setVoiceStatus(lang === 'hi' ? 'ऑफ़लाइन होने के कारण वॉइस पार्स उपलब्ध नहीं है।' : 'Voice AI parsing requires internet; enter figures below.');
      return;
    }
    setParsingVoice(true);
    setVoiceStatus(null);
    try {
      const res = await fetch('/api/parse-voice-expense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not parse voice note');
      setEntryType(json.entryType === 'sale' ? 'sale' : 'expense');
      if (json.cropName) setCropName(json.cropName);
      if (json.category) setCategory(json.category);
      if (json.amount > 0) setAmount(String(json.amount));
      if (json.quantity > 0) setQuantity(String(json.quantity));
      if (json.rate > 0) setRate(String(json.rate));
      if (json.notes) setNotes(json.notes);
      setVoiceStatus(
        lang === 'hi'
          ? 'वॉइस से विवरण भर दिया गया है — जाँच करें और सेव दबाएं।'
          : 'Parsed from voice — review the pre-filled form and tap Save Entry.'
      );
    } catch (err) {
      setVoiceStatus(err instanceof Error ? err.message : 'Voice parse failed');
    } finally {
      setParsingVoice(false);
    }
  };

  const handleDeleteEntry = (item: LedgerEntryDoc) => {
    const updated = allEntries.filter((e) => e.id !== item.id);
    setAllEntries(updated);
    saveLedgerEntries(updated);
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5">
          <p className="text-xs font-semibold text-[#546659]">{lang === 'hi' ? 'कुल बिक्री (आय)' : 'Total Crop Sales'}</p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-[#15663A]">
            ₹{totals.sales.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5">
          <p className="text-xs font-semibold text-[#546659]">{lang === 'hi' ? 'कुल खेती खर्च' : 'Total Farm Expenses'}</p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-[#9A3412]">
            ₹{totals.expenses.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5">
          <p className="text-xs font-semibold text-[#546659]">
            {lang === 'hi' ? 'शुद्ध लाभ / हानि' : 'Net Profit / Loss'}
          </p>
          <p
            className={`mt-1.5 text-3xl font-bold font-mono tabular-nums ${
              totals.profit >= 0 ? 'text-[#15663A]' : 'text-[#B91C1C]'
            }`}
          >
            {totals.profit >= 0 ? '+' : '-'}₹{Math.abs(totals.profit).toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Voice Quick Entry + Manual Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#DCE4DA] p-6 space-y-5">
          <div>
            <h2 className="text-xl font-bold text-[#111B14]">
              {lang === 'hi' ? 'खर्च या बिक्री दर्ज करें' : 'Log Expense or Crop Sale'}
            </h2>
            <p className="text-xs text-[#546659] mt-1">
              {lang === 'hi'
                ? 'माइक दबाकर बोलें: "आज 500 रुपये का खाद खरीदा"'
                : 'Speak in Hindi or English: "Aaj 500 rupaye ka khad kharida"'}
            </p>
          </div>

          {/* Voice Bar */}
          <div className="p-4 rounded-xl bg-[#F4F8F3] border border-[#DCE4DA] space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onStartVoice(
                    (transcript) => handleParseVoiceText(transcript),
                    (errMsg) => setVoiceStatus(errMsg)
                  )
                }
                className={`inline-flex items-center gap-2 min-h-[48px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                  isListening
                    ? 'bg-[#B91C1C] text-white'
                    : 'bg-[#15663A] text-white hover:bg-[#11522E]'
                }`}
              >
                <Mic className="w-4 h-4" />
                {isListening
                  ? lang === 'hi'
                    ? 'सुन रहा है...'
                    : 'Listening...'
                  : lang === 'hi'
                    ? 'बोलकर लिखें'
                    : 'Speak Entry'}
              </button>
              <input
                type="text"
                value={voiceInputText}
                onChange={(e) => setVoiceInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && voiceInputText.trim()) {
                    e.preventDefault();
                    handleParseVoiceText(voiceInputText.trim());
                  }
                }}
                placeholder={lang === 'hi' ? 'या यहाँ लिखकर Enter दबाएं...' : 'Or type voice note & press Enter'}
                className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl border border-[#CBD6C8] bg-white text-xs text-[#111B14]"
              />
            </div>
            {parsingVoice && (
              <p className="text-xs text-[#15663A] flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {lang === 'hi' ? 'विवरण समझा जा रहा है...' : 'Understanding voice note...'}
              </p>
            )}
            {voiceStatus && <p className="text-xs text-[#28382D]">{voiceStatus}</p>}
          </div>

          <form onSubmit={handleSaveEntry} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#EEF3EC]">
              <button
                type="button"
                onClick={() => setEntryType('expense')}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                  entryType === 'expense' ? 'bg-white text-[#9A3412] shadow-sm' : 'text-[#4A5D50]'
                }`}
              >
                {lang === 'hi' ? 'खर्च (Expense)' : 'Expense'}
              </button>
              <button
                type="button"
                onClick={() => setEntryType('sale')}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                  entryType === 'sale' ? 'bg-white text-[#15663A] shadow-sm' : 'text-[#4A5D50]'
                }`}
              >
                {lang === 'hi' ? 'बिक्री (Sale)' : 'Crop Sale'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#546659] mb-1">
                  {lang === 'hi' ? 'फसल' : 'Crop'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={cropName}
                  onChange={(e) => setCropName(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#546659] mb-1">
                  {lang === 'hi' ? 'तारीख' : 'Date'}
                </label>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#CBD6C8] text-sm font-mono"
                />
              </div>
            </div>

            {entryType === 'expense' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'श्रेणी' : 'Category'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-[#CBD6C8] bg-white text-sm"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'राशि (₹)' : 'Amount (₹)'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={100000000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="500"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-base"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'मात्रा (क्विंटल)' : 'Qty (Qtl)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={quantity}
                    onChange={(e) => {
                      setQuantity(e.target.value);
                      if (Number(e.target.value) > 0 && Number(rate) > 0) {
                        setAmount(String(Math.round(Number(e.target.value) * Number(rate))));
                      }
                    }}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'दर (₹/क्विं)' : 'Rate (₹)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={rate}
                    onChange={(e) => {
                      setRate(e.target.value);
                      if (Number(quantity) > 0 && Number(e.target.value) > 0) {
                        setAmount(String(Math.round(Number(quantity) * Number(e.target.value))));
                      }
                    }}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'कुल (₹)' : 'Total (₹)'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#546659] mb-1">
                {lang === 'hi' ? 'टिप्पणी (वैकल्पिक)' : 'Notes (Optional)'}
              </label>
              <input
                type="text"
                maxLength={240}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={lang === 'hi' ? 'जैसे: 2 बोरी यूरिया' : 'e.g., 2 bags Urea from cooperative'}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {saving
                ? lang === 'hi'
                  ? 'सेव हो रहा है...'
                  : 'Saving...'
                : lang === 'hi'
                  ? 'खाते में जोड़ें'
                  : 'Save Entry'}
            </button>

          </form>
        </div>

        {/* Charts & Transaction List */}
        <div className="lg:col-span-7 space-y-6">
          {/* Charts */}
          {allEntries.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5">
                <h3 className="text-sm font-bold text-[#111B14] mb-3">
                  {lang === 'hi' ? 'फसल अनुसार आय बनाम खर्च' : 'Income vs Expense by Crop'}
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={totals.cropChartData}>
                      <XAxis dataKey="crop" tick={{ fontSize: 11, fill: '#4A5D50' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#4A5D50' }} />
                      <Tooltip />
                      <Bar dataKey="sales" name="Sales (₹)" fill="#15663A" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="expenses" name="Expenses (₹)" fill="#D97706" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5">
                <h3 className="text-sm font-bold text-[#111B14] mb-3">
                  {lang === 'hi' ? 'खर्च का विवरण' : 'Expense Breakdown'}
                </h3>
                {totals.categoryChartData.length > 0 ? (
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={totals.categoryChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={70}
                          label={({ name }) => name}
                        >
                          {totals.categoryChartData.map((_, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs text-[#546659] py-12 text-center">No expenses logged yet.</p>
                )}
              </div>
            </div>
          )}

          {/* Ledger Table */}
          <div className="rounded-2xl bg-white border border-[#DCE4DA] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E8EEE6] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#111B14]">
                {lang === 'hi' ? 'हाल के लेन-देन' : 'Recent Entries'} ({allEntries.length})
              </h3>
            </div>

            {allEntries.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#546659]">
                {lang === 'hi'
                  ? 'अभी कोई खर्च या बिक्री दर्ज नहीं है। पहला लेन-देन बोलकर या लिखकर जोड़ें।'
                  : 'No expenses or sales logged yet. Log your first entry by voice or form on the left.'}
              </div>
            ) : (
              <div className="divide-y divide-[#EEF3ED]">
                {allEntries.map((item) => (
                  <div key={item.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFBF9]">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111B14]">
                        {item.cropName} · {item.category}
                      </p>
                      <p className="text-xs text-[#546659] mt-0.5 truncate">
                        {item.entryDate}
                        {item.notes ? ` · ${item.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-base font-bold font-mono tabular-nums ${
                          item.entryType === 'sale' ? 'text-[#15663A]' : 'text-[#9A3412]'
                        }`}
                      >
                        {item.entryType === 'sale' ? '+' : '-'}₹{item.amount.toLocaleString('en-IN')}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteEntry(item)}
                        aria-label="Delete entry"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6B7D70] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
