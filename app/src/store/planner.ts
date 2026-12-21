// Order planning: who gets today's stock, what must still be made, when each order can leave
// (ETD), how fast the factory must run to meet the dates, and whether raw material is enough.
// Pure functions (no database), so the Order Check and the targets board give the same answers.
//
// Rules used:
// - Every open commitment (booked sales not fully delivered + open orders) is served in order of
//   its required-by date (no date = after all dated ones), then by when it was placed.
// - Stock is shared per colour (product); production capacity is shared per group (one mould
//   makes all colours of Mug 1L), so a group's backlog is made one order after another.
// - Production happens on working days (the admin chooses the off days); work starts on the next
//   working day, so an order that needs production is never "ready today".
import { groupOf } from './catalog';
import { ProductId } from './types';

export interface Commitment {
  /** order id / sale id (unique) */
  key: string;
  kind: 'order' | 'sale' | 'draft';
  label: string;
  productId: ProductId;
  /** pieces still to hand over */
  qty: number;
  /** required by, YYYY-MM-DD */
  due?: string;
  /** placed at (ISO) */
  at: string;
  /** urgent orders go first, low last */
  priority?: 'urgent' | 'normal' | 'low';
  /** pieces already in bags locked (reserved) for this commitment: they serve it first, nobody else */
  reserved?: number;
}

export interface LinePlan extends Commitment {
  /** pieces from stock (reserved bags + free stock) */
  fromStock: number;
  /** of fromStock, how many are packed in bags locked for it */
  packed: number;
  toProduce: number;
  /** finished-by day of the pieces still to make (YYYY-MM-DD), today when nothing to make; undefined = no capacity known */
  etd?: string;
}

export interface GroupLoad {
  groupId: string;
  /** pieces per working day used for planning */
  capacity: number;
  /** all pieces still to make for open commitments */
  toProduce: number;
  /** pieces per working day needed so every dated commitment is on time (0 = no dates) */
  neededPerDay: number;
  /** working days to clear the whole backlog at `capacity` */
  daysToClear: number;
}

export interface Plan {
  lines: LinePlan[];
  groups: Record<string, GroupLoad>;
  /** free stock after every commitment is served, per product */
  free: Record<ProductId, number>;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const dayStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const isWorkDay = (d: Date, offDays: number[]) => !offDays.includes(d.getDay());

/** The n-th working day after `from` (n = 0 → `from` itself). */
export function addWorkDays(from: Date, n: number, offDays: number[]): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (offDays.length >= 7) return d;
  let left = n;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (isWorkDay(d, offDays)) left--;
  }
  return d;
}

/** Working days after `from` up to and including `to` (0 when `to` is not after `from`). */
export function workDaysUntil(from: Date, to: Date, offDays: number[]): number {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  let n = 0;
  while (d < end) {
    d.setDate(d.getDate() + 1);
    if (isWorkDay(d, offDays)) n++;
  }
  return n;
}

const RANK = { urgent: 0, normal: 1, low: 2 } as const;
const order = (a: Commitment, b: Commitment) => RANK[a.priority ?? 'normal'] - RANK[b.priority ?? 'normal'] || (a.due ?? '9999-99-99').localeCompare(b.due ?? '9999-99-99') || a.at.localeCompare(b.at) || a.key.localeCompare(b.key);

export function plan(input: {
  stock: Partial<Record<ProductId, number>>;
  commitments: Commitment[];
  capacity: Record<string, number>;
  offDays: number[];
  today: Date;
}): Plan {
  const { stock, capacity, offDays, today } = input;
  const free: Record<ProductId, number> = {};
  for (const [k, v] of Object.entries(stock)) free[k] = Math.max(0, v ?? 0);
  // reserved pieces belong to their commitment only
  for (const c of input.commitments) if (c.reserved) free[c.productId] = Math.max(0, (free[c.productId] ?? 0) - c.reserved);
  const queue = input.commitments.filter((c) => c.qty > 0).slice().sort(order);
  const made: Record<string, number> = {}; // cumulative pieces to make per group, in queue order
  const groups: Record<string, GroupLoad> = {};
  const lines: LinePlan[] = [];
  for (const c of queue) {
    const packed = Math.min(c.reserved ?? 0, c.qty);
    const have = free[c.productId] ?? 0;
    const fromFree = Math.min(have, c.qty - packed);
    free[c.productId] = have - fromFree;
    const fromStock = packed + fromFree;
    const toProduce = c.qty - fromStock;
    const gid = groupOf(c.productId).id;
    const cap = capacity[gid] ?? 0;
    const g = (groups[gid] ??= { groupId: gid, capacity: cap, toProduce: 0, neededPerDay: 0, daysToClear: 0 });
    let etd: string | undefined = dayStr(today);
    if (toProduce > 0) {
      made[gid] = (made[gid] ?? 0) + toProduce;
      g.toProduce += toProduce;
      etd = cap > 0 ? dayStr(addWorkDays(today, Math.ceil(made[gid] / cap), offDays)) : undefined;
      if (c.due) {
        const days = workDaysUntil(today, parseDay(c.due), offDays);
        // everything queued before it (same group) must also be made by then
        const need = days > 0 ? Math.ceil(made[gid] / days) : made[gid];
        g.neededPerDay = Math.max(g.neededPerDay, need);
      }
    }
    lines.push({ ...c, fromStock, packed, toProduce, etd });
  }
  for (const g of Object.values(groups)) g.daysToClear = g.capacity > 0 ? Math.ceil(g.toProduce / g.capacity) : 0;
  return { lines, groups, free };
}

/** ready = in stock but not packed for the customer; packed = every piece is in bags locked for it */
export type Health = 'packed' | 'ready' | 'ontime' | 'late' | 'unknown';

/** Ready now / on time / late / no output known, for one or more plan lines of the same order. */
export function health(lines: LinePlan[]): { status: Health; etd?: string; lateDays: number } {
  if (!lines.length) return { status: 'ready', lateDays: 0 };
  if (lines.every((l) => l.packed >= l.qty)) return { status: 'packed', etd: lines[0].etd, lateDays: 0 };
  if (lines.every((l) => l.toProduce === 0)) return { status: 'ready', etd: lines[0].etd, lateDays: 0 };
  if (lines.some((l) => l.toProduce > 0 && !l.etd)) return { status: 'unknown', lateDays: 0 };
  const etd = lines.map((l) => l.etd!).sort().at(-1)!;
  const due = lines.find((l) => l.due)?.due;
  if (!due || etd <= due) return { status: 'ontime', etd, lateDays: 0 };
  const late = Math.round((parseDay(etd).getTime() - parseDay(due).getTime()) / 86400000);
  return { status: 'late', etd, lateDays: late };
}

/** Pieces made per working day over recent days, per group (days with no production are skipped). */
export function historyCapacity(days: { produced?: Partial<Record<ProductId, number>> }[]): Record<string, { perDay: number; days: number }> {
  const perGroupDay: Record<string, number[]> = {};
  for (const d of days) {
    const sums: Record<string, number> = {};
    for (const [pid, q] of Object.entries(d.produced ?? {})) {
      if (!q) continue;
      const gid = groupOf(pid).id;
      sums[gid] = (sums[gid] ?? 0) + q;
    }
    for (const [gid, q] of Object.entries(sums)) if (q > 0) (perGroupDay[gid] ??= []).push(q);
  }
  const out: Record<string, { perDay: number; days: number }> = {};
  for (const [gid, list] of Object.entries(perGroupDay)) out[gid] = { perDay: Math.round(list.reduce((a, b) => a + b, 0) / list.length), days: list.length };
  return out;
}
