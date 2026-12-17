// Is this phone / computer on the internet? The website listens to the browser's online/offline
// events (free, no extra data). The phone app makes one tiny check every 30 s while it is open.
// While offline nothing is saved and no device is switched: see guard() in lib/backend/index.ts.
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

let online = true;
const subs = new Set<(v: boolean) => void>();
const set = (v: boolean) => {
  if (v === online) return;
  online = v;
  subs.forEach((f) => f(v));
};

if (Platform.OS === 'web') {
  if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
    online = navigator.onLine !== false;
    window.addEventListener('online', () => set(true));
    window.addEventListener('offline', () => set(false));
  }
} else {
  const check = () =>
    fetch('https://clients3.google.com/generate_204', { method: 'HEAD', cache: 'no-store' })
      .then(() => set(true))
      .catch(() => set(false));
  check();
  setInterval(() => {
    if (AppState.currentState === 'active') check();
  }, 30_000);
}

export const isOnline = () => online;
export const OFFLINE_MSG = 'इंटरनेट नहीं है, कुछ भी सेव नहीं हुआ · No internet. Nothing was saved.';

export function useOnline(): boolean {
  const [v, setV] = useState(online);
  useEffect(() => {
    subs.add(setV);
    setV(online);
    return () => {
      subs.delete(setV);
    };
  }, []);
  return v;
}
