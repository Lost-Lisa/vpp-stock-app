// This week / this month totals for the Home slider. Read from the per-day totals the app already
// keeps for charts (stockDays, moneyDays): at most ~31 small documents, re-read only on refresh or
// when a new entry is added on this device.
import { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import { useStore } from './store';

export interface PeriodTotals {
  produced: number;
  byProduct: Record<string, number>;
  sales: number;
  received: number;
  expense: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Monday of this week, and the 1st of this month (local time) */
export function periodStarts(now: Date) {
  const week = new Date(now);
  week.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  return { week: key(week), month: key(month) };
}

const empty = (): PeriodTotals => ({ produced: 0, byProduct: {}, sales: 0, received: 0, expense: 0 });

export function usePeriodTotals(money: boolean): { week: PeriodTotals; month: PeriodTotals } | null {
  const { data, live, lastSync } = useStore();
  const [out, setOut] = useState<{ week: PeriodTotals; month: PeriodTotals } | null>(null);
  // re-read after a refresh, or when entries on this device change
  const bump = `${live ? 'live' : lastSync?.getTime() ?? 0}|${data.movements.length}|${data.sales.length}|${data.payments.length}`;

  useEffect(() => {
    let alive = true;
    const { week, month } = periodStarts(new Date());
    const from = week < month ? week : month;
    Promise.all([
      backend.query('stockDays', [{ field: 'day', op: '>=', value: from }]),
      money ? backend.query('moneyDays', [{ field: 'day', op: '>=', value: from }]) : Promise.resolve([]),
    ])
      .then(([stock, cash]) => {
        if (!alive) return;
        const w = empty();
        const m = empty();
        for (const d of stock) {
          const day = String(d.day ?? d.id);
          const produced = (d.produced ?? {}) as Record<string, number>;
          for (const [pid, q] of Object.entries(produced)) {
            for (const t of [day >= month ? m : null, day >= week ? w : null]) {
              if (!t) continue;
              t.produced += q;
              t.byProduct[pid] = (t.byProduct[pid] ?? 0) + q;
            }
          }
        }
        for (const d of cash) {
          const day = String(d.day ?? d.id);
          for (const t of [day >= month ? m : null, day >= week ? w : null]) {
            if (!t) continue;
            t.sales += Number(d.sales ?? 0);
            t.received += Number(d.received ?? 0);
            t.expense += Number(d.expense ?? 0);
          }
        }
        setOut({ week: w, month: m });
      })
      .catch(() => alive && setOut(null));
    return () => {
      alive = false;
    };
  }, [money, bump]);

  return out;
}
