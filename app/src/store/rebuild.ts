// Recount every counter from the entries themselves (admin only). Used when the data start date
// changes, by "Recount totals", and by the schema 1 → 2 upgrade.
import { Backend, backend as envBackend, DocData, Op, Where } from '../lib/backend';
import { dayKey, monthKey } from './aggregates';
import { Customer, Delivery, Expense, Movement, Payment, Repayment, Sale } from './types';

const localMidnightISO = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toISOString();
};
const asList = <T,>(docs: unknown[]) => docs as T[];

type Nest = Record<string, Record<string, number>>;
const bump = (o: Nest, k: string, f: string, by: number) => {
  o[k] ??= {};
  o[k][f] = (o[k][f] ?? 0) + by;
};

/**
 * @param backend which data copy (default: the one this device uses; migrations pass the live one)
 * @param resetAt set by a reset so every phone drops its saved lists; otherwise kept as it was
 */
export async function rebuildAll(startDay: string, backend: Backend = envBackend, resetAt?: string): Promise<void> {
  const from = localMidnightISO(startDay);
  const keepReset = resetAt ?? ((await backend.getDoc('meta', 'stock'))?.resetAt as string | undefined);
  const w: Where[] = [{ field: 'at', op: '>=', value: from }];
  const [mv, sl, pm, ex, rp, cs] = await Promise.all([
    backend.query('movements', w),
    backend.query('sales', w),
    backend.query('payments', w),
    backend.query('expenses', w),
    backend.query('repayments', w),
    backend.query('customers', []),
  ]);
  const stock: Record<string, number> = {};
  const stockDays: Record<string, DocData> = {};
  const stockMonths: Record<string, DocData> = {};
  const addStock = (bucket: Record<string, DocData>, key: string, field: string, pid: string, qty: number) => {
    const b = (bucket[key] ??= { day: key }) as Record<string, unknown>;
    const m = (b[field] ??= {}) as Record<string, number>;
    m[pid] = (m[pid] ?? 0) + qty;
  };
  for (const m of asList<Movement>(mv)) {
    if (m.approval === 'rejected') continue; // production an approver turned down
    const out = m.type === 'sale' || m.type === 'rejection' || m.type === 'breakage';
    stock[m.productId] = (stock[m.productId] ?? 0) + (out ? -m.qty : m.qty);
    const field = m.type === 'production' ? 'produced' : m.type === 'sale' ? 'sold' : out ? 'rejected' : 'added';
    addStock(stockDays, dayKey(m.at), field, m.productId, m.qty);
    addStock(stockMonths, monthKey(m.at), field, m.productId, m.qty);
  }

  const moneyDays: Nest = {};
  const moneyMonths: Nest = {};
  const money = (at: string, f: string, by: number) => {
    bump(moneyDays, dayKey(at), f, by);
    bump(moneyMonths, monthKey(at), f, by);
  };
  const cust: Record<string, { name: string; nameLower: string; sold: number; paid: number; due: number }> = {};
  const c = (id: string, name: string) => (cust[id] ??= { name, nameLower: name.trim().toLowerCase(), sold: 0, paid: 0, due: 0 });
  for (const x of asList<Customer>(cs)) c(x.id, x.name);
  let sold = 0;
  let paid = 0;
  for (const s of asList<Sale>(sl)) {
    c(s.customerId, s.customer).sold += s.total;
    sold += s.total;
    money(s.at, 'sales', s.total);
    if (s.deliveryFee) money(s.at, 'fees', s.deliveryFee);
  }
  for (const p of asList<Payment>(pm)) {
    c(p.customerId, p.customer).paid += p.amount;
    paid += p.amount;
    money(p.at, 'received', p.amount);
  }
  for (const e of asList<Expense>(ex)) money(e.at, 'expense', e.amount);

  const partners: Record<string, { spent: number; returned: number }> = {};
  for (const e of asList<Expense>(ex)) if (e.paidBy !== 'other') (partners[e.paidBy] ??= { spent: 0, returned: 0 }).spent += e.amount;
  for (const r of asList<Repayment>(rp)) (partners[r.partnerId] ??= { spent: 0, returned: 0 }).returned += r.amount;

  const ops: Op[] = [
    { kind: 'set', col: 'meta', id: 'stock', data: { stock, since: startDay, ...(keepReset ? { resetAt: keepReset } : {}) } },
    { kind: 'set', col: 'meta', id: 'partnerTotals', data: { partners, since: startDay } },
    { kind: 'set', col: 'meta', id: 'money', data: { sold, paid, since: startDay } },
    ...Object.entries(cust).map(([id, x]) => ({ kind: 'set' as const, col: 'customers', id, data: { ...x, due: x.sold - x.paid }, merge: true })),
    ...Object.entries(stockDays).map(([id, data]) => ({ kind: 'set' as const, col: 'stockDays', id, data })),
    ...Object.entries(stockMonths).map(([id, data]) => ({ kind: 'set' as const, col: 'stockMonths', id, data })),
    ...Object.entries(moneyDays).map(([id, data]) => ({ kind: 'set' as const, col: 'moneyDays', id, data: { day: id, ...data } })),
    ...Object.entries(moneyMonths).map(([id, data]) => ({ kind: 'set' as const, col: 'moneyMonths', id, data: { day: id, ...data } })),
  ];
  for (let i = 0; i < ops.length; i += 400) await backend.commit(ops.slice(i, i + 400));
}

export type { Delivery };
