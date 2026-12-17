// One mood for the whole app (Home card, sidebar, garland, falling decorations), from the date,
// the festival table and the factory weather. Recomputed every minute.
import React, { createContext, useContext, useMemo } from 'react';
import { Mood, moodFor } from '../lib/mood';
import { useWeather } from './weather';
import { useAuth } from './auth';
import { useNow } from './store';

const Ctx = createContext<Mood>(moodFor(new Date()));

export function MoodProvider({ children }: { children: React.ReactNode }) {
  const now = useNow();
  const { phase } = useAuth();
  const weather = useWeather(phase === 'in');
  const code = weather?.now?.code;
  const isDay = weather?.now?.isDay;
  const minute = Math.floor(now.getTime() / 60000);
  const mood = useMemo(() => moodFor(new Date(minute * 60000), code !== undefined ? { code, isDay } : null), [minute, code, isDay]);
  return <Ctx.Provider value={mood}>{children}</Ctx.Provider>;
}

export const useMood = () => useContext(Ctx);
