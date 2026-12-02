import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';
import { Lang } from '../types';

interface Props {
  lang: Lang;
}

export const PWAInstallButton: React.FC<Props> = ({ lang }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#EEF5EF] text-[#15663A] border border-[#C6DFCB] text-sm font-semibold hover:bg-[#E1EFE4] transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4 shrink-0" />
        {lang === 'hi' ? 'ऐप इंस्टॉल करें' : 'Install App'}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#EEF5EF] text-[#15663A] border border-[#C6DFCB] text-sm font-semibold hover:bg-[#E1EFE4] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" />
          {lang === 'hi' ? 'होम स्क्रीन पर जोड़ें' : 'Add to Home'}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white border border-[#DCE4DA] p-6">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-lg font-bold text-[#111B14]">
                  {lang === 'hi' ? 'iPhone पर ऐप इंस्टॉल करें' : 'Install on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4A5D50] hover:bg-[#F1F6F0]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm text-[#35463B] list-decimal list-inside leading-relaxed">
                <li>
                  {lang === 'hi'
                    ? 'Safari के नीचे Share बटन पर टैप करें।'
                    : 'Tap the Share button in the Safari toolbar.'}
                </li>
                <li>
                  {lang === 'hi'
                    ? 'नीचे स्क्रॉल करें और "Add to Home Screen" चुनें।'
                    : 'Scroll down and tap "Add to Home Screen".'}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] transition-colors"
              >
                {lang === 'hi' ? 'ठीक है' : 'Got it'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
