// Shared planning helpers: what is committed (open orders + booked sales), today's production target
// per group, and the Home summary (open orders, targets, pieces not yet in bags).
import { useMemo } from 'react';
import { useAuth } from './auth';
import { baggedBy, lockedBy, useBags } from './bags';
import { visibleGroups } from './catalog';
import { Capacity, Order, useCapacity, useOpenOrders, useOpenSales, useWorkWeek } from './orders';
import { Commitment, dayStr, GroupLoad, health, Health, LinePlan, plan, Plan } from './planner';
import { stockOf, todayFlow } from './selectors';
import { deliveredOf, useNow, useStore } from './store';
import { ProductId, Sale } from './types';

/** Open orders + booked-but-undelivered sales as commitments, optionally leaving one order out. */
export function commitmentsOf(orders: Order[], sales: Sale[], skipOrder?: string, locked: Record<string, Record<string, number>> = {}): Commitment[] {
  const out: Commitment[] = [];
  // pieces in bags reserved for each order / sale, handed out line by line
  const left = JSON.parse(JSON.stringify(locked)) as Record<string, Record<string, number>>;
  const take = (owner: string, pid: string, qty: number) => {
    const have = left[owner]?.[pid] ?? 0;
    const n = Math.min(have, qty);
    if (n) left[owner][pid] = have - n;
    return n;
  };
  for (const s of sales) {
    const qty = s.qty - deliveredOf(s);
    out.push({ key: `s:${s.id}`, kind: 'sale', label: s.customer, productId: s.productId, qty, due: dayStr(new Date(s.at)), at: s.at, reserved: take(`sale:${s.id}`, s.productId, qty) });
  }
  for (const o of orders) {
    if (o.id === skipOrder) continue;
    o.lines.forEach((l, n) => {
      if (o.bookedLines?.includes(n)) return; // already a sale (counted above)
      out.push({ key: `o:${o.id}:${n}`, kind: 'order', label: o.customer, productId: l.productId, qty: l.qty, due: o.dueDate, at: o.at, priority: o.priority, reserved: take(`order:${o.id}`, l.productId, l.qty) });
    });
  }
  return out;
}

export const capMap = (c: Record<string, Capacity> | undefined) => Object.fromEntries(Object.entries(c ?? {}).map(([k, v]) => [k, v.perDay]));

/** Pieces to make today: the per-day need for the dates, at least the normal output, never more than what is left. */
export function todayTarget(load: GroupLoad | undefined, cap: Capacity | undefined) {
  const toMake = load?.toProduce ?? 0;
  return toMake ? Math.min(toMake, Math.max(load?.neededPerDay ?? 0, cap?.perDay ?? 0) || toMake) : 0;
}

export interface GroupTarget {
  groupId: string;
  nameHi: string;
  nameEn: string;
  target: number;
  made: number;
  toMake: number;
  /** the dates need more than the normal output */
  over: boolean;
}

export interface HomeTargets {
  /** can this person see orders at all */
  seesOrders: boolean;
  openOrders: number;
  toMake: number;
  late: number;
  next?: { customer: string; due?: string; status: Health; etd?: string };
  /** planner's first 3 orders: urgent first, then by due date */
  top: { id: string; customer: string; due?: string; status: Health; etd?: string; urgent: boolean }[];
  groups: GroupTarget[];
  /** pieces in stock that are not in any bag, biggest first */
  loose: { productId: ProductId; qty: number }[];
  looseTotal: number;
  bagsInUse: number;
}

const rank = (o: { priority?: string }) => (o.priority === 'urgent' ? 0 : o.priority === 'low' ? 2 : 1);

export function useHomeTargets(): HomeTargets | undefined {
  const { can } = useAuth();
  const { data } = useStore();
  const now = useNow();
  const seesOrders = can('sales') || can('seeMoney') || can('payments');
  const orders = useOpenOrders(seesOrders);
  const sales = useOpenSales(seesOrders);
  const capacity = useCapacity();
  const { offDays } = useWorkWeek();
  const { bags } = useBags();
  return useMemo(() => {
    if (!orders || !sales || !bags) return undefined;
    const p: Plan = plan({ stock: data.totals.stock, commitments: commitmentsOf(orders, sales, undefined, lockedBy(bags)), capacity: capMap(capacity), offDays, today: now });
    const groups: GroupTarget[] = [];
    for (const { group, products } of visibleGroups()) {
      const load = p.groups[group.id];
      const cap = capacity?.[group.id];
      const target = todayTarget(load, cap);
      if (!target) continue;
      groups.push({
        groupId: group.id,
        nameHi: group.nameHi,
        nameEn: group.nameEn,
        target,
        made: products.reduce((s, x) => s + todayFlow(data, x.id, now).produced, 0),
        toMake: load?.toProduce ?? 0,
        over: !!cap && cap.perDay > 0 && (load?.neededPerDay ?? 0) > cap.perDay,
      });
    }
    // orders by due date: the next one and how many will be late
    const byOrder = orders
      .slice()
      .sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.at.localeCompare(b.at))
      .map((o) => ({ o, h: health(p.lines.filter((l: LinePlan) => l.key.startsWith(`o:${o.id}:`))) }));
    const first = byOrder[0];
    const bagged = baggedBy(bags);
    const loose = visibleGroups()
      .flatMap((g) => g.products)
      .map((x) => ({ productId: x.id, qty: Math.max(0, stockOf(data, x.id) - (bagged[x.id] ?? 0)) }))
      .filter((x) => x.qty > 0)
      .sort((a, b) => b.qty - a.qty);
    return {
      seesOrders,
      openOrders: orders.length,
      toMake: p.lines.reduce((s, l) => s + l.toProduce, 0),
      late: byOrder.filter((x) => x.h.status === 'late').length,
      top: byOrder.slice(0, 3).map(({ o, h }) => ({ id: o.id, customer: o.customer, due: o.dueDate, status: h.status, etd: h.etd, urgent: o.priority === 'urgent' })),
      next: first ? { customer: first.o.customer, due: first.o.dueDate, status: first.h.status, etd: first.h.etd } : undefined,
      groups,
      loose,
      looseTotal: loose.reduce((s, x) => s + x.qty, 0),
      bagsInUse: bags.filter((b) => b.status === 'filled').length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, sales, bags, capacity, offDays, data.totals.stock, data, seesOrders]);
}

