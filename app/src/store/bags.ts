// Bags (containers): finished pieces are kept in numbered bags with a printed tag (001, 002…).
// Bags are a layer over the product stock, which stays the single truth:
//   loose pieces = product stock − pieces in bags.
// Packing, moving between bags and unpacking change no stock. Taking pieces out for a sale records a
// normal delivery (stock goes down) together with the bag change; a reject records a rejection.
// A bag sent whole with the goods is "gone": its number is retired and never reused.
//
// Locks (reserved bags): bags packed for an open order or a booked sale carry `lockedFor`. Nobody else
// can take them; the planner counts them for that customer only. Cancelling the order releases them.
// A container is a bigger bag/box with its own number that holds locked bags (`inside` = its number).
//
// Firestore:
//   bags/{no padded to 3}  no, kind bag|container, productId|null, qty, status filled|empty|gone,
//                          born (immutable), lockedFor?{kind,id,customer}, inside?, customer?, saleId?,
//                          log[≤40 {at, by, kind, qty, note?}], updatedAt
//   bagMoves/{id}          permanent tag history: no, kind, qty, productId, customer?, ref?, note?, stamp
// The doc id is the bag number, so two phones can never create the same number: a second create
// would be an update with a different `born`, which the rules refuse; the app then takes the next.
import { useCallback, useEffect, useRef, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { AppError, Op } from '../lib/backend/types';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { batchOf } from './catalog';
import { bumpMaterials, useBump } from './materials';
import { useStore } from './store';
import { ProductId, RejectReason, Vehicle } from './types';
import { flagOp } from './flags';

export type BagStatus = 'filled' | 'empty' | 'gone';
export type BagLogKind =
  | 'deleted'
  | 'pack'
  | 'topup'
  | 'unpack'
  | 'move-in'
  | 'move-out'
  | 'sale'
  | 'reject'
  | 'empty'
  | 'gone'
  | 'lock'
  | 'unlock'
  | 'into'
  | 'container'
  | 'place';

export interface BagLog {
  at: string;
  by: string;
  kind: BagLogKind;
  qty: number;
  note?: string;
}

/** Who a bag is reserved for. */
export interface Lock {
  kind: 'order' | 'sale';
  id: string;
  customer: string;
}

export interface Bag {
  id: string;
  no: number;
  kind?: 'bag' | 'container';
  productId: ProductId | null;
  qty: number;
  status: BagStatus;
  born: string;
  lockedFor?: Lock | null;
  /** number of the container this bag sits in */
  inside?: number | null;
  /** storage area id (settings/storage), 'bin' = dustbin / recycle */
  area?: string | null;
  areaAt?: string;
  customer?: string;
  saleId?: string;
  log?: BagLog[];
}

/** One line of the permanent tag history. */
export interface BagMove {
  id: string;
  no: number;
  kind: BagLogKind;
  qty: number;
  productId?: ProductId | null;
  customer?: string;
  /** sale / order / invoice it belongs to */
  ref?: string;
  note?: string;
  at: string;
  byName: string;
}

export const bagId = (no: number) => String(no).padStart(3, '0');
/** Printed / shown bag number with the quality type's initial, e.g. Premium bag 12 → P012. Barcodes keep the plain number. */
export const bagTagNo = (b: { no: number; productId?: ProductId | null }) => {
  const q = b.productId ? (batchOf(b.productId).name || '').trim().charAt(0).toUpperCase() : '';
  return `${/[A-Z]/.test(q) ? q : ''}${bagId(b.no)}`;
};
export const bagLabel = (no: number) => `BAG ${bagId(no)}`;
/** What a scanner or a person types: "007", "BAG 007", "VPP-BAG-007", "7" → 7. */
export const parseBagNo = (s: string) => {
  const m = s.trim().match(/(\d{1,6})\s*$/);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n > 0 ? n : undefined;
};
/** Text printed in the barcode. */
export const bagCode = (no: number) => `VPP-BAG-${bagId(no)}`;
export const isContainer = (b: Bag) => b.kind === 'container';

/**
 * A reserved (locked) bag keeps its pieces for that customer: it cannot be emptied, rejected, topped up,
 * moved out of or binned. Only "Release" (an order / sales approver, with a reason) or the sale itself frees it.
 */
/** The bag changes that free every bag reserved for an owner (order or sale); its container is emptied. */
export function releaseOps(a: Actor, owner: { kind: string; id: string }, bags: Bag[], reason?: string): Op[] {
  return bags
    .filter((b) => sameOwner(b.lockedFor, owner) && b.status === 'filled')
    .flatMap((b) =>
      isContainer(b)
        ? bagChange(a, b, { status: 'empty', qty: 0, lockedFor: null, customer: null }, { kind: 'unlock', qty: b.qty, customer: b.lockedFor?.customer, ref: owner.id, note: reason ? `container emptied · ${reason}` : 'container emptied' })
        : bagChange(a, b, { lockedFor: null, inside: null }, { kind: 'unlock', qty: b.qty, productId: b.productId, customer: b.lockedFor?.customer, ref: owner.id, note: reason }),
    );
}

/** The bag changes that repair broken reservations (see useBagActions().repair). */
export function brokenLockOps(a: Actor, bags: Bag[]): Op[] {
  const ops: Op[] = [];
  for (const c of bags) {
    if (!isContainer(c) || c.status !== 'filled' || !c.lockedFor) continue;
    const kids = bags.filter((b) => b.inside === c.no && b.status === 'filled' && sameOwner(b.lockedFor, c.lockedFor ?? undefined));
    if (!kids.length) ops.push(...bagChange(a, c, { status: 'empty', qty: 0, lockedFor: null, customer: null }, { kind: 'unlock', qty: c.qty, customer: c.lockedFor.customer, ref: c.lockedFor.id, note: 'repair: bags inside were emptied or gone' }));
    else {
      const qty = kids.reduce((s, b) => s + b.qty, 0);
      if (qty !== c.qty) ops.push(...bagChange(a, c, { qty }, { kind: 'into', qty, customer: c.lockedFor.customer, ref: c.lockedFor.id, note: 'repair: container count corrected' }));
    }
  }
  for (const b of bags) {
    if (!b.inside || b.status !== 'filled') continue;
    const c = bags.find((x) => x.no === b.inside);
    if (!c || c.status !== 'filled' || !sameOwner(c.lockedFor ?? undefined, b.lockedFor ?? undefined)) ops.push(...bagChange(a, b, { inside: null }, { kind: 'place', qty: b.qty, productId: b.productId, note: 'repair: container no longer holds it' }));
  }
  return ops;
}

export function assertUnlocked(b: Bag, what: string) {
  if (b.lockedFor)
    throw new AppError('locked', `🔒 बैग ${bagId(b.no)} ${b.lockedFor.customer} के लिए रखा है: पहले मंज़ूरी से छोड़ें · Bag ${bagId(b.no)} is reserved for ${b.lockedFor.customer}: it cannot be ${what}. An approver must release it first.`);
}
export const ownerKey = (l: { kind: string; id: string }) => `${l.kind}:${l.id}`;
const sameOwner = (a?: Lock | null, b?: { kind: string; id: string }) => !!a && !!b && a.kind === b.kind && a.id === b.id;

const LOG_MAX = 40;
const withLog = (b: Bag, e: BagLog) => [...(b.log ?? []), e].slice(-LOG_MAX);

/** Who is writing, for the bag log and the history. */
export interface Actor {
  by: string;
  uid: string;
  at: string;
}

/** The update for one bag plus its history line. */
export function bagChange(a: Actor, b: Bag, data: Record<string, unknown>, e: { kind: BagLogKind; qty: number; note?: string; customer?: string; ref?: string; productId?: ProductId | null }): Op[] {
  return [
    { kind: 'update', col: 'bags', id: b.id, data: { ...data, log: withLog(b, { at: a.at, by: a.by, kind: e.kind, qty: e.qty, ...(e.note ? { note: e.note } : {}) }), updatedAt: SERVER_TIME, updatedBy: a.by } },
    historyOp(a, b.no, e),
  ];
}

export function historyOp(a: Actor, no: number, e: { kind: BagLogKind; qty: number; note?: string; customer?: string; ref?: string; productId?: ProductId | null }): Op {
  return {
    kind: 'set',
    col: 'bagMoves',
    id: newId(),
    data: {
      no,
      kind: e.kind,
      qty: e.qty,
      productId: e.productId ?? null,
      ...(e.customer ? { customer: e.customer } : {}),
      ...(e.ref ? { ref: e.ref } : {}),
      ...(e.note ? { note: e.note } : {}),
      at: a.at,
      byUid: a.uid,
      byName: a.by,
      via: { channel: 'app', label: a.by },
      createdAt: SERVER_TIME,
    },
  };
}

/** Filled and empty bags and containers (gone ones are history), sorted by number. */
export function useBags() {
  const { lastSync, live } = useStore();
  const bump = useBump();
  const [bags, setBags] = useState<Bag[] | undefined>(undefined);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    Promise.all([
      backend.query('bags', [{ field: 'status', op: '==', value: 'filled' }], { limit: 2000 }),
      backend.query('bags', [{ field: 'status', op: '==', value: 'empty' }], { limit: 2000 }),
    ])
      .then(([a, b]) => alive && setBags(([...a, ...b] as unknown as Bag[]).sort((x, y) => x.no - y.no)))
      .catch((e) => {
        if (!alive) return;
        setErr(String((e as Error)?.message ?? e));
        setBags([]);
      });
    return () => {
      alive = false;
    };
  }, [lastSync, live, bump]);
  return { bags, err };
}

