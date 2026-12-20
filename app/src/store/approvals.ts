// Everything waiting for an approver: production entries, order cancel requests, cash spending.
// Nothing changes until an approver acts; pending items simply stay pending.
import { useCallback, useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import { stockAgg } from './aggregates';
import { useAuth } from './auth';
import { CashUse } from './cash';
import { bumpMaterials, useBump } from './materials';
import { Order } from './orders';
import { useStore } from './store';
import { Movement } from './types';

export interface Pending {
  production: Movement[];
  cancels: Order[];
  cash: CashUse[];
}

export function useApprovals(enabled: boolean) {
  const bump = useBump();
  const { lastSync } = useStore();
  const { member } = useAuth();
  const [got, setGot] = useState<Pending | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    Promise.all([
      backend.query('movements', [{ field: 'approval', op: '==' as const, value: 'pending' }]).catch(() => []),
      backend.query('orders', [{ field: 'status', op: '==' as const, value: 'open' }], { limit: 300 }).catch(() => []),
      backend.query('cashUses', [{ field: 'status', op: '==' as const, value: 'pending' }]).catch(() => []),
    ]).then(
      ([m, o, c]) =>
        alive &&
        setGot({
          production: (m as unknown as Movement[]).sort((a, b) => a.at.localeCompare(b.at)),
          cancels: (o as unknown as Order[]).filter((x) => x.cancelRequest).sort((a, b) => (a.cancelRequest!.at ?? '').localeCompare(b.cancelRequest!.at ?? '')),
          cash: (c as unknown as CashUse[]).sort((a, b) => a.at.localeCompare(b.at)),
        }),
    );
    return () => {
      alive = false;
    };
  }, [bump, lastSync, enabled]);

  const by = member?.name ?? '';
  /** approve, or turn down: a turned-down entry comes back out of stock and the day's produced total */
  const decideProduction = useCallback(
    async (m: Movement, ok: boolean) => {
      await backend.commit([
        { kind: 'update', col: 'movements', id: m.id, data: { approval: ok ? 'approved' : 'rejected', approvedBy: by, approvedAt: new Date().toISOString() } },
        ...(ok ? [] : [{ kind: 'inc' as const, col: 'meta', id: 'stock', path: ['stock', m.productId], by: -m.qty }, ...stockAgg(m.at, 'produced', m.productId, -m.qty)]),
      ]);
      bumpMaterials();
    },
    [by],
  );
  const decideCash = useCallback(
    async (u: CashUse, ok: boolean) => {
      await backend.commit([{ kind: 'update', col: 'cashUses', id: u.id, data: { status: ok ? 'approved' : 'rejected', decidedByName: by, decidedAt: new Date().toISOString() } }]);
      bumpMaterials();
    },
    [by],
  );
  const count = got ? got.production.length + got.cancels.length + got.cash.length : 0;
  return { pending: got, count, decideProduction, decideCash };
}
