import { useState, type FormEvent } from 'react';
import { AlertCircle, Download, ImagePlus, Loader2, Sparkles } from 'lucide-react';
import { Lang } from '../types';

interface Props {
  lang: Lang;
}

export function ImageGeneratorView({ lang }: Props) {
  const isHindi = lang === 'hi';
  const [prompt, setPrompt] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const description = prompt.trim();
    if (!description || isGenerating) return;

    setIsGenerating(true);
    setError(null);
    setImage(null);
    try {
      const response = await fetch('/api/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: description }),
      });
      const result = (await response.json()) as { image?: string; error?: string };
      if (!response.ok) throw new Error(result.error || 'Image generation failed.');
      if (!result.image) throw new Error('The image service returned no image.');
      setImage(result.image);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate an image. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#EDE9FE] text-[#5B21B6] flex items-center justify-center shrink-0">
            <ImagePlus className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-[#111B14]">
              {isHindi ? 'AI चित्र स्टूडियो' : 'AI Image Studio'}
            </h2>
            <p className="mt-1 text-sm text-[#4A5D50]">
              {isHindi
                ? 'जिस चित्र की कल्पना है, उसका विवरण लिखें और AI से चित्र बनाएं।'
                : 'Describe the image you have in mind and let AI create it.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleGenerate} className="mt-6 space-y-3">
          <label htmlFor="image-prompt" className="block text-sm font-semibold text-[#28382D]">
            {isHindi ? 'चित्र का विवरण' : 'Image description'}
          </label>
          <textarea
            id="image-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={2000}
            rows={4}
            placeholder={
              isHindi
                ? 'उदाहरण: सुनहरी सुबह में हरे खेत के पास खड़ा एक किसान, प्राकृतिक और यथार्थवादी शैली'
                : 'Example: A farmer standing beside a green field at golden sunrise, natural realistic style'
            }
            className="w-full rounded-xl border border-[#CBD6C8] px-4 py-3 text-sm text-[#111B14] placeholder:text-[#778579] focus:outline-none focus:border-[#15663A] resize-y"
            required
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#546659]">
              {isHindi ? 'अधिकतम 2,000 अक्षर' : 'Maximum 2,000 characters'}
            </p>
            <button
              type="submit"
              disabled={!prompt.trim() || isGenerating}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {isGenerating
                ? isHindi
                  ? 'चित्र बना रहे हैं...'
                  : 'Generating image...'
                : isHindi
                  ? 'चित्र बनाएं'
                  : 'Generate image'}
            </button>
          </div>
        </form>

        {error && (
          <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {isGenerating && (
        <div className="rounded-2xl border border-[#DCE4DA] bg-white p-8 text-center text-sm text-[#546659]" aria-live="polite">
          {isHindi ? 'चित्र तैयार होने में थोड़ा समय लग सकता है।' : 'Image generation may take a little while.'}
        </div>
      )}

      {image && (
        <div className="rounded-2xl bg-white border border-[#DCE4DA] p-4 sm:p-5">
          <img
            src={image}
            alt={isHindi ? 'AI द्वारा बनाया गया चित्र' : 'AI-generated image'}
            className="w-full max-h-[720px] object-contain rounded-xl bg-[#F7FAF6]"
          />
          <a
            href={image}
            download="kisan-sahayak-generated-image.png"
            className="mt-4 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-[#CBD6C8] text-sm font-semibold text-[#15663A] hover:bg-[#F3F7F2]"
          >
            <Download className="w-4 h-4" />
            {isHindi ? 'चित्र डाउनलोड करें' : 'Download image'}
          </a>
        </div>
      )}
    </section>
  );
}
