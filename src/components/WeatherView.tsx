import React from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudRain,
  CloudSun,
  Droplets,
  Loader2,
  LocateFixed,
  Radio,
  RefreshCw,
  Sun,
  TriangleAlert,
  Wind,
} from 'lucide-react';
import { DistrictOption, GpsState, Lang, WeatherData } from '../types';

interface Props {
  lang: Lang;
  district: DistrictOption;
  weather: WeatherData | null;
  loading: boolean;
  error: string | null;
  gps?: GpsState;
  onRefresh: () => void;
  onDetectGps: () => void;
  onToggleLiveGps?: () => void;
  onSpeak: (text: string) => void;
}

export function describeWeatherCode(code: number, lang: Lang): { label: string; icon: 'sun' | 'partly' | 'cloud' | 'drizzle' | 'rain' } {
  if (code === 0) return { label: lang === 'hi' ? 'साफ़ आसमान' : 'Clear Sky', icon: 'sun' };
  if (code <= 3) return { label: lang === 'hi' ? 'हल्के बादल' : 'Partly Cloudy', icon: 'partly' };
  if (code <= 48) return { label: lang === 'hi' ? 'कोहरा / बादल' : 'Cloudy / Fog', icon: 'cloud' };
  if (code <= 57) return { label: lang === 'hi' ? 'बूँदाबाँदी' : 'Light Drizzle', icon: 'drizzle' };
  return { label: lang === 'hi' ? 'बारिश / गरज' : 'Rain / Showers', icon: 'rain' };
}

const WeatherIcon: React.FC<{ kind: 'sun' | 'partly' | 'cloud' | 'drizzle' | 'rain'; className?: string }> = ({ kind, className = 'w-6 h-6' }) => {
  switch (kind) {
    case 'sun':
      return <Sun className={`${className} text-[#D97706]`} />;
    case 'partly':
      return <CloudSun className={`${className} text-[#D97706]`} />;
    case 'cloud':
      return <Cloud className={`${className} text-[#546659]`} />;
    case 'drizzle':
      return <CloudDrizzle className={`${className} text-[#0284C7]`} />;
    case 'rain':
      return <CloudRain className={`${className} text-[#0369A1]`} />;
  }
};

