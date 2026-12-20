// Order book: orders a customer has asked for, before they become sales. An open order changes
// no money and no stock; it reserves stock and sets production targets. "Confirm as sale" books
// each line as a normal pending sale (customer dues), after which deliveries work as before.
//
// Firestore:
//   orders/{id}            customer, customerId, phone?, dueDate?, lines[{productId, qty, rate}],
//                          deliveryFee, note?, status open|confirmed|cancelled, bookedLines[]
//   settings/production    offDays: weekday numbers with no production (0 = Sunday)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { Op } from '../lib/backend/types';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { PRODUCT_GROUPS, productById } from './catalog';
import { Material, stockKey, useBump, bumpMaterials } from './materials';
import { historyCapacity } from './planner';
import { Recipe, recipesFor, runningCost, scale } from './recipes';
import { computeTotal } from './selectors';
import { customerId, deliveredOf, useStore } from './store';
import { ProductId, Sale } from './types';

export interface OrderLine {
  productId: ProductId;
  qty: number;
  /** ₹ per piece, or per 1,000 for per1000 products (as in sales) */
  rate: number;
}

export type OrderStatus = 'open' | 'confirmed' | 'cancelled';

export interface Order {
  id: string;
  no: string;
  customer: string;
  customerId: string;
  phone?: string;
  dueDate?: string;
  lines: OrderLine[];
  deliveryFee: number;
  note?: string;
  status: OrderStatus;
  /** line indexes already booked as sales (Confirm as sale) */
  bookedLines?: number[];
  /** someone without the approve permission asked to cancel; the order stays open until an approver decides */
  cancelRequest?: { by: string; at: string; reason?: string } | null;
  /** missing = approved (orders made before approvals existed) */
  approval?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  at: string;
  byName: string;
}

/** Short readable number: O-1219-4F7 (day + 3 characters). */
export const orderNo = (d = new Date()) => `O-${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${newId().slice(-3).toUpperCase()}`;

export const orderTotal = (o: Pick<Order, 'lines' | 'deliveryFee'>) => o.lines.reduce((s, l) => s + computeTotal(l.productId, l.qty, l.rate), 0) + (o.deliveryFee ?? 0);
export const orderPieces = (o: Pick<Order, 'lines'>) => o.lines.reduce((s, l) => s + l.qty, 0);

const EMPTY: never[] = [];

const useKey = () => {
  const { lastSync, live } = useStore();
  const bump = useBump();
  return `${live ? 0 : lastSync?.getTime() ?? 0}-${bump}`;
};

/** Open orders (oldest first). */
export function useOpenOrders(enabled: boolean) {
  const key = useKey();
  const [list, setList] = useState<Order[] | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    backend
      .query('orders', [{ field: 'status', op: '==', value: 'open' }], { limit: 300 })
      .then((d) => alive && setList((d as unknown as Order[]).sort((a, b) => a.at.localeCompare(b.at))))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [key, enabled]);
  return enabled ? list : EMPTY;
}

/** Booked sales not yet fully delivered (any age), so their pieces stay reserved. */
export function useOpenSales(enabled: boolean) {
  const key = useKey();
  const [list, setList] = useState<Sale[] | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    Promise.all(['pending', 'partial'].map((st) => backend.query('sales', [{ field: 'status', op: '==', value: st }], { limit: 300 })))
      .then(([a, b]) => alive && setList([...(a as unknown as Sale[]), ...(b as unknown as Sale[])].filter((s) => s.qty - deliveredOf(s) > 0)))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [key, enabled]);
  return enabled ? list : EMPTY;
}

