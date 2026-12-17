// Which copy of the business data this device works on.
// 'live' = the real data. 'test' = a separate practice copy (admin only) under test/env/… that
// can be reset any time. Logins, people and product photos are shared by both.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

export type DataEnv = 'live' | 'test';

const KEY = 'ae-env';
let current: DataEnv = 'live';
let loaded = false;
const listeners = new Set<(e: DataEnv) => void>();

export const getEnv = (): DataEnv => current;

export function setEnv(e: DataEnv): void {
  if (e === current) return;
  current = e;
  AsyncStorage.setItem(KEY, e).catch(() => {});
  listeners.forEach((l) => l(e));
}

const loading = AsyncStorage.getItem(KEY)
  .then((v) => {
    current = v === 'test' ? 'test' : 'live';
  })
  .catch(() => {})
  .finally(() => {
    loaded = true;
    listeners.forEach((l) => l(current));
  });

/** [env, ready]: ready is false until the saved choice has been read on this device. */
export function useEnv(): [DataEnv, boolean] {
  const [env, set] = useState<DataEnv>(current);
  const [ready, setReady] = useState(loaded);
  useEffect(() => {
    const on = (e: DataEnv) => {
      set(e);
      setReady(true);
    };
    listeners.add(on);
    loading.then(() => on(current));
    return () => {
      listeners.delete(on);
    };
  }, []);
  return [env, ready];
}
