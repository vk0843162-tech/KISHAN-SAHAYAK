import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CloudRain,
  CloudSun,
  Home,
  IndianRupee,
  ImagePlus,
  Landmark,
  Loader2,
  LocateFixed,
  MapPin,
  Radio,
  ShieldCheck,
  Sprout,
  Store,
  TriangleAlert,
  UserCircle2,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { INDIAN_DISTRICTS } from './data/agriData';
import { t, VOICE_HELP_SCRIPTS } from './i18n/translations';
import { useGpsLocation } from './hooks/useGpsLocation';
import { loadFromOfflineCache, saveToOfflineCache, useOnlineStatus, useVoiceTools } from './hooks/usePWA';
import { loadCropSchedules, loadLocalPrefs, saveLocalPrefs, subscribeLocalStore } from './lib/localStore';
import { AppSection, AuthSession, CropScheduleDoc, DistrictOption, Lang, WeatherData } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AuthDrawer } from './components/AuthDrawer';
import { MandiPricesView } from './components/MandiPricesView';
import { describeWeatherCode, WeatherView } from './components/WeatherView';
import { CropAdvisorView } from './components/CropAdvisorView';
import { DiseaseScannerView } from './components/DiseaseScannerView';
import { SchemesLoansView } from './components/SchemesLoansView';
import { LedgerView } from './components/LedgerView';
import { MarketplaceView } from './components/MarketplaceView';
import { CommunityExpertView } from './components/CommunityExpertView';
import { ImageGeneratorView } from './components/ImageGeneratorView';
import { SpeedInsights } from '@vercel/speed-insights/react';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

