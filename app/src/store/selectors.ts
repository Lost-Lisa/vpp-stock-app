// Derivations. Stock and dues come from counter documents; lists use the recent window.
import { groupIN, isSameDay, isSameMonth } from '../lib/format';
import { categoryLabel, PRODUCTS, productById } from './catalog';
import { AppData, Expense, Half, Member, Movement, Partner, Payment, ProductId, Sale, Via } from './types';

export const isOut = (m: Movement) => m.type === 'sale' || m.type === 'rejection' || m.type === 'breakage';
export const signOf = (m: Movement): 1 | -1 => (isOut(m) ? -1 : 1);

export const stockOf = (data: AppData, productId: ProductId): number => data.totals.stock[productId] ?? 0;

export interface TodayFlow {
  produced: number;
  added: number;
  sold: number;
  rejected: number;
  byHalf: Record<Half, number>;
}

export function todayFlow(data: AppData, productId: ProductId, now: Date): TodayFlow {
  const flow: TodayFlow = { produced: 0, added: 0, sold: 0, rejected: 0, byHalf: { 1: 0, 2: 0 } };
  for (const m of data.movements) {
    if (m.productId !== productId || !isSameDay(new Date(m.at), now) || m.approval === 'rejected') continue;
    if (m.type === 'production') {
      flow.produced += m.qty;
      flow.byHalf[m.half === 2 ? 2 : 1] += m.qty;
    } else if (m.type === 'stock-add' || m.type === 'opening') flow.added += m.qty;
    else if (m.type === 'sale') flow.sold += m.qty;
    else flow.rejected += m.qty;
  }
  return flow;
}

/** Products that had any production today, biggest first. */
export function producedToday(data: AppData, now: Date) {
  return PRODUCTS.map((p) => ({ product: p, flow: todayFlow(data, p.id, now) }))
    .filter((x) => x.flow.produced > 0)
    .sort((a, b) => b.flow.produced - a.flow.produced);
}