/** Tag history: newest first; for one bag number, or everything (latest 300). */
export function useBagHistory(no?: number) {
  const { lastSync, live } = useStore();
  const bump = useBump();
  const [moves, setMoves] = useState<BagMove[] | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const q = no ? backend.query('bagMoves', [{ field: 'no', op: '==', value: no }], { limit: 300 }) : backend.query('bagMoves', [], { orderBy: 'at', desc: true, limit: 300 });
    q.then((d) => alive && setMoves((d as unknown as BagMove[]).sort((a, b) => b.at.localeCompare(a.at)))).catch(() => alive && setMoves([]));
    return () => {
      alive = false;
    };
  }, [no, lastSync, live, bump]);
  return moves;
}

/** Pieces of each product sitting in bags (locked ones included; containers hold no pieces themselves). */
export const baggedBy = (bags: Bag[]) => {
  const out: Record<string, number> = {};
  for (const b of bags) if (b.status === 'filled' && !isContainer(b) && b.productId) out[b.productId] = (out[b.productId] ?? 0) + b.qty;
  return out;
};

/** Pieces in locked bags, per owner ("order:id" / "sale:id") and product. */
export const lockedBy = (bags: Bag[]) => {
  const out: Record<string, Record<string, number>> = {};
  for (const b of bags) {
    if (b.status !== 'filled' || isContainer(b) || !b.productId || !b.lockedFor) continue;
    const k = ownerKey(b.lockedFor);
    (out[k] ??= {})[b.productId] = (out[k][b.productId] ?? 0) + b.qty;
  }
  return out;
};

