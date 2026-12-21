// Live app data from Firestore (or the demo backend), scoped to what this person may see.
// Totals (stock, dues, partner dues, daily/monthly charts) are counters updated in the same batch
// as each entry, so phones never download the whole history; lists load recent entries or top 10.
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { HALF_CUTOFF_HOUR } from '../config/firebase';
import { AppError, backend, Doc, liveBackend, Op, QueryOpts, SERVER_TIME, Where } from '../lib/backend';
import { DataEnv, setEnv, useEnv } from '../lib/env';
import { savePhoto } from '../lib/productPhoto';
import { newId } from '../lib/format';
import { pendingProduction } from './pending';
import { checkPayment } from './paycheck';
import { MoneyBucket, moneyAgg, StockBucket, stockAgg } from './aggregates';
import { todayKey, useAuth } from './auth';
import { batchOf, BUILTIN_PRODUCTS, groupOf, productById, resolveGroups, setCatalog } from './catalog';
import { resetData as runReset, ResetGroup, seedTest } from './reset';
import { rebuildAll } from './rebuild';
import { computeTotal } from './selectors';
import {
  AppData,
  Customer,
  Delivery,
  Driver,
  Expense,
  ExpenseCategory,
  GroupId,
  Half,
  Member,
  Movement,
  Partner,
  Payment,
  PayMode,
  PaymentDetails,
  Perms,
  PriceList,
  Product,
  ProductGroup,
  ProductId,
  Profile,
  RejectReason,
  Repayment,
  Sale,
  SaleStatus,
  Vehicle,
} from './types';

export const emptyData = (): AppData => ({
  meta: null,
  catalog: null,
  groups: null,
  totals: { stock: {}, partners: {} },
  prices: { prices: {} },
  money: { sold: 0, paid: 0 },
  members: [],
  partners: [],
  drivers: [],
  customers: [],
  movements: [],
  sales: [],
  deliveries: [],
  payments: [],
  expenses: [],
  repayments: [],
});

export interface SaleInput {
  customer: string;
  phone?: string;
  address?: string;
  productId: ProductId;
  qty: number;
  rate: number;
  deliveryFee: number;
  received: number;
  /** loaded now (0 = order only, deliver later) */
  deliverNow: number;
  vehicle: Vehicle;
  trips: number;
  driverId?: string;
  /** more writes saved in the same batch (e.g. the order this sale comes from) */
  extra?: Op[];
}

export interface DeliveryInput {
  saleId: string;
  qty: number;
  vehicle: Vehicle;
  trips: number;
  driverId?: string;
  /** more writes saved together with the delivery (e.g. the bag it came out of) */
  extra?: Op[];
}

export type StockKind = 'production' | 'stock-add' | 'rejection';

export interface MemberInput {
  name: string;
  group: GroupId;
  perms: Perms;
  role: 'admin' | 'member';
  status?: 'active' | 'disabled' | 'pending';
}

export type Grain = 'daily' | 'last30' | 'weekly' | 'monthly' | 'yearly';

export interface StoreApi {
  data: AppData;
  ready: boolean;
  windowStart: string;
  startISO: string;
  pending: number;
  syncError: string;
  /** low-data mode: when this phone last fetched updates (null = never) */
  lastSync: Date | null;
  syncing: boolean;
  live: boolean;
  setLive: (on: boolean) => void;
  clearSyncError: () => void;
  refresh: () => Promise<void>;
  /** extra: more writes saved together with the entry (raw material use), given its id and stamp */
  addStock: (i: { productId: ProductId; qty: number; kind: StockKind; reason?: RejectReason; forUid?: string; note?: string; machine?: { id: string; name: string }; extra?: (movementId: string, stamp: Record<string, unknown>) => Op[] }) => Promise<void>;
  addSale: (i: SaleInput) => Promise<void>;
  addDelivery: (i: DeliveryInput) => Promise<void>;
  addPayment: (i: { customer: string; amount: number; mode: PayMode; details?: PaymentDetails }) => Promise<void>;
  addCashDeposit: (i: { amount: number; fromUid?: string; fromName: string } & Omit<PaymentDetails, 'receivedBy' | 'receivedByName'>) => Promise<void>;
  addExpense: (i: { category: ExpenseCategory; amount: number; paidBy: string; paidByName?: string; note?: string }) => Promise<void>;
  settlePartner: (partnerId: string, amount: number) => Promise<void>;
  renamePartner: (partnerId: string, nameHi: string) => Promise<void>;
  setPrices: (p: PriceList) => Promise<void>;
  saveDriver: (d: Omit<Driver, 'id'> & { id?: string }) => Promise<void>;
  saveCustomer: (id: string, c: { phone?: string; address?: string }) => Promise<void>;
  /** name/number prefix search, or the 10 most recent customers when q is empty */
  findCustomers: (q: string) => Promise<Customer[]>;
  ledger: (customerId: string) => Promise<{ sales: Sale[]; payments: Payment[] }>;
  range: (fromISO: string, toISO: string, limit?: number) => Promise<Pick<AppData, 'movements' | 'sales' | 'payments' | 'expenses'>>;
  series: (kind: 'stock' | 'money', grain: Grain) => Promise<(StockBucket | MoneyBucket)[]>;
  // people
  saveMember: (uid: string, m: MemberInput) => Promise<void>;
  createPinMember: (username: string, pin: string, m: MemberInput) => Promise<void>;
  saveMyProfile: (p: Omit<Profile, 'id'>, name: string, photo?: string | null) => Promise<void>;
  loadProfile: (uid: string) => Promise<Profile | null>;
  // admin
  setDataStart: (day: string) => Promise<void>;
  rebuildTotals: () => Promise<void>;
  /** which copy of the data this device uses (test = admin practice copy) */
  env: DataEnv;
  /** add or change a product; photo: data URL = new photo, null = remove, undefined = keep */
  saveProduct: (p: Product, photo?: string | null) => Promise<void>;
  /**
   * Admin: save a group and its batches. `rates` (batch id → rate) is applied to every colour in
   * that batch; `members` (product id → batch id) moves colours between batches.
   */
  saveGroup: (g: ProductGroup, opts?: { rates?: Record<string, number>; members?: Record<ProductId, string> }) => Promise<void>;
  resetData: (groups: ResetGroup[]) => Promise<{ removed: number; backupId?: string }>;
}