export const WeatherView: React.FC<Props> = ({
  lang,
  district,
  weather,
  loading,
  error,
  gps,
  onRefresh,
  onDetectGps,
  onToggleLiveGps,
  onSpeak,
}) => {
  const currentMeta = weather ? describeWeatherCode(weather.current.weatherCode, lang) : null;

  const sprayAdvice = weather
    ? weather.rainAlert
      ? lang === 'hi'
        ? `कल बारिश की संभावना ${weather.tomorrowRainProb}% है। कीटनाशक छिड़काव टालें और खलिहान में अनाज ढककर रखें।`
        : `Tomorrow's rain probability is ${weather.tomorrowRainProb}%. Delay pesticide spraying and protect harvested grain.`
      : weather.current.windSpeed > 18
        ? lang === 'hi'
          ? 'हवा तेज़ है (18+ किमी/घंटा)। दवा का छिड़काव सुबह शांत हवा में करें।'
          : 'Wind speed is elevated (18+ km/h). Spray early morning when wind settles to avoid drift.'
        : lang === 'hi'
          ? 'मौसम छिड़काव और सिंचाई के लिए अनुकूल है। सुबह या शाम का समय चुनें।'
          : 'Conditions are suitable for spraying and field work. Prefer early morning or late afternoon.'
    : '';

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-4 sm:p-5 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-bold text-[#111B14]">
              {lang === 'hi' ? '7-दिवसीय कृषि मौसम' : '7-Day Farm Weather'}
            </h2>
            <p className="text-xs sm:text-sm text-[#4A5D50] mt-1">
              {district.district}, {district.state} · Open-Meteo Live Forecast
              {gps?.position && (
                <span className="ml-1.5 font-mono tabular-nums font-semibold text-[#1D4ED8]">
                  · GPS {gps.position.lat.toFixed(3)}, {gps.position.lng.toFixed(3)}
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDetectGps}
              disabled={gps?.status === 'locating'}
              className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-[48px] px-3.5 sm:px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                gps?.position
                  ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]'
                  : 'border-[#DCE4DA] text-[#111B14] hover:bg-[#F3F7F2]'
              }`}
            >
              {gps?.status === 'locating' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
              ) : (
                <LocateFixed className={`w-4 h-4 ${gps?.position ? 'text-[#2563EB]' : 'text-[#15663A]'}`} />
              )}
              {gps?.status === 'locating'
                ? lang === 'hi'
                  ? 'खोज रहे हैं...'
                  : 'Locating...'
                : lang === 'hi'
                  ? 'मेरा GPS'
                  : 'Use My GPS'}
            </button>
            {onToggleLiveGps && (
              <button
                type="button"
                onClick={onToggleLiveGps}
                className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[48px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  gps?.isWatching
                    ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                    : 'border border-[#DCE4DA] text-[#111B14] hover:bg-[#F3F7F2]'
                }`}
              >
                <Radio className={`w-4 h-4 ${gps?.isWatching ? 'animate-pulse' : 'text-[#2563EB]'}`} />
                {gps?.isWatching
                  ? lang === 'hi'
                    ? 'लाइव चालू'
                    : 'Live On'
                  : lang === 'hi'
                    ? 'लाइव GPS'
                    : 'Live GPS'}
              </button>
            )}
            {weather && (
              <button
                type="button"
                onClick={() =>
                  onSpeak(
                    lang === 'hi'
                      ? `${district.district} में अभी तापमान ${weather.current.temp} डिग्री है। ${sprayAdvice}`
                      : `Current temperature in ${district.district} is ${weather.current.temp} degrees Celsius. ${sprayAdvice}`
                  )
                }
                className="min-h-[44px] sm:min-h-[48px] px-3.5 sm:px-4 py-2 rounded-xl border border-[#DCE4DA] text-xs sm:text-sm font-semibold text-[#111B14] hover:bg-[#F3F7F2] whitespace-nowrap"
              >
                {lang === 'hi' ? 'मौसम सुनें' : 'Read Forecast'}
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[48px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#15663A] text-white text-xs sm:text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {lang === 'hi' ? 'अपडेट' : 'Update'}
            </button>
          </div>
        </div>
      </div>

      {error && !weather && (
        <div className="rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] p-5 text-sm text-[#9A3412]">{error}</div>
      )}

      {weather && currentMeta && (
        <>
          {/* Rain Alert Banner when tomorrow >= 60% */}
          {weather.rainAlert && (
            <div className="rounded-2xl bg-[#FEF3C7] border border-[#F59E0B] p-5 flex items-start gap-4">
              <TriangleAlert className="w-6 h-6 text-[#B45309] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-[#78350F]">
                  {lang === 'hi'
                    ? `कल तेज़ बारिश अलर्ट (${weather.tomorrowRainProb}% संभावना)`
                    : `Rain Alert Tomorrow (${weather.tomorrowRainProb}% probability)`}
                </h3>
                <p className="text-sm text-[#92400E] mt-1">{sprayAdvice}</p>
              </div>
            </div>
          )}

          {/* Current Conditions + Farm Advisory */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-2xl bg-white border border-[#DCE4DA] p-6 flex flex-col justify-between">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#546659]">
                    {lang === 'hi' ? 'अभी का मौसम' : 'Right Now'}
                  </p>
                  <p className="mt-2 text-5xl font-bold font-mono tabular-nums text-[#111B14]">
                    {weather.current.temp}°C
                  </p>
                  <p className="mt-1 text-base font-semibold text-[#35463B]">{currentMeta.label}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#F4F8F3]">
                  <WeatherIcon kind={currentMeta.icon} className="w-10 h-10" />
                </div>
              </div>

              <div className="mt-6 pt-5 border-t border-[#E8EEE6] grid grid-cols-3 gap-4">
                <div>
                  <p className="text-xs text-[#546659] flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5" />
                    {lang === 'hi' ? 'नमी' : 'Humidity'}
                  </p>
                  <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#111B14]">
                    {weather.current.humidity}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#546659] flex items-center gap-1">
                    <Wind className="w-3.5 h-3.5" />
                    {lang === 'hi' ? 'हवा' : 'Wind'}
                  </p>
                  <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#111B14]">
                    {weather.current.windSpeed} km/h
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#546659]">
                    {lang === 'hi' ? 'महसूस' : 'Feels Like'}
                  </p>
                  <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#111B14]">
                    {weather.current.feelsLike}°C
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl bg-white border border-[#DCE4DA] p-6 flex flex-col justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#111B14]">
                  {lang === 'hi' ? 'खेत कार्य व छिड़काव सलाह' : 'Field Work & Spraying Advisory'}
                </h3>
                <p className="mt-2.5 text-sm text-[#35463B] leading-relaxed">{sprayAdvice}</p>
              </div>
              <div className="mt-6 pt-5 border-t border-[#E8EEE6] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="p-4 rounded-xl bg-[#F5F9F4]">
                  <p className="text-xs font-semibold text-[#546659]">
                    {lang === 'hi' ? 'कल बारिश संभावना' : "Tomorrow's Rain Risk"}
                  </p>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#111B14]">
                    {weather.tomorrowRainProb}%
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F5F9F4]">
                  <p className="text-xs font-semibold text-[#546659]">
                    {lang === 'hi' ? 'ऑफ़लाइन कैश स्थिति' : 'Offline Cache'}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#15663A]">
                    {lang === 'hi' ? '3 घंटे के लिए सुरक्षित' : 'Saved for offline viewing'}
                  </p>
                  <p className="text-xs text-[#546659] mt-0.5 font-mono tabular-nums">
                    {new Date(weather.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 7-Day Forecast Grid */}
          <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 lg:p-6">
            <h3 className="text-lg font-bold text-[#111B14] mb-4">
              {lang === 'hi' ? 'आने वाले 7 दिनों का पूर्वानुमान' : 'Next 7 Days Forecast'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {weather.daily.map((day, idx) => {
                const meta = describeWeatherCode(day.weatherCode, lang);
                const dateObj = new Date(day.date + 'T00:00:00');
                const dayLabel =
                  idx === 0
                    ? lang === 'hi'
                      ? 'आज'
                      : 'Today'
                    : idx === 1
                      ? lang === 'hi'
                        ? 'कल'
                        : 'Tomorrow'
                      : dateObj.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short', day: 'numeric' });
                return (
                  <div
                    key={day.date}
                    className={`rounded-xl p-4 border flex flex-col items-center text-center ${
                      day.rainProb >= 60 ? 'bg-[#FFFBEB] border-[#FCD34D]' : 'bg-[#FAFBF9] border-[#E4EAE2]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#35463B]">{dayLabel}</p>
                    <div className="my-3">
                      <WeatherIcon kind={meta.icon} className="w-7 h-7" />
                    </div>
                    <p className="text-base font-bold font-mono tabular-nums text-[#111B14]">
                      {day.tempMax}° <span className="text-[#6B7D70] font-normal">/ {day.tempMin}°</span>
                    </p>
                    <p className="mt-1.5 text-xs font-mono tabular-nums font-semibold text-[#0369A1]">
                      {day.rainProb}% {lang === 'hi' ? 'बारिश' : 'rain'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#546659]">{meta.label}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
