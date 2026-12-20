// Company short name and logo the admin can change (settings/brand). Cached on the device so the logo
// shows at once, also on the sign-in page; the full name lives in meta/app.firmName and on bills.
import { useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { BRAND } from '../config/brand';

export interface BrandSettings {
  short: string;
  /** JPEG/PNG data URL, or empty for the built-in logo */
  logo: string;
}
const KEY = 'vpp-brand';
const read = (): BrandSettings => {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (j && typeof j.short === 'string') return j;
  } catch {}
  return { short: BRAND.short, logo: '' };
};
let current = read();
const subs = new Set<(b: BrandSettings) => void>();
let fetched = false;
const publish = (b: BrandSettings) => {
  current = b;
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {}
  subs.forEach((f) => f(b));
};

export function useBrand(): BrandSettings {
  const [b, setB] = useState(current);
  useEffect(() => {
    subs.add(setB);
    if (!fetched) {
      fetched = true;
      backend
        .getDoc('settings', 'brand')
        .then((d) => d && publish({ short: (d.short as string) || BRAND.short, logo: (d.logo as string) || '' }))
        .catch(() => (fetched = false));
    }
    return () => {
      subs.delete(setB);
    };
  }, []);
  return b;
}

export async function saveBrand(b: BrandSettings) {
  const next = { short: b.short.trim().slice(0, 8) || BRAND.short, logo: b.logo };
  await backend.commit([{ kind: 'set', col: 'settings', id: 'brand', data: { ...next, updatedAt: SERVER_TIME } }]);
  publish(next);
}
