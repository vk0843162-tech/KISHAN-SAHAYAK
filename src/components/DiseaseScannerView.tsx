import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Loader2, ShieldAlert, Upload, Volume2 } from 'lucide-react';
import { DiseaseAnalysis, Lang } from '../types';

interface Props {
  lang: Lang;
  onSpeak: (text: string) => void;
}

// Low-end phone optimization: resize & compress uploaded photos to <= 1024px JPEG
async function compressImageFile(file: File): Promise<{ base64: string; previewUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        const maxDim = 1024;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64, previewUrl: dataUrl, mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const DiseaseScannerView: React.FC<Props> = ({ lang, onSpeak }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cropHint, setCropHint] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<DiseaseAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      const compressed = await compressImageFile(file);
      setPreviewUrl(compressed.previewUrl);
      setImageBase64(compressed.base64);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process image');
    }
  };

  const handleAnalyze = async () => {
    if (!imageBase64) return;
    if (!navigator.onLine) {
      setError(
        lang === 'hi'
          ? 'पत्ती की जाँच के लिए इंटरनेट कनेक्शन आवश्यक है।'
          : 'An internet connection is required to run leaf diagnosis.'
      );
      return;
    }
    setAnalyzing(true);
    setError(null);
    try {
      const res = await fetch('/api/disease-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType: 'image/jpeg',
          cropHint,
          lang,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Analysis failed');
      setResult(json as DiseaseAnalysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to diagnose leaf image');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 lg:p-6">
        <h2 className="text-2xl font-bold text-[#111B14]">
          {lang === 'hi' ? 'फसल रोग व कीट स्कैनर' : 'Crop Disease & Pest Scanner'}
        </h2>
        <p className="text-sm text-[#4A5D50] mt-1">
          {lang === 'hi'
            ? 'प्रभावित पत्ती या पौधे की साफ़ दिन के उजाले में फ़ोटो लें। फ़ोटो अपने आप कम डेटा में संपीड़ित होती है।'
            : 'Capture or upload a clear daylight photo of the affected leaf. Photos are automatically compressed for slow rural networks.'}
        </p>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Upload Area */}
          <div className="lg:col-span-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#546659] mb-1.5">
                {lang === 'hi' ? 'फसल का नाम (वैकल्पिक)' : 'Crop Name (Optional hint)'}
              </label>
              <input
                type="text"
                value={cropHint}
                onChange={(e) => setCropHint(e.target.value)}
                placeholder={lang === 'hi' ? 'जैसे: गेहूँ, टमाटर, धान' : 'e.g., Wheat, Tomato, Paddy'}
                className="w-full min-h-[48px] px-4 rounded-xl border border-[#CBD6C8] text-sm text-[#111B14] focus:outline-none focus:border-[#15663A]"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileSelected}
              className="hidden"
            />

            <div className="rounded-2xl border-2 border-dashed border-[#C5D5C3] bg-[#F7FAF6] p-5 text-center">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Selected crop leaf"
                  className="w-full h-60 object-cover rounded-xl mb-4"
                />
              ) : (
                <div className="py-10 flex flex-col items-center">
                  <Camera className="w-10 h-10 text-[#15663A]" />
                  <p className="mt-3 text-sm font-semibold text-[#111B14]">
                    {lang === 'hi' ? 'पत्ती की साफ़ फ़ोटो चुनें' : 'Take or select a leaf photo'}
                  </p>
                  <p className="mt-1 text-xs text-[#546659]">
                    {lang === 'hi' ? 'धब्बे या कीट को कैमरे के पास रखें' : 'Hold damaged spots in clear natural daylight'}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 justify-center">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl border border-[#CBD6C8] bg-white text-sm font-semibold text-[#111B14] hover:bg-[#F1F6F0]"
                >
                  <Upload className="w-4 h-4" />
                  {previewUrl
                    ? lang === 'hi'
                      ? 'दूसरी फ़ोटो चुनें'
                      : 'Change Photo'
                    : lang === 'hi'
                      ? 'कैमरा / गैलरी'
                      : 'Camera / Gallery'}
                </button>
                {imageBase64 && (
                  <button
                    type="button"
                    onClick={handleAnalyze}
                    disabled={analyzing}
                    className="inline-flex items-center gap-2 min-h-[48px] px-6 py-2.5 rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60"
                  >
                    {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                    {analyzing
                      ? lang === 'hi'
                        ? 'जाँच हो रही है...'
                        : 'Diagnosing...'
                      : lang === 'hi'
                        ? 'रोग की जाँच करें'
                        : 'Diagnose Leaf'}
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 text-sm text-[#991B1B]">
                {error}
              </div>
            )}
          </div>

          {/* Diagnosis Results */}
          <div className="lg:col-span-7">
            {result ? (
              <div className="rounded-2xl border border-[#DCE4DA] bg-[#FAFBF9] p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4EAE2] pb-4">
                  <div>
                    <p className="text-xs font-semibold text-[#546659]">
                      {result.cropDetected} · {lang === 'hi' ? 'गंभीरता' : 'Severity'}: {result.severity}
                    </p>
                    <h3 className="text-2xl font-bold text-[#111B14] mt-1 flex items-center gap-2">
                      {result.isHealthy ? (
                        <CheckCircle2 className="w-6 h-6 text-[#15663A] shrink-0" />
                      ) : (
                        <ShieldAlert className="w-6 h-6 text-[#B45309] shrink-0" />
                      )}
                      {result.diseaseName}
                    </h3>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-xs text-[#546659]">{lang === 'hi' ? 'विश्वास स्तर' : 'Confidence'}</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#15663A]">{result.confidence}%</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onSpeak(
                          `${result.diseaseName}. Confidence ${result.confidence} percent. Organic remedy: ${result.organicRemedy}. Chemical remedy: ${result.chemicalRemedy}, dosage ${result.dosage}.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#DCE4DA] text-xs font-semibold text-[#111B14] hover:bg-[#F3F7F2]"
                    >
                      <Volume2 className="w-4 h-4 text-[#15663A]" />
                      {lang === 'hi' ? 'सुनें' : 'Read Aloud'}
                    </button>
                  </div>
                </div>

                {result.symptoms.length > 0 && (
                  <div>
                    <h4 className="text-sm font-bold text-[#111B14] mb-1.5">
                      {lang === 'hi' ? 'दिखने वाले लक्षण' : 'Observed Symptoms'}
                    </h4>
                    <ul className="list-disc list-inside space-y-1 text-sm text-[#35463B]">
                      {result.symptoms.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-white border border-[#DCE4DA]">
                    <p className="text-xs font-bold text-[#15663A]">
                      {lang === 'hi' ? 'जैविक उपचार (Organic)' : 'Organic Remedy'}
                    </p>
                    <p className="mt-1.5 text-sm text-[#243329] leading-relaxed">{result.organicRemedy}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white border border-[#DCE4DA]">
                    <p className="text-xs font-bold text-[#9A3412]">
                      {lang === 'hi' ? 'रासायनिक उपचार व मात्रा' : 'Chemical Remedy & Dosage'}
                    </p>
                    <p className="mt-1.5 text-sm text-[#243329] leading-relaxed">{result.chemicalRemedy}</p>
                    <p className="mt-2 text-xs font-mono font-semibold text-[#111B14]">
                      {lang === 'hi' ? 'मात्रा: ' : 'Dosage: '}
                      {result.dosage}
                    </p>
                  </div>
                </div>

                {result.preventiveSteps.length > 0 && (
                  <div>
                    <h4 className="text-sm font-bold text-[#111B14] mb-1.5">
                      {lang === 'hi' ? 'भविष्य में रोकथाम' : 'Preventive Measures'}
                    </h4>
                    <ul className="list-disc list-inside space-y-1 text-sm text-[#35463B]">
                      {result.preventiveSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Mandatory Expert Disclaimer */}
                <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FCD34D] flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                  <p className="text-xs text-[#78350F] leading-relaxed">
                    <strong>{lang === 'hi' ? 'कृषि विशेषज्ञ सलाह: ' : 'Consult an Expert if Unsure: '}</strong>
                    {result.expertNote ||
                      (lang === 'hi'
                        ? 'किसी भी रासायनिक छिड़काव से पहले अपने नज़दीकी कृषि विज्ञान केंद्र (KVK) या किसान कॉल सेंटर 1800-180-1551 से पुष्टि अवश्य करें।'
                        : 'Before applying chemical sprays, confirm the diagnosis with your local Krishi Vigyan Kendra (KVK) or Kisan Call Centre (1800-180-1551).')}
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#DCE4DA] bg-[#FAFBF9] p-8 text-center space-y-2">
                <p className="text-base font-bold text-[#111B14]">
                  {lang === 'hi' ? 'जाँच परिणाम यहाँ दिखेगा' : 'Diagnosis & Treatment Plan'}
                </p>
                <p className="text-sm text-[#546659] max-w-md mx-auto leading-relaxed">
                  {lang === 'hi'
                    ? 'फ़ोटो अपलोड करने के बाद आपको संभावित रोग, विश्वास प्रतिशत, जैविक व रासायनिक दवा की सटीक मात्रा मिलेगी।'
                    : 'Upload a crop leaf image on the left to see confidence score, organic remedies, chemical dosage, and preventive steps.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