const StoreContext = createContext<StoreApi | null>(null);

/** Groups to store with a product list: the saved ones plus any worked out for new products. */
function savedGroups(list: Product[], saved: ProductGroup[] | null): ProductGroup[] {
  return JSON.parse(JSON.stringify(resolveGroups(list, saved).groups)) as ProductGroup[];
}

/** Rate of the other colours in a product's batch (the most common one), 0 when none. */
function batchRate(prices: PriceList['prices'], p: Product, list: Product[]): number {
  const g = groupOf(p);
  const b = batchOf(p);
  const count = new Map<number, number>();
  for (const o of list) {
    if (o.id === p.id || o.hidden) continue;
    if (groupOf(o).id !== g.id || batchOf(o).id !== b.id) continue;
    const r = prices[o.id];
    if (r && r > 0) count.set(r, (count.get(r) ?? 0) + 1);
  }
  let best = 0;
  let n = 0;
  for (const [r, c] of count) if (c > n) [best, n] = [r, c];
  return best;
}

/** Customer documents are keyed by a hash of the normalised name. */
export function customerId(name: string): string {
  const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
  return `c${h.toString(36)}${key.length.toString(36)}`;
}

export const halfOf = (d: Date, cutoff = HALF_CUTOFF_HOUR): Half => (d.getHours() < cutoff ? 1 : 2);
const localMidnightISO = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toISOString();
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const asList = <T,>(docs: Doc[]) => docs as unknown as T[];
const RECENT_DAYS = 7;