/** Weekdays without production (0 = Sunday … 6 = Saturday). Default: Sunday off. */
export function useWorkWeek() {
  const key = useKey();
  const [offDays, setOffDays] = useState<number[]>([0]);
  useEffect(() => {
    let alive = true;
    backend
      .getDoc('settings', 'production')
      .then((d) => alive && Array.isArray(d?.offDays) && setOffDays(d!.offDays as number[]))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  const save = useCallback(async (days: number[]) => {
    const clean = [...new Set(days)].filter((n) => n >= 0 && n <= 6).sort();
    await backend.commit([{ kind: 'set', col: 'settings', id: 'production', data: { offDays: clean, updatedAt: SERVER_TIME } }]);
    setOffDays(clean);
    bumpMaterials();
  }, []);
  return { offDays, save };
}

export interface Capacity {
  perDay: number;
  source: 'planned' | 'history' | 'none';
  /** production days the history average is based on */
  days: number;
}

/** Output per working day for each group: the admin's planned figure, else the last 30 days' average. */
export function useCapacity(): Record<string, Capacity> | undefined {
  const { series, data } = useStore();
  const key = useKey();
  const [hist, setHist] = useState<Record<string, { perDay: number; days: number }> | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    series('stock', 'last30')
      .then((d) => alive && setHist(historyCapacity(d as { produced?: Record<string, number> }[])))
      .catch(() => alive && setHist({}));
    return () => {
      alive = false;
    };
  }, [series, key]);
  return useMemo(() => {
    if (!hist) return undefined;
    void data.groups;
    const out: Record<string, Capacity> = {};
    for (const g of PRODUCT_GROUPS) {
      const h = hist[g.id];
      if (g.dailyCapacity && g.dailyCapacity > 0) out[g.id] = { perDay: g.dailyCapacity, source: 'planned', days: h?.days ?? 0 };
      else if (h && h.days >= 3) out[g.id] = { perDay: h.perDay, source: 'history', days: h.days };
      else out[g.id] = { perDay: 0, source: 'none', days: h?.days ?? 0 };
    }
    return out;
  }, [hist, data.groups]);
}

// ---- cost and raw material ----

/** Cost of one piece from the product's main raw-material recipe (materials at purchase rates + labour + other). */
export function pieceCost(productId: ProductId, recipes: Recipe[], rates: Record<string, number>): { cost: number; partial: boolean } | undefined {
  const r = recipesFor(recipes, productId)[0];
  if (!r || !(r.batchQty > 0)) return undefined;
  const c = runningCost(r.items, rates, { labourCost: r.labourCost, otherCost: r.otherCost });
  return { cost: c.total / r.batchQty, partial: c.missing > 0 };
}

/** Raw material (stock key → base-unit qty) to make these pieces with each product's main recipe. */
export function materialNeed(lines: { productId: ProductId; qty: number }[], recipes: Recipe[]): { need: Record<string, number>; noRecipe: ProductId[] } {
  const need: Record<string, number> = {};
  const noRecipe: ProductId[] = [];
  for (const l of lines) {
    if (!(l.qty > 0)) continue;
    const r = recipesFor(recipes, l.productId)[0];
    if (!r) {
      if (!noRecipe.includes(l.productId)) noRecipe.push(l.productId);
      continue;
    }
    for (const u of scale(r, l.qty).lines) need[stockKey(u.materialId, u.size)] = (need[stockKey(u.materialId, u.size)] ?? 0) + u.qty;
  }
  return { need, noRecipe };
}

/** Label for a material stock key (materialId or materialId__size). */
export function materialLabel(key: string, materials: Material[], bi: (h: string, e: string) => string) {
  const [id, size] = key.split('__');
  const m = materials.find((x) => x.id === id);
  return `${m ? bi(m.nameHi, m.nameEn) : id}${size ? ` ${size}` : ''}`;
}

// ---- writes ----

export interface OrderInput {
  customer: string;
  phone?: string;
  dueDate?: string;
  lines: OrderLine[];
  deliveryFee: number;
  note?: string;
}

const cleanLines = (lines: OrderLine[]) => lines.filter((l) => l.qty > 0).map((l) => ({ productId: l.productId, qty: Math.round(l.qty), rate: Math.max(0, l.rate) }));

