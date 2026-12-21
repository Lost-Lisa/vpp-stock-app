// Everything waiting for an approver. Each kind has its own approver permission (or "All approvals"):
// production, orders (new / cancel), sales (bills before goods leave), amounts (cash spending),
// stock orders (raw material purchases, supplier payments) and trials (bookings, invoices).
// Nothing changes until an approver acts; the lists refresh by themselves every 20 s and when the app is shown again.
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { backend, SERVER_TIME } from '../lib/backend';
import { ProdUse, prodUseEditOps } from './recipes';
import { stockAgg } from './aggregates';
import { useAuth } from './auth';
import { Invoice } from './billing';
import { CashUse } from './cash';
import { bumpMaterials, Purchase, useBump } from './materials';
import { Order } from './orders';
import { SupplierPayment } from './supplierPay';
import { Trial, TrialInvoice } from './trials';
import { Movement, Payment } from './types';
import { JobOrder } from './jobs';

import { pendingProduction as pendingOf } from './pending';

export { pendingProduction } from './pending';

export type ApKind = 'apProduction' | 'apOrders' | 'apSales' | 'apAmount' | 'apStock' | 'apTrials';
export const AP_KINDS: ApKind[] = ['apProduction', 'apOrders', 'apSales', 'apAmount', 'apStock', 'apTrials'];

/** Whether the signed-in user may approve this kind (admin and "All approvals" may approve everything). */
export function useCanApprove() {
  const { can, isAdmin } = useAuth();
  return useCallback((k: ApKind) => isAdmin || can('approve') || can(k), [can, isAdmin]);
}

export interface Pending {
  production: Movement[];
  newOrders: Order[];
  cancels: Order[];
  sales: Invoice[];
  cash: CashUse[];
  purchases: Purchase[];
  supplierPays: SupplierPayment[];
  trials: Trial[];
  trialInvoices: TrialInvoice[];
  jobOrders: JobOrder[];
  payments: Payment[];
}

const waiting = (col: string, field = 'approval') => backend.query(col, [{ field, op: '==' as const, value: 'pending' }]).catch(() => []);
const byAt = <T extends { at: string }>(l: T[]) => l.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));

export function useApprovals(enabled: boolean) {
  const bump = useBump();
  const ok = useCanApprove();
  const { member, info } = useAuth();
  const [tick, setTick] = useState(0);
  const [got, setGot] = useState<Pending | undefined>(undefined);

  // live enough: poll every 20 s, and again whenever the app comes back to the front
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setTick((n) => n + 1), 20000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setTick((n) => n + 1));
    const onFocus = () => setTick((n) => n + 1);
    if (typeof window !== 'undefined') window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(t);
      sub.remove();
      if (typeof window !== 'undefined') window.removeEventListener('focus', onFocus);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const none = Promise.resolve([] as unknown[]);
    Promise.all([
      ok('apProduction') ? waiting('movements') : none,
      ok('apOrders') ? backend.query('orders', [{ field: 'status', op: '==' as const, value: 'open' }], { limit: 300 }).catch(() => []) : none,
      ok('apSales') ? waiting('invoices') : none,
      ok('apAmount') ? waiting('cashUses', 'status') : none,
      ok('apStock') ? waiting('purchases') : none,
      ok('apStock') ? waiting('supplierPayments') : none,
      ok('apTrials') ? waiting('trials') : none,
      ok('apTrials') ? waiting('trialInvoices') : none,
      ok('apAmount') ? waiting('payments') : none,
      ok('apTrials') ? waiting('jobOrders') : none,
    ]).then(([m, o, inv, c, pu, sp, tr, ti, pay, jo]) => {
      if (!alive) return;
      const orders = o as unknown as Order[];
      setGot({
        production: byAt((m as unknown as Movement[]).filter((x) => x.type === 'production')),
        newOrders: byAt(orders.filter((x) => x.approval === 'pending')),
        cancels: orders.filter((x) => x.cancelRequest).sort((a, b) => (a.cancelRequest!.at ?? '').localeCompare(b.cancelRequest!.at ?? '')),
        sales: byAt(inv as unknown as Invoice[]),
        cash: byAt(c as unknown as CashUse[]),
        purchases: byAt(pu as unknown as Purchase[]),
        supplierPays: byAt(sp as unknown as SupplierPayment[]),
        trials: byAt((tr as unknown as Trial[]).filter((x) => x.status !== 'cancelled')),
        trialInvoices: byAt(ti as unknown as TrialInvoice[]),
        jobOrders: byAt(jo as unknown as JobOrder[]),
        payments: byAt((pay as unknown as Payment[]).filter((x) => !x.reversed)),
      });
    });
    return () => {
      alive = false;
    };
  }, [bump, tick, enabled, ok]);

  const by = member?.name ?? '';
  const mark = (ok2: boolean) => ({ approval: ok2 ? 'approved' : 'rejected', approvedBy: by, approvedAt: new Date().toISOString() });
  /** approve, or turn down: a turned-down entry comes back out of stock and the day's produced total */
  const decideProduction = useCallback(
    async (m: Movement, yes: boolean) => {
      // turned down: the pieces come off stock and the raw material it used goes back
      const use = yes ? null : ((await backend.getDoc('prodUse', m.id).catch(() => null)) as unknown as ProdUse | null);
      const stamp = { at: new Date().toISOString(), byUid: info?.uid ?? '', byName: by, via: { channel: 'app', label: by || 'App' }, createdAt: SERVER_TIME };
      const back = use && !use.reversed && use.lines?.length ? prodUseEditOps(stamp, { ...use, id: m.id }, [], by, [], (_h, e) => e, true) : [];
      await backend.commit([
        { kind: 'update', col: 'movements', id: m.id, data: mark(yes) },
        ...(yes ? [] : [{ kind: 'inc' as const, col: 'meta', id: 'stock', path: ['stock', m.productId], by: -m.qty }, ...stockAgg(m.at, 'produced', m.productId, -m.qty)]),
        ...back,
      ]);
      bumpMaterials();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [by],
  );
  const decideCash = useCallback(
    async (u: CashUse, yes: boolean) => {
      await backend.commit([{ kind: 'update', col: 'cashUses', id: u.id, data: { status: yes ? 'approved' : 'rejected', decidedByName: by, decidedAt: new Date().toISOString() } }]);
      bumpMaterials();
    },
    [by],
  );
  /** a turned-down purchase is cancelled (never ordered) */
  const decidePurchase = useCallback(
    async (p: Purchase, yes: boolean) => {
      await backend.commit([{ kind: 'update', col: 'purchases', id: p.id, data: { ...mark(yes), ...(yes ? {} : { status: 'cancelled' }) } }]);
      bumpMaterials();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [by],
  );
  const decideSupplierPay = useCallback(
    async (p: SupplierPayment, yes: boolean) => {
      await backend.commit([{ kind: 'update', col: 'supplierPayments', id: p.id, data: mark(yes) }]);
      bumpMaterials();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [by],
  );

  const count = got ? Object.values(got).reduce((s, l) => s + l.length, 0) : 0;
  return { pending: got, count, decideProduction, decideCash, decidePurchase, decideSupplierPay };
}

/** Production still under approval per product, refreshed with the data (stock page "under approval"). */
export function usePendingProduction() {
  const bump = useBump();
  const [m, setM] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    void pendingOf().then((x) => alive && setM(x));
    const t = setInterval(() => void pendingOf().then((x) => alive && setM(x)), 30000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [bump]);
  return m;
}
