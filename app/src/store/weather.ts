// Weather at the factory, from Open-Meteo (free, no key, no Cloud Function needed).
// The admin sets the place once (More → Weather place); it is kept in settings/weather:
//   { place: "Prayagraj", pinLat?: number|null, pinLon?: number|null }
// Every phone then asks Open-Meteo itself and keeps the answer for 30 minutes.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import { useStore } from './store';

export interface WeatherSettings {
  place?: string;
  /** exact location typed by the admin; null/missing = look the place name up */
  pinLat?: number | null;
  pinLon?: number | null;
}

export interface WeatherDay {
  code: number;
  text: { hi: string; en: string };
  maxC: number;
  minC: number;
  sunrise: string;
  sunset: string;
  rainChance: number;
}
export interface Weather {
  place: string;
  atMs: number;
  key: string;
  error?: string | null;
  now?: { tempC: number; humidity: number; code: number; text: { hi: string; en: string }; cloud: number; isDay: boolean; windKmh: number };
  today?: WeatherDay;
  tomorrow?: WeatherDay;
}

const WMO: Record<number, [string, string]> = {
  0: ['साफ़ आसमान', 'Clear sky'],
  1: ['ज़्यादातर साफ़', 'Mostly clear'],
  2: ['कुछ बादल', 'Partly cloudy'],
  3: ['बादल', 'Overcast'],
  45: ['कोहरा', 'Fog'],
  48: ['कोहरा', 'Fog'],
  51: ['हल्की फुहार', 'Light drizzle'],
  53: ['फुहार', 'Drizzle'],
  55: ['तेज़ फुहार', 'Heavy drizzle'],
  61: ['हल्की बारिश', 'Light rain'],
  63: ['बारिश', 'Rain'],
  65: ['तेज़ बारिश', 'Heavy rain'],
  80: ['बौछारें', 'Showers'],
  81: ['बौछारें', 'Showers'],
  82: ['तेज़ बौछारें', 'Heavy showers'],
  95: ['आंधी-तूफ़ान', 'Thunderstorm'],
  96: ['ओलों के साथ तूफ़ान', 'Thunderstorm, hail'],
  99: ['ओलों के साथ तूफ़ान', 'Thunderstorm, hail'],
};
export const weatherText = (code: number) => {
  const t = WMO[code] ?? ['मौसम', 'Weather'];
  return { hi: t[0], en: t[1] };
};

const EVERY_MS = 30 * 60 * 1000;
const CACHE = 'vpp-weather-v1';

/** Town name → {lat, lon, place}. null if not found. */
export async function geocode(name: string): Promise<{ lat: number; lon: number; place: string } | null> {
  const u = `https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&countryCode=IN&name=${encodeURIComponent(name)}`;
  const j = await (await fetch(u)).json();
  const g = j?.results?.[0];
  return g ? { lat: g.latitude, lon: g.longitude, place: [g.name, g.admin1].filter(Boolean).join(', ') } : null;
}

async function forecast(lat: number, lon: number) {
  const u =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,relative_humidity_2m,weather_code,cloud_cover,is_day,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max' +
    '&timezone=Asia%2FKolkata&forecast_days=2';
  const j = await (await fetch(u)).json();
  if (!j?.current) throw new Error('weather: no data');
  const day = (i: number): WeatherDay => ({
    code: j.daily.weather_code[i],
    text: weatherText(j.daily.weather_code[i]),
    maxC: j.daily.temperature_2m_max[i],
    minC: j.daily.temperature_2m_min[i],
    sunrise: j.daily.sunrise[i],
    sunset: j.daily.sunset[i],
    rainChance: j.daily.precipitation_probability_max[i],
  });
  return {
    now: {
      tempC: j.current.temperature_2m,
      humidity: j.current.relative_humidity_2m,
      code: j.current.weather_code,
      text: weatherText(j.current.weather_code),
      cloud: j.current.cloud_cover,
      isDay: j.current.is_day === 1,
      windKmh: j.current.wind_speed_10m,
    },
    today: day(0),
    tomorrow: day(1),
  };
}

const keyOf = (s: WeatherSettings) =>
  typeof s.pinLat === 'number' && typeof s.pinLon === 'number' ? `${s.pinLat},${s.pinLon}` : (s.place ?? '').trim();

let memo: Weather | null = null;
let inFlight: Promise<Weather | null> | null = null;

async function loadWeather(s: WeatherSettings): Promise<Weather | null> {
  const key = keyOf(s);
  if (!key) return null;
  if (!memo) {
    try {
      const raw = await AsyncStorage.getItem(CACHE);
      if (raw) memo = JSON.parse(raw);
    } catch {
      // no saved copy
    }
  }
  if (memo && memo.key === key && Date.now() - memo.atMs < EVERY_MS) return memo;
  let lat: number;
  let lon: number;
  if (typeof s.pinLat === 'number' && typeof s.pinLon === 'number') {
    lat = s.pinLat;
    lon = s.pinLon;
  } else {
    const g = await geocode(s.place ?? '');
    if (!g) return { place: s.place ?? '', key, atMs: Date.now(), error: `"${s.place}" नहीं मिला · Place not found` };
    ({ lat, lon } = g);
  }
  const w: Weather = { ...(await forecast(lat, lon)), place: s.place ?? '', key, atMs: Date.now(), error: null };
  memo = w;
  AsyncStorage.setItem(CACHE, JSON.stringify(w)).catch(() => {});
  return w;
}

/** The admin's weather place (settings/weather). */
export function useWeatherSettings(enabled = true): WeatherSettings | undefined {
  const { lastSync } = useStore();
  const [s, setS] = useState<WeatherSettings | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    backend
      .getDoc('settings', 'weather')
      .then((d) => alive && setS((d as WeatherSettings | null) ?? {}))
      .catch(() => alive && setS({}));
    return () => {
      alive = false;
    };
  }, [lastSync, enabled]);
  return s;
}

/** Factory weather for the Home header. null until a place is set or while loading. */
export function useWeather(enabled = true): Weather | null {
  const s = useWeatherSettings(enabled);
  const [w, setW] = useState<Weather | null>(memo);
  const key = s ? keyOf(s) : '';
  useEffect(() => {
    if (!enabled || !s || !key) return;
    let alive = true;
    const run = () => {
      inFlight ??= loadWeather(s).finally(() => {
        inFlight = null;
      });
      inFlight.then((x) => alive && setW(x)).catch(() => {});
    };
    run();
    const t = setInterval(run, EVERY_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  return key ? w : null;
}