/** Split a quantity into bags of `size`: 230 by 50 → [50, 50, 50, 50, 30]. */
export const splitIntoBags = (qty: number, size: number) => {
  if (qty <= 0) return [];
  if (!size || size <= 0) return [qty];
  const out: number[] = [];
  for (let left = qty; left > 0; left -= size) out.push(Math.min(size, left));
  return out;
};

export interface BagPick {
  bag: Bag;
  /** pieces taken out of it */
  take: number;
  /** the bag goes as it is (number retired on a sale) */
  whole: boolean;
  /** loose pieces put into it first, so it holds exactly what is needed (tag quantity changes) */
  topUp?: number;
}

/**
 * Bags for `qty` pieces of a product: this owner's reserved bags first, then full bags (biggest first)
 * that fit, then the one bag nearest to what is left (pieces are taken out of it). If bags run out,
 * the last whole bag can be topped up from loose pieces (`loose`) to complete the quantity.
 */
export function suggestBags(bags: Bag[], productId: ProductId, qty: number, opts: { owner?: { kind: string; id: string }; loose?: number; exclude?: string[] } = {}) {
  const pool = bags
    .filter((b) => b.status === 'filled' && !isContainer(b) && b.area !== 'bin' && b.productId === productId && !opts.exclude?.includes(b.id) && (!b.lockedFor || sameOwner(b.lockedFor, opts.owner)))
    .sort((a, b) => Number(sameOwner(b.lockedFor, opts.owner)) - Number(sameOwner(a.lockedFor, opts.owner)) || b.qty - a.qty || a.no - b.no);
  const picks: BagPick[] = [];
  let left = qty;
  const used = new Set<string>();
  while (left > 0) {
    const free = pool.filter((b) => !used.has(b.id));
    if (!free.length) break;
    const fits = free.find((b) => b.qty <= left);
    if (fits) {
      picks.push({ bag: fits, take: fits.qty, whole: true });
      used.add(fits.id);
      left -= fits.qty;
      continue;
    }
    // every bag left is bigger than what is needed: the nearest one gives the rest
    const nearest = free.slice().sort((a, b) => a.qty - b.qty)[0];
    picks.push({ bag: nearest, take: left, whole: false });
    left = 0;
  }
  let short = left;
  const last = [...picks].reverse().find((p) => p.whole);
  if (short > 0 && last && (opts.loose ?? 0) > 0) {
    const add = Math.min(short, opts.loose ?? 0);
    last.topUp = add;
    last.take += add;
    short -= add;
  }
  return { picks, short, total: picks.reduce((s, p) => s + p.take, 0) };
}