export function movementsFor(data: AppData, productId: ProductId, limit = 6): Movement[] {
  return data.movements
    .filter((m) => m.productId === productId && m.type !== 'opening')
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

export const isLow = (data: AppData, productId: ProductId): boolean =>
  stockOf(data, productId) < productById(productId).lowStockAt;

export const computeTotal = (productId: ProductId, qty: number, rate: number): number =>
  productById(productId).rateUnit === 'per1000' ? Math.round((qty / 1000) * rate) : Math.round(qty * rate);

export const saleTotal = (sale: Sale): number => sale.total ?? computeTotal(sale.productId, sale.qty, sale.rate);
export const saleReceived = (_data: AppData, sale: Sale): number => sale.received ?? 0;
export const saleBalance = (data: AppData, sale: Sale): number => Math.max(0, saleTotal(sale) - saleReceived(data, sale));

export interface SalesToday {
  orders: Sale[];
  total: number;
  received: number;
  balance: number;
}

export function salesToday(data: AppData, now: Date): SalesToday {
  const orders = data.sales.filter((s) => isSameDay(new Date(s.at), now)).sort((a, b) => b.at.localeCompare(a.at));
  return {
    orders,
    total: orders.reduce((s, o) => s + saleTotal(o), 0),
    received: data.payments.filter((p) => isSameDay(new Date(p.at), now)).reduce((s, p) => s + p.amount, 0),
    balance: orders.reduce((s, o) => s + saleBalance(data, o), 0),
  };
}

export interface CustomerSummary {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  sales: number;
  paid: number;
  due: number;
}

export function customers(data: AppData): CustomerSummary[] {
  return data.customers
    .map((c) => ({ id: c.id, name: c.name, phone: c.phone, address: c.address, sales: c.sold ?? 0, paid: c.paid ?? 0, due: c.due ?? (c.sold ?? 0) - (c.paid ?? 0) }))
    .filter((c) => c.sales > 0 || c.paid > 0)
    .sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
}

/** All outstanding dues come from the money counters; `accounts` counts the loaded top debtors (max 10). */
export const totalDues = (data: AppData): { amount: number; accounts: number } => ({
  amount: Math.max(0, (data.money.sold ?? 0) - (data.money.paid ?? 0)),
  accounts: customers(data).filter((c) => c.due > 0).length,
});

export type LedgerEntry =
  | { kind: 'sale'; id: string; at: string; sale: Sale; amount: number }
  | { kind: 'payment'; id: string; at: string; payment: Payment; amount: number };

export function ledgerEntries(sales: Sale[], payments: Payment[]): LedgerEntry[] {
  return [
    ...sales.map((sale): LedgerEntry => ({ kind: 'sale', id: sale.id, at: sale.at, sale, amount: saleTotal(sale) })),
    ...payments.map((payment): LedgerEntry => ({ kind: 'payment', id: payment.id, at: payment.at, payment, amount: payment.amount })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

export interface PartnerSummary {
  partner: Partner;
  spent: number;
  returned: number;
  owed: number;
  percent: number;
  gates: number;
}

export function partnerSummaries(data: AppData): PartnerSummary[] {
  return data.partners
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((partner) => {
      const t = data.totals.partners[partner.id] ?? {};
      const spent = t.spent ?? 0;
      const returned = t.returned ?? 0;
      const percent = spent > 0 ? Math.min(100, Math.round((returned / spent) * 100)) : 0;
      return { partner, spent, returned, owed: Math.max(0, spent - returned), percent, gates: Math.min(5, Math.round(percent / 20)) };
    });
}

export function monthExpenses(data: AppData, now: Date): Expense[] {
  return data.expenses.filter((e) => isSameMonth(new Date(e.at), now)).sort((a, b) => b.at.localeCompare(a.at));
}

/** People who may be picked as "produced by". */
export const producers = (data: AppData): Member[] =>
  data.members.filter((m) => m.status === 'active' && (m.role === 'admin' || m.perms?.production));

export interface Activity {
  id: string;
  at: string;
  via: Via;
  titleHi: string;
  titleEn: string;
  detail: string;
}

export function recentActivity(data: AppData, limit: number, money: boolean): Activity[] {
  const partnerName = (id: string) => data.partners.find((p) => p.id === id)?.nameHi.split(' ')[0] ?? '';
  const items: Activity[] = [];
  for (const m of data.movements) {
    const product = productById(m.productId);
    if (m.type === 'production') {
      items.push({
        id: m.id, at: m.at, via: m.via,
        titleHi: 'उत्पादन दर्ज', titleEn: 'Production logged',
        detail: `${groupIN(m.qty)} ${product.nameHi} जुड़े · ${m.forName && m.forName !== m.byName ? `${m.forName} (${m.byName})` : m.byName}`,
      });
    } else if (m.type === 'stock-add' || m.type === 'rejection') {
      items.push({
        id: m.id, at: m.at, via: m.via,
        titleHi: m.type === 'stock-add' ? 'स्टॉक जोड़ा' : 'रिजेक्ट', titleEn: m.type === 'stock-add' ? 'Stock added' : 'Rejected',
        detail: `${groupIN(m.qty)} ${product.nameHi} · ${m.byName}`,
      });
    }
  }
  if (money) {
    for (const e of data.expenses)
      items.push({
        id: e.id, at: e.at, via: e.via,
        titleHi: 'खर्च दर्ज', titleEn: 'Expense recorded',
        detail: `${categoryLabel(e.category).hi} ₹${groupIN(e.amount)} · ${partnerName(e.paidBy)} को देय अपडेट`,
      });
    for (const s of data.sales)
      items.push({
        id: s.id, at: s.at, via: s.via,
        titleHi: 'बिक्री', titleEn: `Sale to ${s.customer}`,
        detail: `${groupIN(s.qty)} ${productById(s.productId).nameHi} · ₹${groupIN(s.received ?? 0)} मिला`,
      });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
