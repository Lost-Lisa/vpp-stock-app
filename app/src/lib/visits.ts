// Visit counter: one count per browser / phone per day, then the total is shown at the bottom.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { liveBackend } from './backend';

const KEY = 'ae-visit-day';
const today = () => new Date().toISOString().slice(0, 10);

let counted: Promise<void> | null = null;
export function countVisitOnce(): Promise<void> {
  counted ??= AsyncStorage.getItem(KEY)
    .then(async (d) => {
      if (d === today()) return;
      await liveBackend.call('countVisit');
      await AsyncStorage.setItem(KEY, today());
    })
    .catch(() => {});
  return counted;
}

export function useVisits(): { total: number; today: number } | null {
  const [v, setV] = useState<{ total: number; today: number } | null>(null);
  useEffect(() => {
    let alive = true;
    countVisitOnce()
      .then(() => liveBackend.getDoc('stats', 'visits'))
      .then((d) => {
        if (!alive || !d) return;
        const sameDay = d.day === today();
        setV({ total: Number(d.total ?? 0), today: sameDay ? Number(d.today ?? 0) : 0 });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return v;
}