/**
 * Ops for pieces leaving in bags with a sale: whole bags are retired (gone), partial ones keep the rest.
 * Containers whose bags all leave go too.
 */
export function takeOps(a: Actor, picks: BagPick[], ctx: { customer: string; saleId: string; ref?: string; bags: Bag[]; releaseLeft?: boolean }): Op[] {
  const ops: Op[] = [];
  const leaving = new Set(picks.filter((p) => p.whole).map((p) => p.bag.id));
  for (const p of picks) {
    const b = p.bag;
    const start = b.qty + (p.topUp ?? 0);
    if (p.topUp) ops.push(historyOp(a, b.no, { kind: 'topup', qty: p.topUp, productId: b.productId, note: 'loose → bag for sale' }));
    if (p.whole) {
      ops.push(
        ...bagChange(a, b, { qty: 0, status: 'gone', customer: ctx.customer, saleId: ctx.saleId, lockedFor: null }, { kind: 'gone', qty: start, productId: b.productId, customer: ctx.customer, ref: ctx.ref ?? ctx.saleId, note: ctx.customer }),
      );
    } else {
      const left = start - p.take;
      ops.push(
        ...bagChange(
          a,
          b,
          { qty: left, status: left ? 'filled' : 'empty', ...(left ? {} : { productId: null, inside: null }), ...(ctx.releaseLeft || !left ? { lockedFor: null, inside: null } : {}) },
          { kind: 'sale', qty: p.take, productId: b.productId, customer: ctx.customer, ref: ctx.ref ?? ctx.saleId, note: ctx.customer },
        ),
      );
    }
  }
  // a container goes when all its bags have gone
  const containers = new Set(picks.map((p) => p.bag.inside).filter((n): n is number => !!n));
  for (const no of containers) {
    const c = ctx.bags.find((b) => b.no === no && isContainer(b));
    if (!c) continue;
    const kids = ctx.bags.filter((b) => b.inside === no && b.status === 'filled' && !isContainer(b));
    if (kids.every((k) => leaving.has(k.id))) ops.push(...bagChange(a, c, { qty: 0, status: 'gone', customer: ctx.customer, lockedFor: null }, { kind: 'gone', qty: 0, customer: ctx.customer, ref: ctx.ref ?? ctx.saleId, note: 'container' }));
  }
  return ops;
}

/** Bag numbers not given yet: one past the highest ever given (gone ones included). */
async function nextNumbers(bags: Bag[], count: number, attempt: number) {
  const top = await backend.query('bags', [], { orderBy: 'no', desc: true, limit: 1 });
  const start = Math.max(0, ...(top as unknown as Bag[]).map((b) => b.no), ...bags.map((b) => b.no)) + 1 + attempt;
  return Array.from({ length: count }, (_, i) => start + i);
}

