// Pages each user opens: "Recently used" (last 4) and "Most used" (top 4) at the top of More.
// Kept on this phone, per user.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

type Usage = { recent: string[]; count: Record<string, number> };
const key = (uid: string) => `page-usage-v1:${uid}`;
const listeners = new Set<() => void>();
const cache = new Map<string, Usage>();

async function load(uid: string): Promise<Usage> {
  const hit = cache.get(uid);
  if (hit) return hit;
  const raw = await AsyncStorage.getItem(key(uid)).catch(() => null);
  let u: Usage = { recent: [], count: {} };
  try {
    if (raw) u = JSON.parse(raw) as Usage;
  } catch {
    /* start fresh */
  }
  cache.set(uid, u);
  return u;
}

/** Records one visit to a page (path like "/orders"). Home, More and Notifications are not counted. */
export async function notePage(uid: string, path: string) {
  if (!uid || !path || ['/', '/more', '/approvals', '/index'].includes(path)) return;
  const u = await load(uid);
  const next: Usage = { recent: [path, ...u.recent.filter((p) => p !== path)].slice(0, 8), count: { ...u.count, [path]: (u.count[path] ?? 0) + 1 } };
  cache.set(uid, next);
  AsyncStorage.setItem(key(uid), JSON.stringify(next)).catch(() => {});
  listeners.forEach((l) => l());
}

export function usePageUsage(uid: string | undefined) {
  const [u, setU] = useState<Usage>({ recent: [], count: {} });
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    const read = () => void load(uid).then((x) => alive && setU(x));
    read();
    listeners.add(read);
    return () => {
      alive = false;
      listeners.delete(read);
    };
  }, [uid]);
  const most = Object.entries(u.count)
    .sort((a, b) => b[1] - a[1])
    .map(([p]) => p);
  return { recent: u.recent, most };
}