/** Delivered quantity of a sale (v1 sales had no partial deliveries: fully delivered at sale time). */
export const deliveredOf = (s: Sale) => s.deliveredQty ?? s.qty;
export const statusFor = (qty: number, delivered: number): SaleStatus => (delivered >= qty ? 'delivered' : delivered > 0 ? 'partial' : 'pending');

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { member, meta, can, isAdmin, info } = useAuth();
  const [data, setData] = useState<AppData>(emptyData);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState(0);
  const [syncError, setSyncError] = useState('');
  const [tick, setTick] = useState(0);
  const [live, setLiveState] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('ae-live').then((v) => setLiveState(v === '1')).catch(() => {});
  }, []);
  const setLive = useCallback((on: boolean) => {
    setLiveState(on);
    AsyncStorage.setItem('ae-live', on ? '1' : '0').catch(() => {});
  }, []);
  const dataRef = useRef(data);
  dataRef.current = data;
  const syncRef = useRef<() => void>(() => {});
  const syncMarks = useRef<Record<string, string>>({});
  const [env, envReady] = useEnv();
  const member0 = envReady ? member : null; // wait until we know which data copy to read
  // only admins may use the test copy
  useEffect(() => {
    if (env === 'test' && member && member.role !== 'admin') setEnv('live');
  }, [env, member]);

  const startDay = meta?.dataStartDate ?? todayKey();
  const startISO = localMidnightISO(startDay);
  const today = todayKey();
  const windowStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (RECENT_DAYS - 1));
    const iso = d.toISOString();
    return iso > startISO ? iso : startISO;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startISO, today]);
  const monthStart = useMemo(() => {
    const d = new Date();
    const iso = new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
    const w = iso < windowStart ? iso : windowStart;
    return w > startISO ? w : startISO;
  }, [windowStart, startISO]);

  const seeSales = can('seeMoney') || can('sales') || can('payments');
  const seeExpenses = can('seeMoney') || can('expenses') || can('settle');

  // ---- LIVE mode: realtime listeners (more data, instant updates from other phones) ----
  // switching between real and test data: start from an empty screen and fetch that copy
  const envSeen = useRef(env);
  useEffect(() => {
    if (envSeen.current === env) return;
    envSeen.current = env;
    syncMarks.current = {};
    const fresh = { ...emptyData(), meta: dataRef.current.meta };
    dataRef.current = fresh;
    setData(fresh);
    setLoaded({});
    setLastSync(null);
  }, [env]);

  useEffect(() => {
    const member = member0;
    if (!member || !live) return;
    const offs: (() => void)[] = [];
    const mark = (k: string) => setLoaded((l) => (l[k] ? l : { ...l, [k]: true }));
    const put = <K extends keyof AppData>(k: K, v: AppData[K]) => {
      setData((d) => ({ ...d, [k]: v }));
      mark(k);
    };
    const onErr = (k: string) => () => mark(k);
    const recent: Where[] = [{ field: 'at', op: '>=', value: windowStart }];

    offs.push(backend.watchDoc('meta', 'stock', (d) => {
      setData((x) => ({ ...x, totals: { ...x.totals, stock: (d?.stock as AppData['totals']['stock']) ?? {} } }));
      mark('stock');
    }, onErr('stock')));
    offs.push(backend.watchDoc('meta', 'catalog', (d) => {
      const list = (d?.products as Product[] | undefined) ?? null;
      const groups = (d?.groups as ProductGroup[] | undefined) ?? null;
      setCatalog(list, groups);
      setData((x) => ({ ...x, catalog: list, groups }));
    }, () => {}));
    offs.push(backend.watchDoc('meta', 'prices', (d) => {
      setData((x) => ({ ...x, prices: { prices: (d?.prices as PriceList['prices']) ?? {}, deliveryFee: (d?.deliveryFee as number) ?? 0 } }));
    }, () => {}));
    offs.push(backend.watch('users', [], (docs) => put('members', asList<Member>(docs)), onErr('members')));
    offs.push(backend.watch('partners', [], (docs) => put('partners', asList<Partner>(docs)), onErr('partners')));
    offs.push(backend.watch('drivers', [], (docs) => put('drivers', asList<Driver>(docs)), () => {}));
    offs.push(backend.watch('movements', recent, (docs) => put('movements', asList<Movement>(docs)), onErr('movements')));
    if (seeSales) {
      offs.push(backend.watchDoc('meta', 'money', (d) => {
        setData((x) => ({ ...x, money: { sold: (d?.sold as number) ?? 0, paid: (d?.paid as number) ?? 0 } }));
      }, () => {}));
      // Only the 10 biggest dues, never the whole customer list.
      offs.push(backend.watch('customers', [{ field: 'due', op: '>', value: 0 }], (docs) => put('customers', asList<Customer>(docs)), onErr('customers'), { orderBy: 'due', desc: true, limit: 10 }));
      offs.push(backend.watch('sales', recent, (docs) => put('sales', asList<Sale>(docs).filter((x) => x.approval !== 'rejected')), onErr('sales')));
      offs.push(backend.watch('deliveries', recent, (docs) => put('deliveries', asList<Delivery>(docs)), () => {}));
      offs.push(backend.watch('payments', recent, (docs) => put('payments', asList<Payment>(docs)), onErr('payments')));
    }
    if (seeExpenses) {
      const month: Where[] = [{ field: 'at', op: '>=', value: monthStart }];
      offs.push(backend.watchDoc('meta', 'partnerTotals', (d) => {
        setData((x) => ({ ...x, totals: { ...x.totals, partners: (d?.partners as AppData['totals']['partners']) ?? {} } }));
      }, () => {}));
      offs.push(backend.watch('expenses', month, (docs) => put('expenses', asList<Expense>(docs)), onErr('expenses')));
      offs.push(backend.watch('repayments', month, (docs) => put('repayments', asList<Repayment>(docs)), onErr('repayments')));
    }
    return () => offs.forEach((o) => o());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member0?.id, member0?.role, live, seeSales, seeExpenses, windowStart, monthStart, tick, env]);

  // ---- LOW-DATA mode (default): local copy + fetch only what changed, on demand ----
  const cacheKey = member0 ? (env === 'test' ? `ae-cache-v1-test-${member0.id}` : `ae-cache-v1-${member0.id}`) : '';
  const syncing = useRef(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);

  const saveCache = useCallback(
    (d: AppData) => {
      if (!cacheKey) return;
      const { meta: _m, ...rest } = d;
      AsyncStorage.setItem(cacheKey, JSON.stringify({ v: 1, data: rest, marks: syncMarks.current, at: new Date().toISOString(), windowStart })).catch(() => {});
    },
    [cacheKey, windowStart],
  );

  const sync = useCallback(async () => {
    if (!member0 || live || syncing.current) return;
    syncing.current = true;
    setBusy(true);
    try {
      const cur = dataRef.current;
      const getMeta = async (id: string) => (await backend.getDoc('meta', id)) ?? null;
      const [stockDoc, pricesDoc, moneyDoc, partnerDoc, members, partners, drivers, debtors, catalogDoc] = await Promise.all([
        getMeta('stock'),
        getMeta('prices'),
        seeSales ? getMeta('money') : Promise.resolve(null),
        seeExpenses ? getMeta('partnerTotals') : Promise.resolve(null),
        backend.query('users', []),
        backend.query('partners', []),
        backend.query('drivers', []).catch(() => [] as Doc[]),
        seeSales ? backend.query('customers', [{ field: 'due', op: '>', value: 0 }], { orderBy: 'due', desc: true, limit: 10 }) : Promise.resolve([] as Doc[]),
        getMeta('catalog').catch(() => null),
      ]);
      const catalog = (catalogDoc?.products as Product[] | undefined) ?? null;
      const groups = (catalogDoc?.groups as ProductGroup[] | undefined) ?? null;
      setCatalog(catalog, groups);
      // an admin reset the data → forget the saved lists and fetch the window again
      const resetAt = (stockDoc?.resetAt as string | undefined) ?? undefined;
      const wasReset = resetAt !== cur.resetAt;
      if (wasReset) syncMarks.current = {};
      const base: AppData = wasReset ? { ...cur, movements: [], sales: [], deliveries: [], payments: [], expenses: [], repayments: [] } : cur;
      // entries: only documents created/changed since the last sync (first time: the recent window)
      const lists: { key: 'movements' | 'sales' | 'deliveries' | 'payments' | 'expenses' | 'repayments'; allowed: boolean; field: string; from: string }[] = [
        { key: 'movements', allowed: true, field: 'createdAt', from: windowStart },
        { key: 'sales', allowed: seeSales, field: 'updatedAt', from: windowStart },
        { key: 'deliveries', allowed: seeSales, field: 'createdAt', from: windowStart },
        { key: 'payments', allowed: seeSales, field: 'createdAt', from: windowStart },
        { key: 'expenses', allowed: seeExpenses, field: 'createdAt', from: monthStart },
        { key: 'repayments', allowed: seeExpenses, field: 'createdAt', from: monthStart },
      ];
      const fetched = await Promise.all(
        lists.map(async (l) => {
          if (!l.allowed) return [] as Doc[];
          const mark = syncMarks.current[l.key];
          const docs = mark
            ? await backend.query(l.key, [{ field: l.field, op: '>', value: new Date(mark) }])
            : await backend.query(l.key, [{ field: 'at', op: '>=', value: l.from }]);
          let max = mark ?? '';
          for (const d of docs) {
            const v = (d[l.field] as string) || (d.createdAt as string) || '';
            if (v > max) max = v;
          }
          if (max) syncMarks.current[l.key] = max;
          return docs;
        }),
      );
      const merge = <T extends { id: string; at: string }>(old: T[], add: Doc[], from: string): T[] => {
        const m = new Map(old.map((x) => [x.id, x]));
        for (const d of add) m.set(d.id, d as unknown as T);
        return [...m.values()].filter((x) => x.at >= from);
      };
      const next: AppData = {
        ...base,
        catalog,
        groups,
        resetAt,
        totals: {
          stock: (stockDoc?.stock as AppData['totals']['stock']) ?? cur.totals.stock,
          partners: (partnerDoc?.partners as AppData['totals']['partners']) ?? cur.totals.partners,
        },
        prices: pricesDoc ? { prices: (pricesDoc.prices as PriceList['prices']) ?? {}, deliveryFee: (pricesDoc.deliveryFee as number) ?? 0 } : cur.prices,
        money: moneyDoc ? { sold: (moneyDoc.sold as number) ?? 0, paid: (moneyDoc.paid as number) ?? 0 } : cur.money,
        members: asList<Member>(members),
        partners: asList<Partner>(partners),
        drivers: asList<Driver>(drivers),
        customers: seeSales ? asList<Customer>(debtors) : [],
        movements: merge(base.movements, fetched[0], windowStart),
        // a turned-down bill is void: it is kept for the record but left out of sales, totals and lists
        sales: merge<Sale>(base.sales, fetched[1], windowStart).filter((x) => x.approval !== 'rejected'),
        deliveries: merge(base.deliveries, fetched[2], windowStart),
        payments: merge(base.payments, fetched[3], windowStart),
        expenses: merge(base.expenses, fetched[4], monthStart),
        repayments: merge(base.repayments, fetched[5], monthStart),
      };
      dataRef.current = next;
      setData(next);
      setLoaded((l) => ({ ...l, stock: true, members: true, partners: true, movements: true }));
      setLastSync(new Date());
      saveCache(next);
    } catch (e) {
      setSyncError(e instanceof AppError ? e.message : 'डेटा नहीं आया · Could not refresh');
    } finally {
      syncing.current = false;
      setBusy(false);
    }
  }, [member0, live, seeSales, seeExpenses, windowStart, monthStart, saveCache]);
  syncRef.current = () => {
    sync();
  };

  // open: show the saved copy instantly, then fetch what's new
  useEffect(() => {
    if (!member0 || live) return;
    let alive = true;
    AsyncStorage.getItem(cacheKey)
      .then((raw) => {
        if (!alive || !raw) return;
        const c = JSON.parse(raw);
        // a different window (new day / start date changed) → start the entry lists fresh
        if (c.windowStart !== windowStart) return;
        syncMarks.current = c.marks ?? {};
        const restored = { ...emptyData(), ...c.data, meta } as AppData;
        setCatalog(restored.catalog, restored.groups);
        dataRef.current = restored;
        setData(restored);
        setLoaded((l) => ({ ...l, stock: true, members: true, partners: true, movements: true }));
        if (c.at) setLastSync(new Date(c.at));
      })
      .catch(() => {})
      .finally(() => {
        if (alive) sync();
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member0?.id, member0?.role, live, seeSales, seeExpenses, windowStart, monthStart, tick, env]);

  // coming back to the app after 2+ minutes → fetch what's new
  useEffect(() => {
    if (live) return;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && (!lastSync || Date.now() - lastSync.getTime() > 120_000)) sync();
    });
    return () => sub.remove();
  }, [live, lastSync, sync]);

  useEffect(() => setData((d) => ({ ...d, meta })), [meta]);

  const ready = ['stock', 'members', 'partners', 'movements'].every((k) => loaded[k]);

  const stamp = useCallback(
    () => ({
      at: new Date().toISOString(),
      byUid: info?.uid ?? '',
      byName: member?.name ?? '',
      via: { channel: 'app', label: member?.name ?? 'App' },
      createdAt: SERVER_TIME,
    }),
    [info, member],
  );

  /** Saves; if the phone is offline the write is queued and confirmed later. */
  const commit = useCallback(async (ops: Op[]) => {
    const p = backend.commit(ops);
    const done = await Promise.race([p.then(() => true), sleep(4000).then(() => false)]);
    if (done) {
      syncRef.current(); // low-data mode: pull just the new entries + counters
      return;
    }
    setPending((n) => n + 1);
    p.then(
      () => setPending((n) => Math.max(0, n - 1)),
      (e) => {
        setPending((n) => Math.max(0, n - 1));
        setSyncError(e instanceof AppError ? e.message : 'एक एंट्री सेव नहीं हुई · An entry could not be saved');
      },
    );
  }, []);

  const stockNow = (pid: ProductId) => dataRef.current.totals.stock[pid] ?? 0;
  /** stock that may leave: production still under approval is counted in stock but cannot be sold yet */
  const sellable = async (pid: ProductId) => stockNow(pid) - ((await pendingProduction())[pid] ?? 0);
  const noStock = (pid: ProductId) => new AppError('stock', `स्टॉक में सिर्फ़ ${stockNow(pid)} · Only ${stockNow(pid)} in stock`);
  const driverInfo = (id?: string) => {
    const d = id ? dataRef.current.drivers.find((x) => x.id === id) : undefined;
    return d ? { driverId: d.id, driver: d.name, driverPhone: d.phone } : {};
  };

  /** Ops for one load leaving the yard against an order. */
  const deliveryOps = (s: ReturnType<typeof stamp>, sale: { id: string; customerId: string; customer: string; productId: ProductId }, qty: number, vehicle: Vehicle, trips: number, driverId?: string): Op[] => {
    const id = newId();
    return [
      { kind: 'set', col: 'deliveries', id, data: { ...s, saleId: sale.id, customerId: sale.customerId, customer: sale.customer, productId: sale.productId, qty, vehicle, trips, ...driverInfo(driverId) } },
      { kind: 'set', col: 'movements', id: `${id}-m`, data: { ...s, productId: sale.productId, type: 'sale', qty, refId: sale.id, note: sale.customer } },
      { kind: 'inc', col: 'meta', id: 'stock', path: ['stock', sale.productId], by: -qty },
      ...stockAgg(s.at, 'sold', sale.productId, qty),
    ];
  };

  const addStock = useCallback<StoreApi['addStock']>(
    async (i) => {
      const s = stamp();
      const out = i.kind === 'rejection';
      if (out && i.qty > stockNow(i.productId)) throw noStock(i.productId);
      const forMember = i.forUid ? dataRef.current.members.find((m) => m.id === i.forUid) : undefined;
      const mid = newId();
      await commit([
        {
          kind: 'set',
          col: 'movements',
          id: mid,
          data: {
            ...s,
            productId: i.productId,
            type: i.kind,
            qty: i.qty,
            half: halfOf(new Date(s.at), meta?.halfCutoffHour),
            forUid: i.kind === 'production' ? (forMember?.id ?? s.byUid) : undefined,
            forName: i.kind === 'production' ? (forMember?.name ?? s.byName) : undefined,
            reason: out ? (i.reason ?? 'other') : undefined,
            note: i.note?.trim() || undefined,
            machineId: i.kind === 'production' ? i.machine?.id : undefined,
            machineName: i.kind === 'production' ? i.machine?.name : undefined,
            // an approver's own entry needs no second look
            approval: i.kind === 'production' ? (can('approve') || can('apProduction') ? 'approved' : 'pending') : undefined,
          },
        },
        { kind: 'inc', col: 'meta', id: 'stock', path: ['stock', i.productId], by: out ? -i.qty : i.qty },
        ...stockAgg(s.at, i.kind === 'production' ? 'produced' : out ? 'rejected' : 'added', i.productId, i.qty),
        ...(i.extra ? i.extra(mid, s) : []),
      ]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stamp, commit, meta],
  );

  const addSale = useCallback<StoreApi['addSale']>(
    async (i) => {
      if (i.deliverNow > i.qty) throw new AppError('qty', 'ऑर्डर से ज़्यादा नहीं भेज सकते · Cannot load more than ordered');
      // without sales approval the sale waits and nothing leaves yet
      const saleOk = can('approve') || can('apSales');
      if (!saleOk) i = { ...i, deliverNow: 0 };
      if (i.deliverNow > (await sellable(i.productId))) throw noStock(i.productId);
      const s = stamp();
      const name = i.customer.trim();
      const cid = customerId(name);
      const saleId = newId();
      const goodsTotal = computeTotal(i.productId, i.qty, i.rate);
      const deliveryFee = Math.max(0, Math.round(i.deliveryFee));
      const total = goodsTotal + deliveryFee;
      const received = Math.min(Math.max(0, i.received), total);
      const sale = { id: saleId, customerId: cid, customer: name, productId: i.productId };
      const ops: Op[] = [
        {
          kind: 'set',
          col: 'sales',
          id: saleId,
          data: {
            ...s, customerId: cid, customer: name, productId: i.productId, qty: i.qty, rate: i.rate,
            goodsTotal, deliveryFee, total, received, deliveredQty: i.deliverNow,
            vehicle: i.vehicle, trips: i.trips, status: statusFor(i.qty, i.deliverNow), ...driverInfo(i.driverId),
            approval: saleOk ? 'approved' : 'pending',
            updatedAt: SERVER_TIME,
          },
        },
        ...(i.deliverNow > 0 ? deliveryOps(s, sale, i.deliverNow, i.vehicle, i.trips, i.driverId) : []),
        {
          kind: 'set',
          col: 'customers',
          id: cid,
          data: { name, nameLower: name.toLowerCase(), lastAt: s.at, phone: i.phone?.trim() || undefined, address: i.address?.trim().slice(0, 50) || undefined },
          merge: true,
        },
        { kind: 'inc', col: 'customers', id: cid, path: ['sold'], by: total },
        { kind: 'inc', col: 'customers', id: cid, path: ['due'], by: total - received },
        { kind: 'inc', col: 'meta', id: 'money', path: ['sold'], by: total },
        ...moneyAgg(s.at, 'sales', total),
        ...moneyAgg(s.at, 'fees', deliveryFee),
        ...(i.extra ?? []),
      ];
      if (received > 0) {
        ops.push(
          { kind: 'set', col: 'payments', id: `${saleId}-p`, data: { ...s, customerId: cid, customer: name, amount: received, mode: 'cash', saleId, receivedBy: s.byUid, receivedByName: s.byName } },
          { kind: 'inc', col: 'customers', id: cid, path: ['paid'], by: received },
          { kind: 'inc', col: 'meta', id: 'money', path: ['paid'], by: received },
          ...moneyAgg(s.at, 'received', received),
        );
      }
      await commit(ops);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stamp, commit],
  );

  const addDelivery = useCallback<StoreApi['addDelivery']>(
    async (i) => {
      const sale = dataRef.current.sales.find((x) => x.id === i.saleId) ?? ((await backend.getDoc('sales', i.saleId)) as unknown as Sale | null);
      if (!sale) throw new AppError('not-found', 'ऑर्डर नहीं मिला · Order not found');
      if (sale.approval === 'pending') throw new AppError('approval', 'यह बिक्री मंज़ूरी के लिए है · This sale is under approval: goods leave after approval');
      const done = deliveredOf(sale);
      const left = sale.qty - done;
      if (i.qty <= 0) throw new AppError('qty', 'मात्रा लिखें · Enter a quantity');
      if (i.qty > left) throw new AppError('qty', `सिर्फ़ ${left} बाकी · Only ${left} left on this order`);
      if (i.qty > (await sellable(sale.productId))) throw noStock(sale.productId);
      const s = stamp();
      const nowDelivered = done + i.qty;
      await commit([
        ...deliveryOps(s, sale, i.qty, i.vehicle, i.trips, i.driverId),
        // auto-complete: status becomes "delivered" once the ordered quantity has gone out
        { kind: 'update', col: 'sales', id: sale.id, data: { deliveredQty: nowDelivered, status: statusFor(sale.qty, nowDelivered), statusAt: s.at, statusBy: s.byUid, updatedAt: SERVER_TIME } },
        ...(i.extra ?? []),
      ]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stamp, commit],
  );

  const addPayment = useCallback<StoreApi['addPayment']>(
    async (i) => {
      const s = stamp();
      const name = i.customer.trim();
      const cid = customerId(name);
      const pid = newId();
      const d = i.details ?? {};
      const clean = (t?: string, n = 80) => t?.trim().slice(0, n) || undefined;
      const chk = await checkPayment({ customer: name, amount: i.amount, mode: i.mode, details: d });
      await commit([
        ...chk.ops(s, pid),
        ...(d.proof ? [{ kind: 'set' as const, col: 'paymentProofs', id: pid, data: { data: d.proof, at: s.at, byUid: s.byUid } }] : []),
        {
          kind: 'set',
          col: 'payments',
          id: pid,
          data: { ...s, customerId: cid, customer: name, amount: i.amount, mode: i.mode, paidOn: clean(d.paidOn, 20), ref: clean(d.ref, 40), bank: clean(d.bank, 40), note: clean(d.note, 200), proofId: d.proof ? pid : undefined, receivedBy: i.mode === 'cash' ? d.receivedBy || s.byUid : undefined, receivedByName: i.mode === 'cash' ? clean(d.receivedByName, 60) || s.byName : undefined, ...chk.fields },
        },
        { kind: 'set', col: 'customers', id: cid, data: { name, nameLower: name.toLowerCase(), lastAt: s.at }, merge: true },
        { kind: 'inc', col: 'customers', id: cid, path: ['paid'], by: i.amount },
        { kind: 'inc', col: 'customers', id: cid, path: ['due'], by: -i.amount },
        { kind: 'inc', col: 'meta', id: 'money', path: ['paid'], by: i.amount },
        ...moneyAgg(s.at, 'received', i.amount),
      ]);
    },
    [stamp, commit],
  );

  const addExpense = useCallback<StoreApi['addExpense']>(
    async (i) => {
      const s = stamp();
      await commit([
        { kind: 'set', col: 'expenses', id: newId(), data: { ...s, category: i.category, amount: i.amount, paidBy: i.paidBy, paidByName: i.paidBy === 'other' ? i.paidByName?.trim().slice(0, 60) || undefined : undefined, note: i.note?.trim() || undefined } },
        // only partners' spending is owed back to them; someone else's is just recorded
        ...(i.paidBy !== 'other' ? [{ kind: 'inc' as const, col: 'meta', id: 'partnerTotals', path: ['partners', i.paidBy, 'spent'], by: i.amount }] : []),
        ...moneyAgg(s.at, 'expense', i.amount),
      ]);
    },
    [stamp, commit],
  );

  const addCashDeposit = useCallback<StoreApi['addCashDeposit']>(
    async (i) => {
      const s = stamp();
      const id = newId();
      const clean = (t?: string, n = 80) => t?.trim().slice(0, n) || undefined;
      await commit([
        ...(i.proof ? [{ kind: 'set' as const, col: 'paymentProofs', id, data: { data: i.proof, at: s.at, byUid: s.byUid } }] : []),
        { kind: 'set', col: 'cashDeposits', id, data: { ...s, amount: i.amount, fromUid: i.fromUid || undefined, fromName: clean(i.fromName, 60) ?? s.byName, bank: clean(i.bank, 40), ref: clean(i.ref, 40), paidOn: clean(i.paidOn, 20), note: clean(i.note, 200), proofId: i.proof ? id : undefined } },
      ]);
    },
    [stamp, commit],
  );

  const settlePartner = useCallback<StoreApi['settlePartner']>(
    async (partnerId, amount) => {
      await commit([
        { kind: 'set', col: 'repayments', id: newId(), data: { ...stamp(), partnerId, amount } },
        { kind: 'inc', col: 'meta', id: 'partnerTotals', path: ['partners', partnerId, 'returned'], by: amount },
      ]);
    },
    [stamp, commit],
  );

  const renamePartner = useCallback<StoreApi['renamePartner']>(
    (partnerId, nameHi) => commit([{ kind: 'update', col: 'partners', id: partnerId, data: { nameHi: nameHi.trim() } }]),
    [commit],
  );

  const setPrices = useCallback<StoreApi['setPrices']>(
    (p) => commit([{ kind: 'set', col: 'meta', id: 'prices', data: { prices: p.prices, deliveryFee: p.deliveryFee ?? 0 } }]),
    [commit],
  );

  const saveDriver = useCallback<StoreApi['saveDriver']>(
    (d) =>
      commit([
        {
          kind: 'set',
          col: 'drivers',
          id: d.id ?? newId(),
          data: { name: d.name.trim(), phone: d.phone.replace(/[^\d+]/g, ''), vehicleNo: d.vehicleNo?.trim().toUpperCase() || undefined, active: d.active },
          merge: true,
        },
      ]),
    [commit],
  );

  const saveCustomer = useCallback<StoreApi['saveCustomer']>(
    (id, c) =>
      commit([{ kind: 'set', col: 'customers', id, data: { phone: c.phone?.replace(/[^\d+]/g, '') || undefined, address: c.address?.trim().slice(0, 50) || undefined }, merge: true }]),
    [commit],
  );

  const findCustomers = useCallback<StoreApi['findCustomers']>(async (raw) => {
    const q = raw.trim().toLowerCase();
    const opts: QueryOpts = { limit: 10 };
    if (!q) return asList<Customer>(await backend.query('customers', [], { orderBy: 'lastAt', desc: true, limit: 10 }));
    // GSTIN (2 digits + 5 letters …), phone (digits), else the name
    const gst = /^\d{2}[a-z]{3}/.test(q);
    const field = gst ? 'gstin' : /^[\d+]/.test(q) ? 'phone' : 'nameLower';
    const v = gst ? q.toUpperCase() : q;
    if (gst) return asList<Customer>(await backend.query('customers', [{ field, op: '>=', value: v }, { field, op: '<', value: `${v}\uf8ff` }], { ...opts, orderBy: field }));
    return asList<Customer>(
      await backend.query('customers', [{ field, op: '>=', value: q }, { field, op: '<', value: `${q}` }], { ...opts, orderBy: field }),
    );
  }, []);

  const ledger = useCallback<StoreApi['ledger']>(
    async (cid) => {
      const w: Where[] = [{ field: 'customerId', op: '==', value: cid }];
      const [sales, payments] = await Promise.all([backend.query('sales', w), backend.query('payments', w)]);
      const keep = <T extends { at: string }>(l: T[]) => l.filter((x) => x.at >= startISO);
      return { sales: keep(asList<Sale>(sales)).filter((x) => x.approval !== 'rejected'), payments: keep(asList<Payment>(payments)) };
    },
    [startISO],
  );

  const range = useCallback<StoreApi['range']>(
    async (fromISO, toISO, limit = 50) => {
      const from = fromISO > startISO ? fromISO : startISO;
      const w: Where[] = [
        { field: 'at', op: '>=', value: from },
        { field: 'at', op: '<', value: toISO },
      ];
      const o: QueryOpts = { orderBy: 'at', desc: true, limit };
      const get = async <T,>(col: string, allowed: boolean) => (allowed ? asList<T>(await backend.query(col, w, o)) : []);
      const [movements, sales, payments, expenses] = await Promise.all([
        get<Movement>('movements', true),
        get<Sale>('sales', seeSales),
        get<Payment>('payments', seeSales),
        get<Expense>('expenses', seeExpenses),
      ]);
      return { movements, sales, payments, expenses };
    },
    [startISO, seeSales, seeExpenses],
  );

  const series = useCallback<StoreApi['series']>(
    async (kind, grain) => {
      const now = new Date();
      const monthly = grain === 'monthly' || grain === 'yearly';
      const col = `${kind}${monthly ? 'Months' : 'Days'}`;
      const from = new Date(now);
      if (grain === 'daily') from.setDate(now.getDate() - 13);
      else if (grain === 'last30') from.setDate(now.getDate() - 29);
      else if (grain === 'weekly') from.setDate(now.getDate() - 7 * 12 + 1);
      else if (grain === 'monthly') from.setMonth(now.getMonth() - 11, 1);
      else from.setFullYear(now.getFullYear() - 4, 0, 1);
      const pad = (n: number) => String(n).padStart(2, '0');
      let key = monthly ? `${from.getFullYear()}-${pad(from.getMonth() + 1)}` : `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`;
      const startKey = monthly ? startDay.slice(0, 7) : startDay;
      if (startKey > key) key = startKey;
      const docs = await backend.query(col, [{ field: 'day', op: '>=', value: key }], { orderBy: 'day' });
      return docs as unknown as (StockBucket | MoneyBucket)[];
    },
    [startDay],
  );

  const saveMember = useCallback<StoreApi['saveMember']>(
    (uid, m) =>
      commit([{ kind: 'update', col: 'users', id: uid, data: { name: m.name.trim(), group: m.group, perms: m.perms, role: m.role, status: m.status ?? 'active' } }]),
    [commit],
  );

  const createPinMember = useCallback<StoreApi['createPinMember']>(
    async (username, pin, m) => {
      const uid = await backend.createPinLogin(username, pin);
      await commit([
        {
          kind: 'set',
          col: 'users',
          id: uid,
          data: { name: m.name.trim(), username, role: m.role, group: m.group, perms: m.perms, status: 'active', provider: 'pin', createdAt: SERVER_TIME },
        },
      ]);
    },
    [commit],
  );

  const saveMyProfile = useCallback<StoreApi['saveMyProfile']>(
    async (p, name, photo) => {
      if (!info) return;
      const me: Record<string, unknown> = { name: name.trim() };
      if (photo !== undefined) me.photo = photo ?? '';
      await commit([
        { kind: 'set', col: 'profiles', id: info.uid, data: { ...p }, merge: true },
        { kind: 'update', col: 'users', id: info.uid, data: me },
      ]);
    },
    [commit, info],
  );

  const loadProfile = useCallback<StoreApi['loadProfile']>(
    async (uid) => (await backend.getDoc('profiles', uid)) as unknown as Profile | null,
    [],
  );

  // the start date belongs to the live data (meta/app is shared), so it always recounts live
  const setDataStart = useCallback<StoreApi['setDataStart']>(async (day) => {
    await rebuildAll(day, liveBackend);
    await liveBackend.commit([{ kind: 'update', col: 'meta', id: 'app', data: { dataStartDate: day } }]);
  }, []);

  // test copy: create its starting point the first time an admin opens it
  useEffect(() => {
    if (env !== 'test' || !isAdmin) return;
    seedTest(startDay).then(() => (live ? setTick((t) => t + 1) : syncRef.current())).catch((e) => setSyncError(e instanceof AppError ? e.message : 'टेस्ट डेटा नहीं बना · Could not create test data'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [env, isAdmin]);

  const saveProduct = useCallback<StoreApi['saveProduct']>(
    async (p, photo) => {
      const prod: Product = { ...p, nameHi: p.nameHi.trim(), nameEn: p.nameEn.trim(), note: p.note.trim() };
      if (photo) prod.photoId = await savePhoto(photo);
      else if (photo === null) delete prod.photoId;
      const list = (dataRef.current.catalog ?? BUILTIN_PRODUCTS).slice();
      const at = list.findIndex((x) => x.id === prod.id);
      const isNew = at < 0;
      if (isNew) list.push(prod);
      else list[at] = prod;
      const clean = JSON.parse(JSON.stringify(list)) as Product[]; // no undefined fields for Firestore
      const groups = savedGroups(clean, dataRef.current.groups);
      const ops: Op[] = [{ kind: 'set', col: 'meta', id: 'catalog', data: { products: clean, groups, updatedAt: SERVER_TIME } }];
      // a new colour takes its batch's rate (the rate of the other colours in it), else its own
      if (isNew && dataRef.current.prices.prices[prod.id] === undefined) {
        const rate = batchRate(dataRef.current.prices.prices, prod, clean) || prod.defaultRate;
        if (rate > 0) ops.push({ kind: 'set', col: 'meta', id: 'prices', data: { prices: { [prod.id]: rate } }, merge: true });
      }
      await backend.commit(ops);
      setCatalog(clean, groups);
      setData((d) => ({ ...d, catalog: clean, groups }));
    },
    [],
  );

  const saveGroup = useCallback<StoreApi['saveGroup']>(async (g, opts) => {
    const cur = dataRef.current;
    const list = (cur.catalog ?? BUILTIN_PRODUCTS).map((p) => ({ ...p }));
    const all = savedGroups(list, cur.groups);
    const at = all.findIndex((x) => x.id === g.id);
    if (at < 0) all.push(g);
    else all[at] = g;
    // exactly one standard batch
    if (!g.batches.some((b) => b.standard) && g.batches[0]) g.batches[0].standard = true;
    const std = g.batches.find((b) => b.standard)!;
    const known = new Set(g.batches.map((b) => b.id));
    const prices: Record<string, number> = {};
    for (const p of list) {
      if (resolveGroups([p], all).byProduct.get(p.id) !== g.id) continue;
      p.groupId = g.id;
      const moved = opts?.members?.[p.id];
      p.batchId = moved && known.has(moved) ? moved : p.batchId && known.has(p.batchId) ? p.batchId : std.id;
      const r = opts?.rates?.[p.batchId];
      if (r !== undefined && r >= 0) {
        prices[p.id] = r;
        p.defaultRate = r;
      }
    }
    const clean = JSON.parse(JSON.stringify(list)) as Product[];
    const groups = JSON.parse(JSON.stringify(all)) as ProductGroup[];
    const ops: Op[] = [{ kind: 'set', col: 'meta', id: 'catalog', data: { products: clean, groups, updatedAt: SERVER_TIME } }];
    if (Object.keys(prices).length) ops.push({ kind: 'set', col: 'meta', id: 'prices', data: { prices }, merge: true });
    await backend.commit(ops);
    setCatalog(clean, groups);
    setData((d) => ({ ...d, catalog: clean, groups, prices: { ...d.prices, prices: { ...d.prices.prices, ...prices } } }));
  }, []);


  const resetData = useCallback<StoreApi['resetData']>(
    async (groups) => {
      const out = await runReset(groups, startDay, { uid: info?.uid ?? '', name: member?.name ?? '' });
      // drop this phone's saved lists and fetch again
      syncMarks.current = {};
      if (cacheKey) await AsyncStorage.removeItem(cacheKey).catch(() => {});
      const fresh = { ...dataRef.current, movements: [], sales: [], deliveries: [], payments: [], expenses: [], repayments: [], customers: [], resetAt: undefined };
      dataRef.current = fresh;
      setData(fresh);
      if (live) setTick((t) => t + 1);
      else await sync();
      return out;
    },
    [startDay, info, member, cacheKey, live, sync],
  );

  const rebuildTotals = useCallback(() => rebuildAll(startDay), [startDay]);

  const api = useMemo<StoreApi>(
    () => ({
      data,
      ready,
      windowStart,
      startISO,
      pending,
      syncError,
      clearSyncError: () => setSyncError(''),
      refresh: async () => (live ? setTick((t) => t + 1) : sync()),
      lastSync,
      syncing: busy,
      live,
      setLive,
      addStock,
      addSale,
      addDelivery,
      addPayment,
      addCashDeposit,
      addExpense,
      settlePartner,
      renamePartner,
      setPrices,
      saveDriver,
      saveCustomer,
      findCustomers,
      ledger,
      range,
      series,
      saveMember,
      createPinMember,
      saveMyProfile,
      loadProfile,
      setDataStart: isAdmin ? setDataStart : async () => {},
      rebuildTotals: isAdmin ? rebuildTotals : async () => {},
      env,
      saveProduct,
      saveGroup,
      resetData,
    }),
    [env, saveProduct, resetData, data, ready, windowStart, startISO, pending, syncError, live, setLive, lastSync, busy, sync, addStock, addSale, addDelivery, addPayment, addCashDeposit, addExpense, settlePartner, renamePartner, setPrices, saveDriver, saveCustomer, findCustomers, ledger, range, series, saveMember, createPinMember, saveMyProfile, loadProfile, isAdmin, setDataStart, rebuildTotals, saveGroup],
  );

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}

/** Current time, refreshed every minute so "today" and the greeting roll over. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export const productLabel = (id: ProductId) => productById(id).nameHi;
