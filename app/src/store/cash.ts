// Cash in hand per person: cash payments they received − cash they deposited to the firm − cash they spent
// with a manager's approval. Spending is asked for (cashUses, status pending) and a manager approves or rejects it.
import { useCallback, useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { bumpMaterials, useBump, useStamp } from './materials';
import { useStore } from './store';
import { CashDeposit, Payment } from './types';

export type CashUseStatus = 'pending' | 'approved' | 'rejected';
export const CASH_PURPOSES = [
  { id: 'expense', hi: 'फ़ैक्ट्री ख़र्च', en: 'Factory expense' },
  { id: 'diesel', hi: 'डीज़ल / भाड़ा', en: 'Diesel / transport' },
  { id: 'material', hi: 'माल ख़रीदा', en: 'Bought material' },
  { id: 'salary', hi: 'मज़दूरी / एडवांस', en: 'Wages / advance' },
  { id: 'other', hi: 'अन्य', en: 'Other' },
] as const;

export interface CashUse {
  id: string;
  at: string;
  byUid: string;
  byName: string;
  /** whose cash it was */
  holderUid: string;
  holderName: string;
  amount: number;
  purpose: string;
  note?: string;
  proofId?: string;
  status: CashUseStatus;
  decidedByName?: string;
  decidedAt?: string;
}

export interface Holder {
  uid: string;
  name: string;
  received: number;
  deposited: number;
  spent: number;
  pending: number;
  /** cash still with this person */
  inHand: number;
}

export function useCash() {
  const bump = useBump();
  const stamp = useStamp();
  const { member } = useAuth();
  const { lastSync } = useStore();
  const [got, setGot] = useState<{ pays: Payment[]; deps: CashDeposit[]; uses: CashUse[] } | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    Promise.all([
      backend.query('payments', [{ field: 'mode', op: '==' as const, value: 'cash' }]).catch(() => []),
      backend.query('cashDeposits', []).catch(() => []),
      backend.query('cashUses', []).catch(() => []),
    ]).then(([p, d, u]) => alive && setGot({ pays: p as unknown as Payment[], deps: d as unknown as CashDeposit[], uses: u as unknown as CashUse[] }));
    return () => {
      alive = false;
    };
  }, [bump, lastSync]);

  const holders: Holder[] = (() => {
    if (!got) return [];
    const m = new Map<string, Holder>();
    const h = (uid: string, name: string) => {
      if (!m.has(uid)) m.set(uid, { uid, name, received: 0, deposited: 0, spent: 0, pending: 0, inHand: 0 });
      const x = m.get(uid)!;
      if (name && !x.name) x.name = name;
      return x;
    };
    for (const p of got.pays) h(p.receivedBy || p.byUid, p.receivedByName || p.byName).received += p.amount;
    for (const d of got.deps) h(d.fromUid || d.byUid, d.fromName || d.byName).deposited += d.amount;
    for (const u of got.uses) {
      if (u.status === 'approved') h(u.holderUid, u.holderName).spent += u.amount;
      if (u.status === 'pending') h(u.holderUid, u.holderName).pending += u.amount;
    }
    for (const x of m.values()) x.inHand = x.received - x.deposited - x.spent;
    return [...m.values()].sort((a, b) => b.inHand - a.inHand);
  })();

  /** ask to count cash as spent; waits for a manager */
  const askUse = useCallback(
    async (i: { holderUid: string; holderName: string; amount: number; purpose: string; note?: string; proof?: string }) => {
      const s = stamp();
      const id = newId();
      await backend.commit([
        ...(i.proof ? [{ kind: 'set' as const, col: 'paymentProofs', id, data: { data: i.proof, at: s.at, byUid: s.byUid } }] : []),
        {
          kind: 'set',
          col: 'cashUses',
          id,
          data: { ...s, holderUid: i.holderUid, holderName: i.holderName.slice(0, 60), amount: Math.round(i.amount), purpose: i.purpose, note: i.note?.trim().slice(0, 200) || undefined, proofId: i.proof ? id : undefined, status: 'pending' },
        },
      ]);
      bumpMaterials();
    },
    [stamp],
  );
  const decide = useCallback(
    async (u: CashUse, status: 'approved' | 'rejected') => {
      await backend.commit([{ kind: 'update', col: 'cashUses', id: u.id, data: { status, decidedByName: member?.name ?? '', decidedAt: new Date().toISOString() } }]);
      bumpMaterials();
    },
    [member],
  );
  return { loaded: !!got, holders, deps: got?.deps ?? [], uses: got?.uses ?? [], pays: got?.pays ?? [], askUse, decide };
}
