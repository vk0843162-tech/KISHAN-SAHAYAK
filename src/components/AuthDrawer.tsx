import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LocateFixed,
  LogOut,
  Mail,
  MapPin,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { AuthSession, DistrictOption, GpsState, Lang } from '../types';

type AuthMode = 'login' | 'signup';

interface AuthDrawerProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  onToggleLang: (lang: Lang) => void;
  session: AuthSession | null;
  onAuthSuccess: (session: AuthSession) => void;
  onSignOut: () => Promise<void>;
  district: DistrictOption;
  gps: GpsState;
  onLocateGps: () => void;
  onToggleLiveGps: () => void;
}

export const AuthDrawer: React.FC<AuthDrawerProps> = ({
  open,
  onClose,
  lang,
  onToggleLang,
  session,
  onAuthSuccess,
  onSignOut,
  district,
  gps,
  onLocateGps,
  onToggleLiveGps,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');

  // Email Login & Signup state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Shared feedback state
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Escape key & body scroll lock
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    setBusy(true);
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });
      const data = (await resp.json()) as { session?: AuthSession; error?: string };
      if (!resp.ok || !data.session) {
        setErrorMsg(data.error || 'Login failed. Please check your credentials.');
        return;
      }

      onAuthSuccess(data.session);
      setPassword('');
    } catch {
      setErrorMsg(lang === 'hi' ? 'लॉगिन में नेटवर्क त्रुटि हुई।' : 'Network error during login.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg(lang === 'hi' ? 'कृपया अपना पूरा नाम लिखें।' : 'Please enter your full name.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg(
        lang === 'hi'
          ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
          : 'Password must be at least 6 characters long.'
      );
      return;
    }

    setBusy(true);
    try {
      const resp = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
        }),
      });
      const data = (await resp.json()) as {
        session?: AuthSession;
        requiresEmailConfirmation?: boolean;
        message?: string;
        error?: string;
      };

      if (!resp.ok) {
        setErrorMsg(data.error || 'Could not create account.');
        return;
      }

      if (data.session) {
        onAuthSuccess(data.session);
        setPassword('');
      } else {
        setInfoMsg(
          data.message ||
            (lang === 'hi'
              ? 'खाता बन गया! कृपया अपना ईमेल सत्यापित करें और फिर लॉगिन करें।'
              : 'Account created! Please check your email inbox to confirm your address, then sign in.')
        );
        setMode('login');
        setPassword('');
      }
    } catch {
      setErrorMsg(lang === 'hi' ? 'खाता बनाने में नेटवर्क त्रुटि हुई।' : 'Network error during sign up.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutClick = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await onSignOut();
    } finally {
      setBusy(false);
    }
  };

  const displayInitial = (
    session?.user.fullName?.[0] ||
    session?.user.email?.[0] ||
    'K'
  ).toUpperCase();

  return (
    <div
      className={`fixed inset-0 z-50 transition-opacity duration-300 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-hidden={!open}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-[#0D1A11]/45 backdrop-blur-[2px]"
      />

      {/* Right-Side Slide-Over Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={lang === 'hi' ? 'किसान खाता लॉगिन व साइन अप' : 'Farmer Account Login & Sign Up'}
        className={`absolute top-0 right-0 h-full w-full max-w-[420px] bg-[#FAFBF8] border-l border-[#DCE4DA] shadow-2xl flex flex-col transform transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-white border-b border-[#E4EAE2] shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#111B14] truncate">
              {session
                ? lang === 'hi'
                  ? 'मेरा किसान खाता'
                  : 'My Farmer Account'
                : lang === 'hi'
                  ? 'लॉगिन व साइन अप'
                  : 'Login & Sign Up'}
            </h2>
            <p className="text-xs text-[#546659] truncate mt-0.5">
              {lang === 'hi'
                ? 'Supabase सुरक्षित किसान खाता'
                : 'Secured by Supabase Email Authentication'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'hi' ? 'बंद करें' : 'Close drawer'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4A5D50] hover:bg-[#EEF3EC] hover:text-[#111B14] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {session ? (
            /* ==================== SIGNED-IN FARMER PROFILE ==================== */
            <div className="space-y-5">
              <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 space-y-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#15663A] text-white font-display text-xl font-bold flex items-center justify-center shrink-0">
                    {displayInitial}
                  </div>
                  <div className="min-w-0">
                    <p className="text-base font-bold text-[#111B14] truncate">
                      {session.user.fullName || (lang === 'hi' ? 'किसान सदस्य' : 'Farmer Member')}
                    </p>
                    <p className="text-xs text-[#15663A] font-semibold flex items-center gap-1 mt-0.5">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      {lang === 'hi' ? 'ईमेल खाता सक्रिय' : 'Active Account'}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#ECF1EB] space-y-2.5 text-sm">
                  {session.user.email && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#546659] flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5" />
                        {lang === 'hi' ? 'ईमेल' : 'Email'}
                      </span>
                      <span className="font-medium text-[#111B14] truncate">{session.user.email}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#546659] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      {lang === 'hi' ? 'ज़िला' : 'District'}
                    </span>
                    <span className="font-semibold text-[#111B14]">
                      {district.district}, {district.state}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Live GPS Control Inside Drawer */}
              <div className="rounded-2xl bg-white border border-[#DCE4DA] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#111B14] flex items-center gap-1.5">
                    <LocateFixed className="w-4 h-4 text-[#2563EB]" />
                    {lang === 'hi' ? 'लाइव GPS स्थिति' : 'Live GPS Status'}
                  </p>
                  <span className="text-xs font-mono tabular-nums text-[#4A5D50]">
                    {gps.position
                      ? `${gps.position.lat.toFixed(4)}, ${gps.position.lng.toFixed(4)}`
                      : lang === 'hi'
                        ? 'बंद'
                        : 'Inactive'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onLocateGps}
                    className="min-h-[44px] px-3 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] text-xs font-semibold hover:bg-[#DBEAFE] transition-colors"
                  >
                    {lang === 'hi' ? 'स्थान अपडेट करें' : 'Update GPS Pin'}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleLiveGps}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                      gps.isWatching
                        ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                        : 'bg-[#F3F7F2] text-[#28382D] hover:bg-[#E5EFE4]'
                    }`}
                  >
                    {gps.isWatching
                      ? lang === 'hi'
                        ? 'लाइव GPS रोकें'
                        : 'Pause Live GPS'
                      : lang === 'hi'
                        ? 'लाइव ट्रैक चालू'
                        : 'Start Live Track'}
                  </button>
                </div>
              </div>

              {/* Language Quick Toggle */}
              <div className="rounded-2xl bg-white border border-[#DCE4DA] p-4 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[#35463B]">
                  {lang === 'hi' ? 'ऐप की भाषा' : 'App Language'}
                </span>
                <div className="inline-flex p-1 rounded-xl bg-[#EAF0E8]">
                  <button
                    type="button"
                    onClick={() => onToggleLang('en')}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                      lang === 'en' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50]'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleLang('hi')}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                      lang === 'hi' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50]'
                    }`}
                  >
                    हिन्दी
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleLogoutClick()}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-sm font-semibold hover:bg-[#FEE2E2] transition-colors disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
                {lang === 'hi' ? 'लॉगआउट करें' : 'Sign Out'}
              </button>
            </div>
          ) : (
            /* ==================== SIGNED-OUT AUTH FLOWS ==================== */
            <>
              {/* 2-Tab Mode Switcher: Login & Sign Up */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#EAF0E8] gap-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    mode === 'login' ? 'bg-white text-[#15663A] shadow-sm' : 'text-[#4A5D50] hover:text-[#111B14]'
                  }`}
                >
                  <User className="w-4 h-4 shrink-0" />
                  {lang === 'hi' ? 'लॉगिन' : 'Login'}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    mode === 'signup' ? 'bg-white text-[#15663A] shadow-sm' : 'text-[#4A5D50] hover:text-[#111B14]'
                  }`}
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  {lang === 'hi' ? 'साइन अप' : 'Sign Up'}
                </button>
              </div>

              {/* Feedback Banners */}
              {infoMsg && (
                <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-medium text-[#065F46] flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{infoMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-start gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {/* ===== TAB 1: EMAIL LOGIN ===== */}
              {mode === 'login' && (
                <form
                  onSubmit={(e) => void handleEmailLogin(e)}
                  className="rounded-2xl bg-white border border-[#DCE4DA] p-5 space-y-4"
                >
                  <div>
                    <h3 className="text-base font-bold text-[#111B14]">
                      {lang === 'hi' ? 'अपने खाते में लॉगिन करें' : 'Sign In with Email'}
                    </h3>
                    <p className="text-xs text-[#546659] mt-1">
                      {lang === 'hi'
                        ? 'अपने पंजीकृत ईमेल और पासवर्ड से लॉगिन करें।'
                        : 'Use your registered email and password to access your farmer profile.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#35463B] mb-1.5">
                      {lang === 'hi' ? 'ईमेल पता *' : 'Email Address *'}
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="farmer@example.com"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] text-sm text-[#111B14] focus:outline-none focus:border-[#15663A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#35463B] mb-1.5">
                      {lang === 'hi' ? 'पासवर्ड *' : 'Password *'}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[48px] pl-3.5 pr-12 rounded-xl border border-[#CBD6C8] text-sm text-[#111B14] focus:outline-none focus:border-[#15663A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[#546659] hover:text-[#111B14]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] transition-colors disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <User className="w-4 h-4" />}
                    {busy ? (lang === 'hi' ? 'लॉगिन हो रहा है...' : 'Signing In...') : lang === 'hi' ? 'लॉगिन करें' : 'Sign In'}
                  </button>
                </form>
              )}

              {/* ===== TAB 2: SIGN UP ===== */}
              {mode === 'signup' && (
                <form
                  onSubmit={(e) => void handleEmailSignup(e)}
                  className="rounded-2xl bg-white border border-[#DCE4DA] p-5 space-y-3.5"
                >
                  <div>
                    <h3 className="text-base font-bold text-[#111B14]">
                      {lang === 'hi' ? 'नया किसान खाता बनाएँ' : 'Create Farmer Account'}
                    </h3>
                    <p className="text-xs text-[#546659] mt-1">
                      {lang === 'hi'
                        ? 'ऑर्डर चेकआउट और फसल विवरण तेजी से भरने के लिए खाता बनाएँ।'
                        : 'Register with your name and email to prefill orders and farm tools.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#35463B] mb-1">
                      {lang === 'hi' ? 'पूरा नाम *' : 'Full Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={lang === 'hi' ? 'जैसे: राजेश कुमार' : 'e.g., Rajesh Kumar'}
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] text-sm text-[#111B14] focus:outline-none focus:border-[#15663A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#35463B] mb-1">
                      {lang === 'hi' ? 'ईमेल पता *' : 'Email Address *'}
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="farmer@example.com"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] text-sm text-[#111B14] focus:outline-none focus:border-[#15663A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#35463B] mb-1">
                      {lang === 'hi' ? 'पासवर्ड (कम से कम 6 अक्षर) *' : 'Password (min 6 characters) *'}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[48px] pl-3.5 pr-12 rounded-xl border border-[#CBD6C8] text-sm text-[#111B14] focus:outline-none focus:border-[#15663A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[#546659] hover:text-[#111B14]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] transition-colors disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                    {busy
                      ? lang === 'hi'
                        ? 'खाता बन रहा है...'
                        : 'Creating Account...'
                      : lang === 'hi'
                        ? 'खाता बनाएँ'
                        : 'Create Account'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-[#E4EAE2] text-[11px] text-[#546659] flex items-center justify-between gap-2 shrink-0">
          <span>{lang === 'hi' ? 'किसान सहायक सुरक्षा' : 'Kisan Sahayak Account'}</span>
          <span className="font-mono tabular-nums">
            {district.district}, {district.state}
          </span>
        </div>
      </aside>
    </div>
  );
};