function KisanSahayakApp() {
  const initialPrefs = loadLocalPrefs();
  const initialDistrict =
    INDIAN_DISTRICTS.find((d) => d.district.toLowerCase() === initialPrefs?.district?.toLowerCase()) ||
    INDIAN_DISTRICTS[0];

  const [section, setSection] = useState<AppSection>('home');
  const [lang, setLang] = useState<Lang>(initialPrefs?.preferredLang === 'hi' ? 'hi' : 'en');
  const [district, setDistrict] = useState<DistrictOption>(initialDistrict);

  // Right-Side Slide-Over Auth Drawer & In-Memory Supabase Session (no localStorage token persistence)
  const [authDrawerOpen, setAuthDrawerOpen] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);

  // Weather state (shared between Home summary & Weather screen)
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // Active Crop Reminders on Home (synced from local storage)
  const [activeSchedules, setActiveSchedules] = useState<CropScheduleDoc[]>(() =>
    loadCropSchedules().filter((s) => s.status === 'active')
  );

  // Google Maps Demo Key Quota State
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const isOnline = useOnlineStatus();
  const { isSpeaking, isListening, speak, stopSpeaking, startListening } = useVoiceTools(lang);

  // Full Live GPS hook (one-shot high accuracy with fallback + explicit revocable watchPosition)
  const handleGpsPositionUpdate = useCallback(
    (_pos: { lat: number; lng: number }, nearestDistrict: DistrictOption) => {
      setDistrict(nearestDistrict);
      const latestPrefs = loadLocalPrefs();
      saveLocalPrefs({
        district: nearestDistrict.district,
        state: nearestDistrict.state,
        preferredLang: latestPrefs?.preferredLang || 'en',
        landAcres: latestPrefs?.landAcres || 2,
        soilType: latestPrefs?.soilType || 'alluvial',
        farmerName: latestPrefs?.farmerName || '',
      });
    },
    []
  );

  const {
    gps,
    locateOnce,
    toggleLiveTracking,
    clearError: clearGpsError,
  } = useGpsLocation({
    lang,
    onPositionUpdate: handleGpsPositionUpdate,
  });

  // Listen for Google Maps Platform quota events
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Keep Home crop reminders reactive whenever CropAdvisor saves/updates schedules
  useEffect(() => {
    return subscribeLocalStore(() => {
      setActiveSchedules(loadCropSchedules().filter((s) => s.status === 'active'));
    });
  }, []);

  // Fetch & cache 7-day weather
  const fetchWeather = useCallback(async (lat: number, lng: number, distName: string) => {
    const cacheKey = `weather_${distName}_${lat.toFixed(1)}_${lng.toFixed(1)}`;
    const cached = loadFromOfflineCache<WeatherData>(cacheKey, 3 * 60 * 60 * 1000);
    if (cached) {
      setWeather(cached);
    }
    if (!navigator.onLine) {
      if (!cached) {
        setWeatherError('Offline: no cached weather available for this district yet.');
      }
      return;
    }

    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const res = await fetch(`/api/weather?lat=${lat}&lng=${lng}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Weather request failed');
      setWeather(json as WeatherData);
      saveToOfflineCache(cacheKey, json);
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : 'Unable to load weather');
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWeather(district.lat, district.lng, district.district);
  }, [district, fetchWeather]);

  const handleChangeDistrict = (nextDistrictName: string) => {
    const found = INDIAN_DISTRICTS.find((d) => d.district === nextDistrictName);
    if (!found) return;
    setDistrict(found);
    saveLocalPrefs({
      district: found.district,
      state: found.state,
      preferredLang: lang,
      landAcres: initialPrefs?.landAcres || 2,
      soilType: initialPrefs?.soilType || 'alluvial',
      farmerName: authSession?.user.fullName || initialPrefs?.farmerName || '',
    });
  };

  const handleToggleLang = (nextLang: Lang) => {
    setLang(nextLang);
    stopSpeaking();
    saveLocalPrefs({
      district: district.district,
      state: district.state,
      preferredLang: nextLang,
      landAcres: initialPrefs?.landAcres || 2,
      soilType: initialPrefs?.soilType || 'alluvial',
      farmerName: authSession?.user.fullName || initialPrefs?.farmerName || '',
    });
  };

  const handleAuthSuccess = (nextSession: AuthSession) => {
    setAuthSession(nextSession);
    if (nextSession.user.fullName) {
      const latestPrefs = loadLocalPrefs();
      saveLocalPrefs({
        district: district.district,
        state: district.state,
        preferredLang: lang,
        landAcres: latestPrefs?.landAcres || 2,
        soilType: latestPrefs?.soilType || 'alluvial',
        farmerName: nextSession.user.fullName,
      });
    }
  };

  const handleSignOut = async () => {
    const token = authSession?.accessToken;
    setAuthSession(null);
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {
        // In-memory session is already cleared
      }
    }
  };

  const handleVoiceHelp = () => {
    if (isSpeaking) {
      stopSpeaking();
      return;
    }
    speak(VOICE_HELP_SCRIPTS[lang][section]);
  };

  const homeTiles: Array<{
    id: AppSection;
    title: string;
    sub: string;
    icon: React.ReactNode;
    accentBg: string;
    accentText: string;
  }> = [
    {
      id: 'mandi',
      title: t(lang, 'tileMandi'),
      sub: t(lang, 'tileMandiSub'),
      icon: <IndianRupee className="w-7 h-7" />,
      accentBg: 'bg-[#E9F5EC]',
      accentText: 'text-[#15663A]',
    },
    {
      id: 'weather',
      title: t(lang, 'tileWeather'),
      sub: t(lang, 'tileWeatherSub'),
      icon: <CloudSun className="w-7 h-7" />,
      accentBg: 'bg-[#E0F2FE]',
      accentText: 'text-[#0369A1]',
    },
    {
      id: 'crops',
      title: t(lang, 'tileCrops'),
      sub: t(lang, 'tileCropsSub'),
      icon: <Sprout className="w-7 h-7" />,
      accentBg: 'bg-[#ECFCCB]',
      accentText: 'text-[#3F6212]',
    },
    {
      id: 'disease',
      title: t(lang, 'tileDisease'),
      sub: t(lang, 'tileDiseaseSub'),
      icon: <Camera className="w-7 h-7" />,
      accentBg: 'bg-[#FEF3C7]',
      accentText: 'text-[#B45309]',
    },
    {
      id: 'schemes',
      title: t(lang, 'tileSchemes'),
      sub: t(lang, 'tileSchemesSub'),
      icon: <Landmark className="w-7 h-7" />,
      accentBg: 'bg-[#EDE9FE]',
      accentText: 'text-[#5B21B6]',
    },
    {
      id: 'ledger',
      title: t(lang, 'tileLedger'),
      sub: t(lang, 'tileLedgerSub'),
      icon: <Wallet className="w-7 h-7" />,
      accentBg: 'bg-[#FFEDD5]',
      accentText: 'text-[#C2410C]',
    },
    {
      id: 'market',
      title: t(lang, 'tileMarket'),
      sub: t(lang, 'tileMarketSub'),
      icon: <Store className="w-7 h-7" />,
      accentBg: 'bg-[#CCFBF1]',
      accentText: 'text-[#0F766E]',
    },
    {
      id: 'community',
      title: t(lang, 'tileCommunity'),
      sub: t(lang, 'tileCommunitySub'),
      icon: <Users className="w-7 h-7" />,
      accentBg: 'bg-[#E0E7FF]',
      accentText: 'text-[#3730A3]',
    },
    {
      id: 'imageGenerator',
      title: t(lang, 'tileImageGenerator'),
      sub: t(lang, 'tileImageGeneratorSub'),
      icon: <ImagePlus className="w-7 h-7" />,
      accentBg: 'bg-[#EDE9FE]',
      accentText: 'text-[#5B21B6]',
    },
  ];

  const weatherMeta = weather ? describeWeatherCode(weather.current.weatherCode, lang) : null;

  const accountButtonLabel = authSession
    ? authSession.user.fullName?.split(' ')[0] ||
      authSession.user.email?.split('@')[0] ||
      (lang === 'hi' ? 'खाता' : 'Account')
    : lang === 'hi'
      ? 'लॉगिन / साइन अप'
      : 'Login / Sign Up';

  return (
    <APIProvider apiKey={MAPS_API_KEY} language={lang} region="IN" libraries={['places', 'marker']}>
      <div className="min-h-screen flex flex-col bg-[#F8FAF7] text-[#111B14] pb-20 lg:pb-8 overflow-x-clip">
        {/* Mandatory Google Maps Demo Key Quota Banner */}
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Strict 3-Zone Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-[#E4EAE2]">
          <div className="max-w-7xl mx-auto h-full px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-6 lg:gap-8">
            {/* Zone 1: Single text brand wordmark */}
            <button
              type="button"
              onClick={() => setSection('home')}
              className="font-display text-lg lg:text-xl font-bold tracking-tight text-[#15663A] whitespace-nowrap shrink-0"
            >
              {t(lang, 'brand')}
            </button>

            {/* Zone 2: 5 clean single-line text nav links */}
            <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#4A5D50]">
              <button
                type="button"
                onClick={() => setSection('home')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 hover:text-[#111B14] ${
                  section === 'home' ? 'text-[#15663A] font-semibold underline underline-offset-8 decoration-2' : ''
                }`}
              >
                {t(lang, 'navHome')}
              </button>
              <button
                type="button"
                onClick={() => setSection('mandi')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 hover:text-[#111B14] ${
                  section === 'mandi' ? 'text-[#15663A] font-semibold underline underline-offset-8 decoration-2' : ''
                }`}
              >
                {t(lang, 'navMandi')}
              </button>
              <button
                type="button"
                onClick={() => setSection('disease')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 hover:text-[#111B14] ${
                  section === 'crops' || section === 'disease'
                    ? 'text-[#15663A] font-semibold underline underline-offset-8 decoration-2'
                    : ''
                }`}
              >
                {t(lang, 'navCropCare')}
              </button>
              <button
                type="button"
                onClick={() => setSection('ledger')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 hover:text-[#111B14] ${
                  section === 'schemes' || section === 'ledger'
                    ? 'text-[#15663A] font-semibold underline underline-offset-8 decoration-2'
                    : ''
                }`}
              >
                {t(lang, 'navFinance')}
              </button>
              <button
                type="button"
                onClick={() => setSection('market')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 hover:text-[#111B14] ${
                  section === 'market' || section === 'community' || section === 'imageGenerator'
                    ? 'text-[#15663A] font-semibold underline underline-offset-8 decoration-2'
                    : ''
                }`}
              >
                {t(lang, 'navMarket')}
              </button>
            </nav>

            {/* Zone 3: Single Top-Right Primary Action -> Right-Side Login & Sign Up Drawer */}
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => setAuthDrawerOpen(true)}
                className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 max-w-[175px] sm:max-w-[220px] ${
                  authSession
                    ? 'bg-[#EEF5EF] text-[#15663A] border border-[#C6DFCB] hover:bg-[#E1EFE4]'
                    : 'bg-[#15663A] text-white hover:bg-[#11522E]'
                }`}
              >
                {authSession ? (
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                ) : (
                  <UserCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">{accountButtonLabel}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Offline Banner */}
        {!isOnline && (
          <div className="bg-[#FEF3C7] border-b border-[#F59E0B] text-[#78350F] px-4 py-2.5 text-xs sm:text-sm">
            <div className="max-w-7xl mx-auto flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'offlineBanner')}</span>
            </div>
          </div>
        )}

        {/* Main Workspace Container */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-5 lg:py-7 space-y-5 sm:space-y-6">
          {/* Contextual Farmer Toolbar (District + Live GPS + Language + Voice Help + PWA Install) */}
          <div className="space-y-2.5 pb-4 border-b border-[#E4EAE2]">
            <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {section !== 'home' && (
                  <button
                    type="button"
                    onClick={() => setSection('home')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl bg-white border border-[#DCE4DA] text-xs sm:text-sm font-semibold text-[#111B14] hover:bg-[#F3F7F2] whitespace-nowrap"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    {t(lang, 'backHome')}
                  </button>
                )}

                <div className="inline-flex items-center gap-2 bg-white border border-[#DCE4DA] rounded-xl px-3 min-h-[44px] max-w-full">
                  <MapPin className="w-4 h-4 text-[#15663A] shrink-0" />
                  <select
                    aria-label="Select district"
                    value={district.district}
                    onChange={(e) => handleChangeDistrict(e.target.value)}
                    className="bg-transparent text-xs sm:text-sm font-semibold text-[#111B14] focus:outline-none pr-1 max-w-[170px] sm:max-w-none truncate"
                  >
                    {INDIAN_DISTRICTS.map((d) => (
                      <option key={d.district} value={d.district}>
                        {d.district}, {d.state}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Primary One-Tap GPS Locate Button */}
                <button
                  type="button"
                  onClick={locateOnce}
                  disabled={gps.status === 'locating'}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-70 ${
                    gps.position
                      ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8] hover:bg-[#DBEAFE]'
                      : 'bg-white border-[#DCE4DA] text-[#111B14] hover:bg-[#F3F7F2]'
                  }`}
                >
                  {gps.status === 'locating' ? (
                    <Loader2 className="w-4 h-4 text-[#2563EB] animate-spin shrink-0" />
                  ) : (
                    <LocateFixed className={`w-4 h-4 shrink-0 ${gps.position ? 'text-[#2563EB]' : 'text-[#15663A]'}`} />
                  )}
                  <span>
                    {gps.status === 'locating'
                      ? lang === 'hi'
                        ? 'खोज रहे हैं...'
                        : 'Locating...'
                      : gps.position
                        ? `${lang === 'hi' ? 'GPS सक्रिय' : 'GPS Active'}${
                            gps.position.accuracyMeters !== null ? ` · ±${gps.position.accuracyMeters}m` : ''
                          }`
                        : t(lang, 'useMyGps')}
                  </span>
                </button>

                {/* Explicit Revocable Live GPS Tracking Toggle */}
                <button
                  type="button"
                  onClick={toggleLiveTracking}
                  aria-pressed={gps.isWatching}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    gps.isWatching
                      ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                      : 'bg-white border border-[#DCE4DA] text-[#35463B] hover:bg-[#F3F7F2]'
                  }`}
                >
                  <Radio className={`w-4 h-4 shrink-0 ${gps.isWatching ? 'animate-pulse' : 'text-[#2563EB]'}`} />
                  <span>
                    {gps.isWatching
                      ? lang === 'hi'
                        ? 'लाइव ट्रैक चालू'
                        : 'Live GPS On'
                      : lang === 'hi'
                        ? 'लाइव ट्रैक'
                        : 'Live Track'}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Language Switcher */}
                <div className="inline-flex p-1 rounded-xl bg-[#EAF0E8]">
                  <button
                    type="button"
                    onClick={() => handleToggleLang('en')}
                    className={`min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      lang === 'en' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50]'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleLang('hi')}
                    className={`min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      lang === 'hi' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50]'
                    }`}
                  >
                    हिन्दी
                  </button>
                </div>

                {/* Voice Help Button on EVERY Screen */}
                <button
                  type="button"
                  onClick={handleVoiceHelp}
                  className={`inline-flex items-center gap-1.5 sm:gap-2 min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    isSpeaking
                      ? 'bg-[#B45309] text-white'
                      : 'bg-[#15663A] text-white hover:bg-[#11522E]'
                  }`}
                >
                  {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {isSpeaking ? t(lang, 'stopVoice') : t(lang, 'voiceHelp')}
                </button>

                <PWAInstallButton lang={lang} />
              </div>
            </div>

            {/* Live GPS Coordinates Summary or Actionable Error Recovery Bar */}
            {gps.errorMessage && (
              <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9A3412]">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{gps.errorMessage}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={locateOnce}
                    className="min-h-[36px] px-3 rounded-lg bg-[#9A3412] text-white font-semibold hover:bg-[#7C2D12]"
                  >
                    {lang === 'hi' ? 'पुनः प्रयास' : 'Retry GPS'}
                  </button>
                  <button
                    type="button"
                    onClick={clearGpsError}
                    aria-label="Dismiss GPS error"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#9A3412] hover:bg-[#FFEDD5]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {gps.position && !gps.errorMessage && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#35463B] bg-[#EFF6FF]/70 border border-[#DBEAFE] rounded-xl px-3.5 py-2">
                <span className="font-mono tabular-nums">
                  GPS {gps.position.lat.toFixed(5)}, {gps.position.lng.toFixed(5)}
                  {gps.position.accuracyMeters !== null ? ` · ±${gps.position.accuracyMeters}m` : ''}
                  {' · '}
                  {district.district}, {district.state}
                </span>
                <button
                  type="button"
                  onClick={() => setSection('mandi')}
                  className="font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
                >
                  {lang === 'hi' ? 'नज़दीकी मंडी नक्शे पर देखें →' : 'View Nearby Mandis on Map →'}
                </button>
              </div>
            )}
          </div>

          {/* ==================== HOME SCREEN ==================== */}
          {section === 'home' && (
            <div className="space-y-6 sm:space-y-8">
              {/* Hero Editorial Banner + Live Weather Snapshot */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
                <div className="lg:col-span-8 relative rounded-3xl overflow-hidden min-h-[240px] sm:min-h-[260px] lg:min-h-[300px] bg-[#163522] flex flex-col justify-end">
                  <img
                    src="/src/assets/images/hero_indian_farmland_1796100347754.jpg"
                    alt="Lush Indian wheat and mustard farmland at sunrise"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />
                  <div className="relative z-10 p-5 sm:p-6 lg:p-8 max-w-2xl">
                    <p className="text-xs font-semibold text-[#D9F99D] tracking-wide">
                      {district.district}, {district.state} · {lang === 'hi' ? 'ऑफ़लाइन-सक्षम कृषि साथी' : 'Offline-Ready Farmer Companion'}
                    </p>
                    <h1 className="mt-2 text-2xl sm:text-3xl lg:text-4xl font-bold text-white leading-tight">
                      {t(lang, 'heroTitle')}
                    </h1>
                    <p className="mt-2.5 text-sm sm:text-base text-white/90 leading-relaxed">
                      {t(lang, 'heroSubtitle')}
                    </p>
                  </div>
                </div>

                {/* Live Weather & Rain Alert Snapshot Card */}
                <div className="lg:col-span-4 rounded-3xl bg-white border border-[#DCE4DA] p-5 sm:p-6 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#546659]">
                        {district.district} · {lang === 'hi' ? 'आज का मौसम' : "Today's Weather"}
                      </p>
                      <button
                        type="button"
                        onClick={() => setSection('weather')}
                        className="text-xs font-semibold text-[#15663A] hover:underline"
                      >
                        {lang === 'hi' ? '7 दिन देखें' : '7-Day View'}
                      </button>
                    </div>

                    {weather && weatherMeta ? (
                      <div className="mt-3">
                        <div className="flex items-baseline gap-3">
                          <span className="text-4xl font-bold font-mono tabular-nums text-[#111B14]">
                            {weather.current.temp}°C
                          </span>
                          <span className="text-sm font-semibold text-[#35463B]">{weatherMeta.label}</span>
                        </div>
                        <p className="mt-2 text-xs text-[#546659] font-mono tabular-nums">
                          {lang === 'hi' ? 'नमी' : 'Humidity'} {weather.current.humidity}% · {lang === 'hi' ? 'हवा' : 'Wind'}{' '}
                          {weather.current.windSpeed} km/h · {lang === 'hi' ? 'कल बारिश' : 'Tomorrow Rain'} {weather.tomorrowRainProb}%
                        </p>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-2">
                        <div className="h-9 w-28 bg-[#EEF3EC] rounded animate-pulse" />
                        <div className="h-4 w-44 bg-[#F3F7F2] rounded animate-pulse" />
                      </div>
                    )}
                  </div>

                  {weather?.rainAlert ? (
                    <div className="rounded-xl bg-[#FEF3C7] border border-[#F59E0B] p-3.5 flex items-start gap-2.5">
                      <TriangleAlert className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-bold text-[#78350F]">{t(lang, 'rainAlertTitle')}</p>
                        <p className="text-xs text-[#92400E] mt-0.5">{t(lang, 'rainAlertBody')}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#F4F8F3] border border-[#E4EAE2] p-3.5 flex items-center gap-3">
                      <CloudRain className="w-5 h-5 text-[#15663A] shrink-0" />
                      <p className="text-xs text-[#28382D] leading-snug">
                        {lang === 'hi'
                          ? 'कल भारी बारिश का खतरा नहीं है। खेत के कार्य व छिड़काव सुबह करें।'
                          : 'No heavy rain alert for tomorrow. Morning hours are suitable for field spraying.'}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setSection('mandi')}
                    className="w-full min-h-[48px] rounded-xl bg-[#EEF5EF] text-[#15663A] text-sm font-semibold hover:bg-[#E1EFE4] transition-colors"
                  >
                    {lang === 'hi' ? 'आज के मंडी भाव देखें' : "Check Today's Mandi Prices"}
                  </button>
                </div>
              </section>

              {/* 8 Large High-Contrast Farmer Icon Tiles */}
              <section aria-label="Core Farming Services">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                  {homeTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => setSection(tile.id)}
                      className="group text-left min-h-[128px] sm:min-h-[136px] rounded-2xl bg-white border border-[#DCE4DA] p-4 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4 hover:border-[#15663A] hover:bg-[#FAFDF9] active:scale-[0.99] transition-all"
                    >
                      <div className={`w-12 h-12 sm:w-13 sm:h-13 rounded-2xl flex items-center justify-center ${tile.accentBg} ${tile.accentText}`}>
                        {tile.icon}
                      </div>
                      <div>
                        <h2 className="text-sm sm:text-lg font-bold text-[#111B14] leading-snug">
                          {tile.title}
                        </h2>
                        <p className="text-xs sm:text-sm text-[#546659] mt-1 leading-snug">
                          {tile.sub}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Active Crop Irrigation & Fertilizer Reminders */}
              <section className="rounded-2xl bg-white border border-[#DCE4DA] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-[#111B14]">{t(lang, 'activeReminders')}</h2>
                  <button
                    type="button"
                    onClick={() => setSection('crops')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F3F7F2] text-xs font-semibold text-[#15663A] hover:bg-[#E5EFE4]"
                  >
                    {lang === 'hi' ? 'फसल सलाह खोलें' : 'Open Crop Advisor'}
                  </button>
                </div>

                {activeSchedules.length === 0 ? (
                  <p className="mt-3 text-sm text-[#546659]">{t(lang, 'noReminders')}</p>
                ) : (
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeSchedules.map((sched) => (
                      <div key={sched.id} className="rounded-xl bg-[#F7FAF6] border border-[#E4EAE2] p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-bold text-[#111B14]">{sched.cropName}</p>
                          <span className="text-xs font-mono text-[#546659]">
                            {sched.landAcres} ac · {sched.sowingDate}
                          </span>
                        </div>
                        <p className="text-xs text-[#28382D]">{sched.milestones[0]}</p>
                        {sched.milestones[1] && (
                          <p className="text-xs text-[#546659]">{sched.milestones[1]}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ==================== FEATURE VIEWS ==================== */}
          {section === 'mandi' && (
            <MandiPricesView
              lang={lang}
              district={district}
              gps={gps}
              onLocateGps={locateOnce}
              onToggleLiveGps={toggleLiveTracking}
              onSpeak={speak}
            />
          )}

          {section === 'weather' && (
            <WeatherView
              lang={lang}
              district={district}
              weather={weather}
              loading={weatherLoading}
              error={weatherError}
              gps={gps}
              onRefresh={() => fetchWeather(district.lat, district.lng, district.district)}
              onDetectGps={locateOnce}
              onToggleLiveGps={toggleLiveTracking}
              onSpeak={speak}
            />
          )}

          {section === 'crops' && (
            <CropAdvisorView
              lang={lang}
              defaultSoil={initialPrefs?.soilType || 'alluvial'}
              defaultLandAcres={initialPrefs?.landAcres || 2}
              onSpeak={speak}
            />
          )}

          {section === 'disease' && <DiseaseScannerView lang={lang} onSpeak={speak} />}

          {section === 'schemes' && (
            <SchemesLoansView
              lang={lang}
              district={district}
              defaultLandAcres={initialPrefs?.landAcres || 2}
              onSpeak={speak}
            />
          )}

          {section === 'ledger' && (
            <LedgerView
              lang={lang}
              isListening={isListening}
              onStartVoice={startListening}
            />
          )}

          {section === 'market' && (
            <MarketplaceView
              lang={lang}
              district={district}
              gps={gps}
              onLocateGps={locateOnce}
              onToggleLiveGps={toggleLiveTracking}
              authUser={authSession?.user ?? null}
            />
          )}

          {section === 'community' && (
            <CommunityExpertView
              lang={lang}
              district={district}
              gps={gps}
              onLocateGps={locateOnce}
              onToggleLiveGps={toggleLiveTracking}
              authUser={authSession?.user ?? null}
            />
          )}

          {section === 'imageGenerator' && <ImageGeneratorView lang={lang} />}
        </main>

        {/* Quiet Footer */}
        <footer className="hidden lg:block max-w-7xl w-full mx-auto px-8 pt-6 pb-4 border-t border-[#E4EAE2] text-xs text-[#546659]">
          <div className="flex items-center justify-between gap-4">
            <span>Kisan Sahayak · Offline-capable PWA for Indian Farmers</span>
            <span>Kisan Call Centre: 1800-180-1551 · Maps powered by Google Maps Platform</span>
          </div>
        </footer>

        {/* Compact Mobile Thumb-Zone Bottom Navigation (56px height, <15% sticky chrome cap) */}
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-[#DCE4DA] grid grid-cols-5 items-center"
        >
          <button
            type="button"
            onClick={() => setSection('home')}
            className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              section === 'home' ? 'text-[#15663A]' : 'text-[#546659]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>{t(lang, 'navHome')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('mandi')}
            className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              section === 'mandi' ? 'text-[#15663A]' : 'text-[#546659]'
            }`}
          >
            <IndianRupee className="w-5 h-5" />
            <span>{lang === 'hi' ? 'मंडी' : 'Mandi'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('market')}
            className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              section === 'market' ? 'text-[#15663A]' : 'text-[#546659]'
            }`}
          >
            <Store className="w-5 h-5" />
            <span>{lang === 'hi' ? 'बाज़ार' : 'Market'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('disease')}
            className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              section === 'disease' ? 'text-[#15663A]' : 'text-[#546659]'
            }`}
          >
            <Camera className="w-5 h-5" />
            <span>{lang === 'hi' ? 'स्कैन' : 'Scan'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('ledger')}
            className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              section === 'ledger' ? 'text-[#15663A]' : 'text-[#546659]'
            }`}
          >
            <Wallet className="w-5 h-5" />
            <span>{lang === 'hi' ? 'खाता' : 'Ledger'}</span>
          </button>
        </nav>

        {/* Right-Side Slide-Over Login & Sign Up Drawer */}
        <AuthDrawer
          open={authDrawerOpen}
          onClose={() => setAuthDrawerOpen(false)}
          lang={lang}
          onToggleLang={handleToggleLang}
          session={authSession}
          onAuthSuccess={handleAuthSuccess}
          onSignOut={handleSignOut}
          district={district}
          gps={gps}
          onLocateGps={locateOnce}
          onToggleLiveGps={toggleLiveTracking}
        />
      </div>
    </APIProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KisanSahayakApp />
      <SpeedInsights />
    </ErrorBoundary>
  );
}
