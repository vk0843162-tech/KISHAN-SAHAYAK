import { useCallback, useEffect, useRef, useState } from 'react';
import { INDIAN_DISTRICTS } from '../data/agriData';
import { DistrictOption, GpsErrorCode, GpsPosition, GpsState, Lang } from '../types';

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestDistrict(lat: number, lng: number): { district: DistrictOption; distanceKm: number } {
  let nearest = INDIAN_DISTRICTS[0];
  let minKm = Infinity;
  for (const d of INDIAN_DISTRICTS) {
    const km = haversineKm(lat, lng, d.lat, d.lng);
    if (km < minKm) {
      minKm = km;
      nearest = d;
    }
  }
  return { district: nearest, distanceKm: minKm };
}

function mapGeoError(code: number | undefined, lang: Lang): { errorCode: GpsErrorCode; message: string } {
  switch (code) {
    case 1:
      return {
        errorCode: 'permission_denied',
        message:
          lang === 'hi'
            ? 'लोकेशन अनुमति अस्वीकार की गई। कृपया ब्राउज़र सेटिंग में Location की अनुमति दें और फिर से प्रयास करें।'
            : 'Location permission was denied. Please allow Location access in your browser bar and tap Retry.',
      };
    case 2:
      return {
        errorCode: 'position_unavailable',
        message:
          lang === 'hi'
            ? 'अभी GPS सिग्नल उपलब्ध नहीं है। खुले स्थान पर जाएँ या लोकेशन सेवा (GPS) चालू करें।'
            : 'GPS signal is currently unavailable. Turn on device Location services or move near a window and retry.',
      };
    case 3:
      return {
        errorCode: 'timeout',
        message:
          lang === 'hi'
            ? 'GPS लोकेशन मिलने में समय लग गया। कृपया एक बार फिर "मेरा स्थान" दबाएँ।'
            : 'GPS lock timed out. Please tap Locate Me again to retry.',
      };
    default:
      return {
        errorCode: 'unknown',
        message:
          lang === 'hi'
            ? 'आपका GPS स्थान प्राप्त नहीं हो सका। कृपया पुनः प्रयास करें।'
            : 'Could not read your GPS location right now. Please try again.',
      };
  }
}

interface UseGpsLocationOptions {
  lang: Lang;
  onPositionUpdate?: (pos: GpsPosition, nearestDistrict: DistrictOption) => void;
}

export function useGpsLocation({ lang, onPositionUpdate }: UseGpsLocationOptions) {
  const [state, setState] = useState<GpsState>({
    status: 'idle',
    position: null,
    isWatching: false,
    errorCode: null,
    errorMessage: null,
  });

  const watchIdRef = useRef<number | null>(null);
  const callbackRef = useRef(onPositionUpdate);
  callbackRef.current = onPositionUpdate;

  const langRef = useRef(lang);
  langRef.current = lang;

  const applyPosition = useCallback((coords: GeolocationCoordinates, watching: boolean) => {
    const gpsPos: GpsPosition = {
      lat: Number(coords.latitude.toFixed(6)),
      lng: Number(coords.longitude.toFixed(6)),
      accuracyMeters: Number.isFinite(coords.accuracy) ? Math.round(coords.accuracy) : null,
      updatedAt: new Date().toISOString(),
    };
    const { district: nearest } = findNearestDistrict(gpsPos.lat, gpsPos.lng);

    setState({
      status: watching ? 'watching' : 'active',
      position: gpsPos,
      isWatching: watching,
      errorCode: null,
      errorMessage: null,
    });

    callbackRef.current?.(gpsPos, {
      district: nearest.district,
      state: nearest.state,
      lat: gpsPos.lat,
      lng: gpsPos.lng,
    });
  }, []);

  const stopLiveTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setState((prev) => ({
      ...prev,
      isWatching: false,
      status: prev.position ? 'active' : 'idle',
    }));
  }, []);

  const locateOnce = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        errorCode: 'unsupported',
        errorMessage:
          langRef.current === 'hi'
            ? 'यह ब्राउज़र GPS लोकेशन सपोर्ट नहीं करता।'
            : 'GPS geolocation is not supported in this browser.',
      }));
      return;
    }

    setState((prev) => ({
      ...prev,
      status: 'locating',
      errorCode: null,
      errorMessage: null,
    }));

    const onFail = (err: GeolocationPositionError) => {
      const mapped = mapGeoError(err.code, langRef.current);
      setState((prev) => ({
        ...prev,
        status: 'error',
        isWatching: false,
        errorCode: mapped.errorCode,
        errorMessage: mapped.message,
      }));
    };

    // High-accuracy GPS lock first; graceful network/Wi-Fi fallback on indoor timeout or unavailable
    navigator.geolocation.getCurrentPosition(
      (pos) => applyPosition(pos.coords, watchIdRef.current !== null),
      (err) => {
        if (err.code === 2 || err.code === 3) {
          navigator.geolocation.getCurrentPosition(
            (fallbackPos) => applyPosition(fallbackPos.coords, watchIdRef.current !== null),
            onFail,
            { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
          );
          return;
        }
        onFail(err);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  }, [applyPosition]);

  const startLiveTracking = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        errorCode: 'unsupported',
        errorMessage:
          langRef.current === 'hi'
            ? 'यह ब्राउज़र लाइव GPS ट्रैकिंग सपोर्ट नहीं करता।'
            : 'Live GPS tracking is not supported in this browser.',
      }));
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    setState((prev) => ({
      ...prev,
      status: 'locating',
      isWatching: true,
      errorCode: null,
      errorMessage: null,
    }));

    const id = navigator.geolocation.watchPosition(
      (pos) => applyPosition(pos.coords, true),
      (err) => {
        if (err.code === 1) {
          if (watchIdRef.current !== null) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
          }
          const mapped = mapGeoError(err.code, langRef.current);
          setState((prev) => ({
            ...prev,
            status: 'error',
            isWatching: false,
            errorCode: mapped.errorCode,
            errorMessage: mapped.message,
          }));
          return;
        }
        // For temporary signal drop while watching, try a single standard-accuracy fix
        navigator.geolocation.getCurrentPosition(
          (fallbackPos) => applyPosition(fallbackPos.coords, watchIdRef.current !== null),
          (fallbackErr) => {
            const mapped = mapGeoError(fallbackErr.code, langRef.current);
            setState((prev) => ({
              ...prev,
              status: 'error',
              errorCode: mapped.errorCode,
              errorMessage: mapped.message,
            }));
          },
          { enableHighAccuracy: false, timeout: 12000, maximumAge: 30000 }
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
    watchIdRef.current = id;
  }, [applyPosition]);

  const toggleLiveTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      stopLiveTracking();
    } else {
      startLiveTracking();
    }
  }, [startLiveTracking, stopLiveTracking]);

  const clearError = useCallback(() => {
    setState((prev) => ({
      ...prev,
      status: prev.isWatching ? 'watching' : prev.position ? 'active' : 'idle',
      errorCode: null,
      errorMessage: null,
    }));
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  return {
    gps: state,
    locateOnce,
    startLiveTracking,
    stopLiveTracking,
    toggleLiveTracking,
    clearError,
  };
}