export function useOrderActions() {
  const { info, member, can } = useAuth();
  const approver = can('approve') || can('apOrders');
  const { addSale } = useStore();
  const stamp = useCallback(
    () => ({ at: new Date().toISOString(), byUid: info?.uid ?? '', byName: member?.name ?? '', via: { channel: 'app', label: member?.name ?? 'App' }, createdAt: SERVER_TIME }),
    [info, member],
  );

  const place = useCallback(
    async (i: OrderInput, id?: string) => {
      const name = i.customer.trim();
      const data: Record<string, unknown> = {
        customer: name,
        customerId: customerId(name),
        lines: cleanLines(i.lines),
        deliveryFee: Math.max(0, Math.round(i.deliveryFee)),
        updatedAt: SERVER_TIME,
        // a new or changed order waits for an order approver (unless they made it); no bill or delivery till then
        approval: approver ? 'approved' : 'pending',
        ...(i.phone?.trim() ? { phone: i.phone.trim() } : {}),
        ...(i.dueDate ? { dueDate: i.dueDate } : {}),
        ...(i.note?.trim() ? { note: i.note.trim().slice(0, 200) } : {}),
      };
      if (id) await backend.commit([{ kind: 'update', col: 'orders', id, data }]);
      else await backend.commit([{ kind: 'set', col: 'orders', id: `o-${newId()}`, data: { ...stamp(), ...data, no: orderNo(), status: 'open', bookedLines: [] } }]);
      bumpMaterials();
    },
    [stamp, approver],
  );

  /** order approver: approve a waiting order, or turn it down (it is cancelled; the caller releases its bags) */
  const decideOrder = useCallback(
    async (o: Order, ok: boolean) => {
      const at = new Date().toISOString();
      await backend.commit([{ kind: 'update', col: 'orders', id: o.id, data: ok ? { approval: 'approved', approvedBy: member?.name ?? '', approvedAt: at, updatedAt: SERVER_TIME } : { approval: 'rejected', approvedBy: member?.name ?? '', approvedAt: at, status: 'cancelled', statusAt: at, statusBy: member?.name ?? '', updatedAt: SERVER_TIME } }]);
      bumpMaterials();
    },
    [member],
  );

  /** approver only: the order is cancelled (its reserved bags are released by the caller) */
  const cancel = useCallback(
    async (o: Order) => {
      await backend.commit([{ kind: 'update', col: 'orders', id: o.id, data: { status: 'cancelled', statusAt: new Date().toISOString(), statusBy: member?.name ?? '', updatedAt: SERVER_TIME } }]);
      bumpMaterials();
    },
    [member],
  );
  /** anyone else: ask an approver to cancel */
  const requestCancel = useCallback(
    async (o: Order, reason?: string) => {
      await backend.commit([{ kind: 'update', col: 'orders', id: o.id, data: { cancelRequest: { by: member?.name ?? '', at: new Date().toISOString(), reason: reason?.trim().slice(0, 200) || null }, updatedAt: SERVER_TIME } }]);
      bumpMaterials();
    },
    [member],
  );
  /** approver says no: the order carries on */
  const keepOrder = useCallback(async (o: Order) => {
    await backend.commit([{ kind: 'update', col: 'orders', id: o.id, data: { cancelRequest: null, updatedAt: SERVER_TIME } }]);
    bumpMaterials();
  }, []);

  /** Books every line as a pending sale (one sale per line), each together with the order's progress. */
  const confirm = useCallback(
    async (o: Order) => {
      const done = new Set(o.bookedLines ?? []);
      const todo = o.lines.map((l, n) => ({ l, n })).filter(({ n }) => !done.has(n));
      for (const [k, { l, n }] of todo.entries()) {
        done.add(n);
        const last = k === todo.length - 1;
        await addSale({
          customer: o.customer,
          phone: o.phone,
          productId: l.productId,
          qty: l.qty,
          rate: l.rate,
          deliveryFee: n === 0 ? o.deliveryFee : 0,
          received: 0,
          deliverNow: 0,
          vehicle: 'tempo',
          trips: 0,
          extra: [
            {
              kind: 'update',
              col: 'orders',
              id: o.id,
              data: { bookedLines: [...done].sort(), ...(last ? { status: 'confirmed', statusAt: new Date().toISOString(), statusBy: member?.name ?? '' } : {}), updatedAt: SERVER_TIME },
            },
          ],
        });
      }
      bumpMaterials();
    },
    [addSale, member],
  );

  return { place, cancel, requestCancel, keepOrder, decideOrder, confirm };
}

/** Human name of a product for lists (Hindi · English). */
export const productLabel = (id: ProductId, bi: (h: string, e: string) => string) => {
  const p = productById(id);
  return bi(p.nameHi, p.nameEn);
};

export type { Op };
