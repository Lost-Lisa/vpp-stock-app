// Small per-day and per-month total documents, updated in the same batch as every entry.
// Charts read these (≤ 31 day docs or ≤ 60 month docs) instead of every entry.
//   stockDays/{YYYY-MM-DD}, stockMonths/{YYYY-MM}:  produced, added, sold, rejected  → { [productId]: qty }
//   moneyDays/{YYYY-MM-DD}, moneyMonths/{YYYY-MM}:  sales, received, expense, fees    → ₹
import { Op } from '../lib/backend';
import { ProductId } from './types';

export type StockField = 'produced' | 'added' | 'sold' | 'rejected';
export type MoneyField = 'sales' | 'received' | 'expense' | 'fees';

const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar day of an ISO timestamp. */
export const dayKey = (iso: string | Date) => {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const monthKey = (iso: string | Date) => dayKey(iso).slice(0, 7);

function both(colDay: string, colMonth: string, at: string, path: string[], by: number): Op[] {
  const day = dayKey(at);
  const month = day.slice(0, 7);
  return [
    { kind: 'set', col: colDay, id: day, data: { day }, merge: true },
    { kind: 'inc', col: colDay, id: day, path, by },
    { kind: 'set', col: colMonth, id: month, data: { day: month }, merge: true },
    { kind: 'inc', col: colMonth, id: month, path, by },
  ];
}

export const stockAgg = (at: string, field: StockField, productId: ProductId, qty: number): Op[] =>
  both('stockDays', 'stockMonths', at, [field, productId], qty);

export const moneyAgg = (at: string, field: MoneyField, amount: number): Op[] =>
  amount ? both('moneyDays', 'moneyMonths', at, [field], amount) : [];

export interface StockBucket {
  day: string;
  produced?: Partial<Record<ProductId, number>>;
  added?: Partial<Record<ProductId, number>>;
  sold?: Partial<Record<ProductId, number>>;
  rejected?: Partial<Record<ProductId, number>>;
}
export interface MoneyBucket {
  day: string;
  sales?: number;
  received?: number;
  expense?: number;
  fees?: number;
}
export const sumMap = (m?: Partial<Record<string, number>>) => Object.values(m ?? {}).reduce<number>((s, v) => s + (v ?? 0), 0);