export function useBagActions() {
  const { member, info } = useAuth();
  const { addDelivery, addStock } = useStore();
  const by = member?.name ?? '';
  const uid = info?.uid ?? '';
  const actor = useCallback((): Actor => ({ by, uid, at: new Date().toISOString() }), [by, uid]);
  const fresh = (a: Actor, no: number, data: Record<string, unknown>, e: { kind: BagLogKind; qty: number; note?: string; productId?: ProductId | null; customer?: string; ref?: string }): Op[] => [
    { kind: 'set', col: 'bags', id: bagId(no), data: { no, born: a.at, ...data, log: [{ at: a.at, by: a.by, kind: e.kind, qty: e.qty, ...(e.note ? { note: e.note } : {}) }], updatedAt: SERVER_TIME, updatedBy: a.by } },
    historyOp(a, no, e),
  ];
  /** commit, retrying with later numbers if another phone took one of ours */
  const withNumbers = async (bags: Bag[], count: number, build: (nums: number[]) => Op[]) => {
    for (let attempt = 0; ; attempt++) {
      const nums = count ? await nextNumbers(bags, count, attempt) : [];
      try {
        await backend.commit(build(nums));
        bumpMaterials();
        return nums;
      } catch (e) {
        if (!count || attempt >= 4) throw e;
      }
    }
  };

  /**
   * Packs loose pieces into bags: empty bags are reused first (lowest number), then new numbers.
   * Returns the bag numbers used.
   */
  const pack = useCallback(
    async (productId: ProductId, sizes: number[], bags: Bag[], loose: number, lock?: { kind: string; id: string; customer: string }) => {
      const total = sizes.reduce((s, x) => s + x, 0);
      if (!sizes.length || sizes.some((x) => !Number.isInteger(x) || x <= 0)) throw new AppError('qty', 'मात्रा लिखें · Enter the pieces per bag');
      if (total > loose) throw new AppError('qty', `खुले में सिर्फ़ ${loose} पीस · Only ${loose} loose pieces to pack`);
      const a = actor();
      const empties = bags.filter((b) => b.status === 'empty' && !isContainer(b)).sort((x, y) => x.no - y.no);
      const used: number[] = [];
      const ops: Op[] = [];
      const freshQty: number[] = [];
      sizes.forEach((qty, i) => {
        const e = empties[i];
        if (e) {
          used.push(e.no);
          ops.push(...bagChange(a, e, { productId, qty, status: 'filled', customer: null, saleId: null, lockedFor: lock ?? null, inside: null }, { kind: 'pack', qty, productId, customer: lock?.customer }));
        } else freshQty.push(qty);
      });
      const nums = await withNumbers(bags, freshQty.length, (n) => [...ops, ...n.flatMap((no, i) => fresh(a, no, { kind: 'bag', productId, qty: freshQty[i], status: 'filled', ...(lock ? { lockedFor: lock } : {}) }, { kind: 'pack', qty: freshQty[i], productId, customer: lock?.customer }))]);
      return [...used, ...nums];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actor],
  );

  /** Registers empty bags (new numbers) so they can be printed and filled later. */
  const addEmpty = useCallback(
    async (count: number, bags: Bag[]) => {
      if (!Number.isInteger(count) || count <= 0 || count > 200) throw new AppError('qty', '1 से 200 बैग · 1 to 200 bags');
      const a = actor();
      return withNumbers(bags, count, (n) => n.flatMap((no) => fresh(a, no, { kind: 'bag', productId: null, qty: 0, status: 'empty' }, { kind: 'empty', qty: 0, note: 'new bag' })));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actor],
  );

  /** Adds loose pieces of the same product to a bag. */
  const topUp = useCallback(
    async (b: Bag, qty: number, loose: number) => {
      if (qty <= 0) throw new AppError('qty', 'मात्रा लिखें · Enter a quantity');
      if (qty > loose) throw new AppError('qty', `खुले में सिर्फ़ ${loose} पीस · Only ${loose} loose pieces`);
      assertUnlocked(b, 'topped up');
      await backend.commit(bagChange(actor(), b, { qty: b.qty + qty, status: 'filled' }, { kind: 'topup', qty, productId: b.productId, customer: b.lockedFor?.customer }));
      bumpMaterials();
    },
    [actor],
  );

  /** Takes pieces out to loose stock (no stock change). Emptying it fully frees the bag. */
  const unpack = useCallback(
    async (b: Bag, qty: number) => {
      if (qty <= 0 || qty > b.qty) throw new AppError('qty', `1 से ${b.qty} · 1 to ${b.qty}`);
      assertUnlocked(b, 'emptied to loose');
      const left = b.qty - qty;
      await backend.commit(
        bagChange(actor(), b, { qty: left, status: left ? 'filled' : 'empty', ...(left ? {} : { productId: null, lockedFor: null, inside: null }) }, { kind: left ? 'unpack' : 'empty', qty, productId: b.productId }),
      );
      bumpMaterials();
    },
    [actor],
  );

  /** Moves pieces into another bag (same product, or an empty bag). */
  const move = useCallback(
    async (from: Bag, to: Bag, qty: number) => {
      if (from.id === to.id) throw new AppError('qty', 'दूसरा बैग चुनें · Pick another bag');
      assertUnlocked(from, 'moved out of');
      if (isContainer(to)) throw new AppError('qty', 'कंटेनर में पूरा बैग रखें · Put whole bags into a container');
      if (qty <= 0 || qty > from.qty) throw new AppError('qty', `1 से ${from.qty} · 1 to ${from.qty}`);
      if (to.status === 'gone') throw new AppError('qty', 'यह बैग जा चुका है · That bag is gone');
      if (to.status === 'filled' && to.productId !== from.productId) throw new AppError('qty', 'उस बैग में दूसरा माल है · That bag holds another product');
      if (to.lockedFor && !sameOwner(to.lockedFor, from.lockedFor ?? undefined)) throw new AppError('qty', `वह बैग ${to.lockedFor.customer} के लिए है · That bag is reserved for ${to.lockedFor.customer}`);
      const a = actor();
      const left = from.qty - qty;
      await backend.commit([
        ...bagChange(a, from, { qty: left, status: left ? 'filled' : 'empty', ...(left ? {} : { productId: null, lockedFor: null, inside: null }) }, { kind: 'move-out', qty, productId: from.productId, note: `→ ${bagId(to.no)}` }),
        ...bagChange(a, to, { productId: from.productId, qty: to.qty + qty, status: 'filled', ...(from.lockedFor && !to.lockedFor ? { lockedFor: from.lockedFor } : {}) }, { kind: 'move-in', qty, productId: from.productId, note: `← ${bagId(from.no)}` }),
      ]);
      bumpMaterials();
    },
    [actor],
  );

  /**
   * Reserves bags for an order (or sale): optional loose top-ups, then the lock. With `container`,
   * the bags are also put into a container (an empty one reused, else a new number) with its own tag.
   * Returns the container number, if any.
   */
  const reserve = useCallback(
    async (owner: Lock, picks: BagPick[], bags: Bag[], container: boolean) => {
      if (!picks.length) throw new AppError('qty', 'कोई बैग नहीं चुना · No bags picked');
      for (const p of picks) if (p.bag.lockedFor && !sameOwner(p.bag.lockedFor, owner)) assertUnlocked(p.bag, `reserved for ${owner.customer}`);
      const a = actor();
      const total = picks.reduce((s, p) => s + p.bag.qty + (p.topUp ?? 0), 0);
      const existing = container ? bags.find((b) => isContainer(b) && b.status === 'filled' && sameOwner(b.lockedFor, owner)) : undefined;
      const reuse = container && !existing ? bags.find((b) => isContainer(b) && b.status === 'empty') : undefined;
      const build = (cNo?: number): Op[] => [
        ...picks.flatMap((p) => [
          ...(p.topUp ? [historyOp(a, p.bag.no, { kind: 'topup', qty: p.topUp, productId: p.bag.productId, customer: owner.customer })] : []),
          ...bagChange(a, p.bag, { qty: p.bag.qty + (p.topUp ?? 0), lockedFor: owner, ...(cNo ? { inside: cNo } : {}) }, { kind: 'lock', qty: p.bag.qty + (p.topUp ?? 0), productId: p.bag.productId, customer: owner.customer, ref: owner.id, note: cNo ? `→ ${bagId(cNo)}` : undefined }),
        ]),
        ...(existing ? bagChange(a, existing, { qty: existing.qty + total }, { kind: 'into', qty: total, customer: owner.customer, ref: owner.id, note: picks.map((p) => bagId(p.bag.no)).join(' ') }) : []),
        ...(reuse && cNo === reuse.no
          ? bagChange(a, reuse, { status: 'filled', qty: total, lockedFor: owner, customer: owner.customer }, { kind: 'container', qty: total, customer: owner.customer, ref: owner.id, note: picks.map((p) => bagId(p.bag.no)).join(' ') })
          : []),
      ];
      if (!container) {
        await backend.commit(build());
        bumpMaterials();
        return undefined;
      }
      if (existing) {
        await backend.commit(build(existing.no));
        bumpMaterials();
        return existing.no;
      }
      if (reuse) {
        await backend.commit(build(reuse.no));
        bumpMaterials();
        return reuse.no;
      }
      const [no] = await withNumbers(bags, 1, ([n]) => [
        ...build(n),
        ...fresh(a, n, { kind: 'container', productId: null, qty: total, status: 'filled', lockedFor: owner, customer: owner.customer }, { kind: 'container', qty: total, customer: owner.customer, ref: owner.id, note: picks.map((p) => bagId(p.bag.no)).join(' ') }),
      ]);
      return no;
    },
    [actor],
  );

  /** Order cancelled (or reservation undone): its bags go back to free stock, its container is emptied. */
  const release = useCallback(
    async (owner: { kind: string; id: string }, bags: Bag[], reason?: string) => {
      const ops = releaseOps(actor(), owner, bags, reason);
      if (!ops.length) return;
      // a reservation released by hand is recorded for accountability
      if (reason) {
        const a = actor();
        const nos = bags.filter((b) => b.lockedFor?.kind === owner.kind && b.lockedFor.id === owner.id).map((b) => b.no);
        const cust = bags.find((b) => b.lockedFor?.id === owner.id)?.lockedFor?.customer ?? '';
        ops.push(flagOp({ at: a.at, byUid: a.uid, byName: a.by, via: { channel: 'app', label: a.by || 'App' }, createdAt: SERVER_TIME }, 'lockReleased', `Bags ${nos.join(', ')} released from ${owner.kind} ${cust}: ${reason}`.slice(0, 300), { col: 'bags', id: owner.id }));
      }
      await backend.commit(ops);
      bumpMaterials();
    },
    [actor],
  );

  /**
   * Pieces out for a booked sale from one bag (Bags screen): records the delivery (stock goes down)
   * with the bag change. whole = the bag itself goes with the goods: its number is retired.
   */
  const dispatch = useCallback(
    async (b: Bag, i: { saleId: string; customer: string; qty: number; whole: boolean; vehicle: Vehicle; trips: number; driverId?: string; bags: Bag[] }) => {
      const qty = i.whole ? b.qty : i.qty;
      if (qty <= 0 || qty > b.qty) throw new AppError('qty', `1 से ${b.qty} · 1 to ${b.qty}`);
      if (b.lockedFor && !(b.lockedFor.kind === 'sale' && b.lockedFor.id === i.saleId)) throw new AppError('qty', `यह बैग ${b.lockedFor.customer} के लिए रखा है · This bag is reserved for ${b.lockedFor.customer}`);
      const extra = takeOps(actor(), [{ bag: b, take: qty, whole: i.whole }], { customer: i.customer, saleId: i.saleId, bags: i.bags });
      await addDelivery({ saleId: i.saleId, qty, vehicle: i.vehicle, trips: i.trips, driverId: i.driverId, extra });
      bumpMaterials();
    },
    [actor, addDelivery],
  );

  /** Damaged pieces out of a bag: a normal rejection (stock goes down) with the bag change. */
  const reject = useCallback(
    async (b: Bag, qty: number, reason: RejectReason, note?: string) => {
      if (!b.productId || qty <= 0 || qty > b.qty) throw new AppError('qty', `1 से ${b.qty} · 1 to ${b.qty}`);
      assertUnlocked(b, 'rejected');
      const left = b.qty - qty;
      const a = actor();
      await addStock({
        productId: b.productId,
        qty,
        kind: 'rejection',
        reason,
        note: `${bagLabel(b.no)}${note ? ` · ${note}` : ''}`,
        extra: () => bagChange(a, b, { qty: left, status: left ? 'filled' : 'empty', ...(left ? {} : { productId: null, lockedFor: null, inside: null }) }, { kind: 'reject', qty, productId: b.productId, note }),
      });
      bumpMaterials();
    },
    [actor, addStock],
  );

  /**
   * Repairs broken reservations (from before locks were enforced): a locked container whose bags were
   * emptied or sold is released, and a bag pointing at a container that no longer holds it is set free of it.
   * Returns how many bags were fixed.
   */
  const repair = useCallback(
    async (bags: Bag[]) => {
      const ops = brokenLockOps(actor(), bags);
      if (!ops.length) return 0;
      await backend.commit(ops);
      bumpMaterials();
      return ops.length;
    },
    [actor],
  );

  return { pack, addEmpty, topUp, unpack, move, reserve, release, dispatch, reject, repair, actor };
}

/** Runs the reservation repair once per screen load, for users allowed to change locks. */
export function useLockRepair(bags: Bag[] | undefined) {
  const { can } = useAuth();
  const { repair } = useBagActions();
  const fixer = can('approve') || can('apOrders') || can('apSales') || can('sales');
  const done = useRef(false);
  useEffect(() => {
    if (!bags || !fixer || done.current) return;
    done.current = true;
    void repair(bags).catch(() => {});
  }, [bags, fixer, repair]);
}
