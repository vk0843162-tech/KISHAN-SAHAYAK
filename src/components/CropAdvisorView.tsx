import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Droplets, Sprout, Trash2 } from 'lucide-react';
import { CROP_DATABASE, SOIL_VISUAL_OPTIONS } from '../data/agriData';
import { cleanText, FIELD_LIMITS, loadCropSchedules, makeSafeDocId, saveCropSchedules } from '../lib/localStore';
import { CropAdviceItem, CropScheduleDoc, Lang, Season, SoilType } from '../types';

interface Props {
  lang: Lang;
  defaultSoil: SoilType;
  defaultLandAcres: number;
  onSpeak: (text: string) => void;
}

export const CropAdvisorView: React.FC<Props> = ({
  lang,
  defaultSoil,
  defaultLandAcres,
  onSpeak,
}) => {
  const [mode, setMode] = useState<'visual' | 'soil_card'>('visual');
  const [soil, setSoil] = useState<SoilType>(defaultSoil);
  const [season, setSeason] = useState<Season>('Rabi');
  const [landAcres, setLandAcres] = useState<number>(defaultLandAcres || 2);

  // Soil Health Card NPK & pH values
  const [soilPh, setSoilPh] = useState(6.8);
  const [soilN, setSoilN] = useState(210);
  const [soilP, setSoilP] = useState(32);
  const [soilK, setSoilK] = useState(195);

  const [schedules, setSchedules] = useState<CropScheduleDoc[]>(() => loadCropSchedules());
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const matchedCrops = useMemo(() => {
    return CROP_DATABASE.filter((item) => {
      if (item.season !== season) return false;
      if (mode === 'visual') {
        return item.soils.includes(soil);
      }
      // Soil Health Card matching
      const phOk = soilPh >= item.idealPh[0] - 0.5 && soilPh <= item.idealPh[1] + 0.5;
      return phOk;
    });
  }, [season, soil, mode, soilPh]);

  const soilHealthTip = useMemo(() => {
    const tips: string[] = [];
    if (soilPh < 6.0) {
      tips.push(lang === 'hi' ? 'मिट्टी अम्लीय है — बुवाई से पहले कृषि चूना मिलाएं।' : 'Soil is slightly acidic — apply agricultural lime before sowing.');
    } else if (soilPh > 7.8) {
      tips.push(lang === 'hi' ? 'मिट्टी क्षारीय है — जिप्सम और गोबर खाद का प्रयोग करें।' : 'Soil is alkaline — incorporate gypsum and organic farmyard manure.');
    }
    if (soilN < 180) {
      tips.push(lang === 'hi' ? 'नाइट्रोजन कम है — यूरिया 3 किस्तों में या दलहन फसल चक्र अपनाएं।' : 'Nitrogen is low — split Urea in 3 doses or rotate with pulses.');
    }
    if (soilP < 25) {
      tips.push(lang === 'hi' ? 'फास्फोरस कम है — बुवाई के समय DAP या SSP डालें।' : 'Phosphorus is low — apply basal DAP or SSP at sowing.');
    }
    if (soilK < 140) {
      tips.push(lang === 'hi' ? 'पोटाश कम है — MOP (म्यूरेट ऑफ पोटाश) की अनुशंसित मात्रा दें।' : 'Potassium is low — supplement with MOP for stronger grain filling.');
    }
    if (tips.length === 0) {
      tips.push(
        lang === 'hi'
          ? 'मिट्टी के पोषक तत्व संतुलित हैं। अनुशंसित खाद योजना का पालन करें।'
          : 'Soil pH and NPK levels are well-balanced for the recommended crops below.'
      );
    }
    return tips;
  }, [soilPh, soilN, soilP, soilK, lang]);

  const handleStartCropSchedule = (item: CropAdviceItem) => {
    setSavingId(item.id);
    setSavedNotice(null);
    const scheduleId = makeSafeDocId('crop');
    const today = new Date().toISOString().slice(0, 10);
    const newSchedule: CropScheduleDoc = {
      id: scheduleId,
      ownerId: 'local_farmer',
      cropName: cleanText(item.crop, FIELD_LIMITS.crop) || item.crop,
      season: item.season,
      soilType: soil,
      sowingDate: today,
      landAcres: Math.max(0.25, Math.min(10000, Number(landAcres) || 1)),
      milestones: item.milestones.slice(0, FIELD_LIMITS.maxMilestones).map((m) => cleanText(m, FIELD_LIMITS.milestone)),
      status: 'active',
    };
    const updated = [newSchedule, ...schedules];
    setSchedules(updated);
    saveCropSchedules(updated);
    setSavedNotice(
      lang === 'hi'
        ? `${item.cropHi} का सिंचाई व खाद शेड्यूल सेव हो गया है।`
        : `Saved irrigation & fertilizer schedule for ${item.crop}.`
    );
    setSavingId(null);
  };

  const handleMarkHarvested = (sched: CropScheduleDoc) => {
    const updated: CropScheduleDoc[] = schedules.map((s) =>
      s.id === sched.id ? { ...s, status: 'harvested' } : s
    );
    setSchedules(updated);
    saveCropSchedules(updated);
  };

  const handleDeleteSchedule = (id: string) => {
    const updated = schedules.filter((s) => s.id !== id);
    setSchedules(updated);
    saveCropSchedules(updated);
  };

  return (
    <div className="space-y-6">
      {/* Selector Card */}
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 lg:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[#111B14]">
              {lang === 'hi' ? 'फसल व मिट्टी सलाहकार (ICAR / KVK)' : 'Crop & Soil Advisor'}
            </h2>
            <p className="text-sm text-[#4A5D50] mt-1">
              {lang === 'hi'
                ? 'मिट्टी की तस्वीर चुनें या मृदा स्वास्थ्य कार्ड के मान भरकर सही फसल व सिंचाई समय जानें।'
                : 'Pick your soil by photograph or enter Soil Health Card NPK/pH values to plan sowing and irrigation.'}
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[#EEF3EC]">
            <button
              type="button"
              onClick={() => setMode('visual')}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                mode === 'visual' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50] hover:text-[#111B14]'
              }`}
            >
              {lang === 'hi' ? 'मिट्टी की फ़ोटो से' : 'Pick Soil by Photo'}
            </button>
            <button
              type="button"
              onClick={() => setMode('soil_card')}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                mode === 'soil_card' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50] hover:text-[#111B14]'
              }`}
            >
              {lang === 'hi' ? 'मृदा स्वास्थ्य कार्ड (NPK)' : 'Soil Health Card'}
            </button>
          </div>
        </div>

        {/* Season & Land Size Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-7">
            <label className="block text-xs font-semibold text-[#546659] mb-2">
              {lang === 'hi' ? 'मौसम चुनें' : 'Cropping Season'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['Rabi', 'Kharif', 'Zaid'] as Season[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSeason(s)}
                  className={`min-h-[48px] px-3 py-2 rounded-xl text-sm font-semibold border transition-colors ${
                    season === s
                      ? 'bg-[#15663A] text-white border-[#15663A]'
                      : 'bg-white text-[#28382D] border-[#DCE4DA] hover:bg-[#F3F7F2]'
                  }`}
                >
                  {s === 'Rabi'
                    ? lang === 'hi'
                      ? 'रबी (सर्दियाँ)'
                      : 'Rabi (Winter)'
                    : s === 'Kharif'
                      ? lang === 'hi'
                        ? 'खरीफ (मानसून)'
                        : 'Kharif (Monsoon)'
                      : lang === 'hi'
                        ? 'जायद (गर्मी)'
                        : 'Zaid (Summer)'}
                </button>
              ))}
            </div>
          </div>
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-[#546659] mb-2">
              {lang === 'hi' ? 'ज़मीन का क्षेत्रफल (एकड़)' : 'Farm Area (Acres)'}
            </label>
            <input
              type="number"
              min={0.25}
              max={500}
              step={0.25}
              value={landAcres}
              onChange={(e) => setLandAcres(Number(e.target.value))}
              className="w-full min-h-[48px] px-4 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-base text-[#111B14] focus:outline-none focus:border-[#15663A]"
            />
          </div>
        </div>

        {/* Visual Soil Picker OR Soil Health Card Inputs */}
        {mode === 'visual' ? (
          <div>
            <p className="text-xs font-semibold text-[#546659] mb-3">
              {lang === 'hi' ? 'अपने खेत जैसी मिट्टी चुनें' : 'Tap the soil texture closest to your field'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {SOIL_VISUAL_OPTIONS.map((opt) => {
                const selected = soil === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSoil(opt.id)}
                    className={`text-left rounded-2xl overflow-hidden border-2 transition-colors ${
                      selected ? 'border-[#15663A] bg-[#F3F9F4]' : 'border-[#DCE4DA] bg-white hover:border-[#A8BFA9]'
                    }`}
                  >
                    <div className="h-32 w-full bg-[#EFE7D6] overflow-hidden relative">
                      {opt.image ? (
                        <img
                          src={opt.image}
                          alt={opt.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#DFC59B] via-[#C9A875] to-[#B5925D] flex items-center justify-center">
                          <Sprout className="w-10 h-10 text-white/80" />
                        </div>
                      )}
                    </div>
                    <div className="p-3.5">
                      <p className="text-sm font-bold text-[#111B14]">
                        {lang === 'hi' ? opt.nameHi : opt.name}
                      </p>
                      <p className="text-xs text-[#546659] mt-1 leading-snug">
                        {lang === 'hi' ? opt.descHi : opt.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#546659] mb-1.5">Soil pH (4.5 – 9.0)</label>
                <input
                  type="number"
                  step={0.1}
                  min={4}
                  max={9.5}
                  value={soilPh}
                  onChange={(e) => setSoilPh(Number(e.target.value))}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#546659] mb-1.5">Nitrogen (N kg/ha)</label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={soilN}
                  onChange={(e) => setSoilN(Number(e.target.value))}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#546659] mb-1.5">Phosphorus (P kg/ha)</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={soilP}
                  onChange={(e) => setSoilP(Number(e.target.value))}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#546659] mb-1.5">Potassium (K kg/ha)</label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={soilK}
                  onChange={(e) => setSoilK(Number(e.target.value))}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#F4F8F3] border border-[#DCE4DA] space-y-1">
              <p className="text-xs font-semibold text-[#15663A]">
                {lang === 'hi' ? 'मिट्टी स्वास्थ्य विश्लेषण' : 'Soil Health Card Assessment'}
              </p>
              {soilHealthTip.map((tip, i) => (
                <p key={i} className="text-sm text-[#243329]">{tip}</p>
              ))}
            </div>
          </div>
        )}
      </div>

      {savedNotice && (
        <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-5 py-3.5 text-sm font-medium text-[#065F46] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {savedNotice}
        </div>
      )}

      {/* Recommended Crops */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {matchedCrops.map((item) => (
          <div key={item.id} className="rounded-2xl bg-white border border-[#DCE4DA] p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#15663A]">
                    {item.season} · {item.expectedYield}
                  </p>
                  <h3 className="text-xl font-bold text-[#111B14] mt-1">
                    {lang === 'hi' ? item.cropHi : item.crop}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSpeak(
                      lang === 'hi'
                        ? `${item.cropHi}. बुवाई का समय: ${item.sowingWindowHi}. सिंचाई: ${item.waterPerWeekHi}. खाद योजना: ${item.fertilizerPlanHi}`
                        : `${item.crop}. Sowing window: ${item.sowingWindow}. Watering: ${item.waterPerWeek}. Fertilizer: ${item.fertilizerPlan}`
                    )
                  }
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4DA] text-xs font-semibold text-[#111B14] hover:bg-[#F3F7F2] whitespace-nowrap shrink-0"
                >
                  {lang === 'hi' ? 'सुनें' : 'Listen'}
                </button>
              </div>

              <div className="space-y-2.5 text-sm text-[#28382D] border-t border-[#ECF1EB] pt-4">
                <p>
                  <span className="font-semibold text-[#111B14]">{lang === 'hi' ? 'बुवाई समय: ' : 'Sowing Window: '}</span>
                  {lang === 'hi' ? item.sowingWindowHi : item.sowingWindow}
                </p>
                <p className="flex items-start gap-2">
                  <Droplets className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <span>{lang === 'hi' ? item.waterPerWeekHi : item.waterPerWeek}</span>
                </p>
                <p>
                  <span className="font-semibold text-[#111B14]">{lang === 'hi' ? 'खाद योजना: ' : 'Fertilizer Plan: '}</span>
                  {lang === 'hi' ? item.fertilizerPlanHi : item.fertilizerPlan}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleStartCropSchedule(item)}
              disabled={savingId === item.id}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] transition-colors disabled:opacity-60"
            >
              {savingId === item.id
                ? lang === 'hi'
                  ? 'सेव हो रहा है...'
                  : 'Saving...'
                : lang === 'hi'
                  ? 'फसल शुरू करें व सिंचाई रिमाइंडर सेव करें'
                  : 'Start Crop & Save Irrigation Schedule'}
            </button>
          </div>
        ))}
      </div>

      {/* Saved Active Crop Schedules from Firestore */}
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-6">
        <h3 className="text-lg font-bold text-[#111B14] flex items-center gap-2">
          <Calendar className="w-5 h-5 text-[#15663A]" />
          {lang === 'hi' ? 'आपकी सक्रिय फसलें व सिंचाई रिमाइंडर' : 'Your Saved Crop Schedules & Reminders'}
        </h3>
        {schedules.length === 0 ? (
          <p className="mt-3 text-sm text-[#546659]">
            {lang === 'hi'
              ? 'ऊपर किसी भी फसल पर "फसल शुरू करें" दबाकर सिंचाई व खाद के दिन सेव करें।'
              : 'Select a recommended crop above to generate your day-by-day irrigation and fertilizer milestones.'}
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#E8EEE6]">
            {schedules.map((sched) => (
              <div key={sched.id} className="py-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-base font-bold text-[#111B14]">{sched.cropName}</p>
                    <p className="text-xs text-[#546659] mt-0.5 font-mono tabular-nums">
                      {sched.season} · {sched.landAcres} ac · Sown {sched.sowingDate} · {sched.status === 'harvested' ? 'Harvested' : 'Active'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {sched.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleMarkHarvested(sched)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EEF5EF] text-[#15663A] text-xs font-semibold hover:bg-[#E1EFE4]"
                      >
                        {lang === 'hi' ? 'कटाई पूर्ण' : 'Mark Harvested'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteSchedule(sched.id)}
                      aria-label="Delete schedule"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6B7D70] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-[#28382D]">
                  {sched.milestones.map((m, idx) => (
                    <li key={idx} className="p-2.5 rounded-lg bg-[#F7FAF6] border border-[#E8EEE6]">
                      {m}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
