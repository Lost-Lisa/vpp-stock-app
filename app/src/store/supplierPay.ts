// Money paid to raw-material suppliers (at the company's cost). A payment can be saved before its proof:
// it stays "proof pending" until someone adds the slip photo. Balance per supplier = delivered − paid.
// Firestore: supplierPayments/{id}; the slip photo is paymentProofs/{id}.
import { useCallback, useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { bumpMaterials, Purchase, useBump } from './materials';

export interface SupplierPayment {
  id: string;
  supplier: string;
  amount: number;
  mode: 'cash' | 'upi' | 'bank' | 'cheque';
  /** 'company' = from the firm's account; otherwise the person who paid */
  paidFrom: string;
  ref?: string;
  bank?: string;
  paidOn?: string;
  note?: string;
  proofId?: string;
  proofStatus: 'attached' | 'pending';
  /** missing = approved; a turned-down payment does not count against the supplier */
  approval?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  at: string;
  byName?: string;
}

export interface SupplierBalance {
  supplier: string;
  phone?: string;
  delivered: number;
  onOrder: number;
  paid: number;
  balance: number;
  pending: number;
}

export function useSupplierPayments(enabled: boolean) {
  const bump = useBump();
  const { info, member, can } = useAuth();
  const approver = can('approve') || can('apStock');
  const [d, setD] = useState<{ pays: SupplierPayment[]; buys: Purchase[] } | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    Promise.all([backend.query('supplierPayments', []), backend.query('purchases', [])])
      .then(([p, b]) => alive && setD({ pays: (p as unknown as SupplierPayment[]).sort((x, y) => y.at.localeCompare(x.at)), buys: b as unknown as Purchase[] }))
      .catch(() => alive && setD({ pays: [], buys: [] }));
    return () => {
      alive = false;
    };
  }, [enabled, bump]);

  const balances: SupplierBalance[] | undefined = d
    ? [...new Set([...d.buys.filter((b) => b.status !== 'cancelled').map((b) => b.supplier.trim()), ...d.pays.map((p) => p.supplier)])]
        .map((s) => {
          const mine = d.buys.filter((b) => b.supplier.trim() === s && b.status !== 'cancelled' && b.approval !== 'rejected');
          const delivered = mine.filter((b) => b.status === 'delivered').reduce((x, b) => x + b.total, 0);
          const onOrder = mine.filter((b) => b.status === 'ordered').reduce((x, b) => x + b.total, 0);
          const pays = d.pays.filter((p) => p.supplier === s && p.approval !== 'rejected');
          const paid = pays.reduce((x, p) => x + p.amount, 0);
          return { supplier: s, phone: mine.find((b) => b.supplierPhone)?.supplierPhone, delivered, onOrder, paid, balance: delivered - paid, pending: pays.filter((p) => p.proofStatus === 'pending').length };
        })
        .sort((a, b) => b.balance - a.balance)
    : undefined;

  const add = useCallback(
    async (p: Omit<SupplierPayment, 'id' | 'at' | 'byName' | 'proofId' | 'proofStatus'> & { proof?: string }) => {
      const id = newId();
      const at = new Date().toISOString();
      const clean = (t?: string, n = 80) => t?.trim().slice(0, n) || undefined;
      await backend.commit([
        ...(p.proof ? [{ kind: 'set' as const, col: 'paymentProofs', id, data: { data: p.proof, at, byUid: info?.uid ?? '' } }] : []),
        {
          kind: 'set',
          col: 'supplierPayments',
          id,
          data: {
            supplier: p.supplier.trim(),
            amount: p.amount,
            mode: p.mode,
            paidFrom: clean(p.paidFrom, 60) ?? 'company',
            ref: clean(p.ref, 40),
            bank: clean(p.bank, 40),
            paidOn: clean(p.paidOn, 20),
            note: clean(p.note, 200),
            proofId: p.proof ? id : undefined,
            proofStatus: p.proof ? 'attached' : 'pending',
            approval: approver ? 'approved' : 'pending',
            at,
            byUid: info?.uid ?? '',
            byName: member?.name ?? '',
            via: { channel: 'app', label: member?.name ?? 'App' },
            createdAt: SERVER_TIME,
          },
        },
      ]);
      bumpMaterials();
    },
    [info, member, approver],
  );

  /** add the slip photo to a payment saved without one */
  const attachProof = useCallback(
    async (pay: SupplierPayment, proof: string) => {
      await backend.commit([
        { kind: 'set', col: 'paymentProofs', id: pay.id, data: { data: proof, at: new Date().toISOString(), byUid: info?.uid ?? '' } },
        { kind: 'update', col: 'supplierPayments', id: pay.id, data: { proofId: pay.id, proofStatus: 'attached', updatedAt: SERVER_TIME } },
      ]);
      bumpMaterials();
    },
    [info],
  );

  return { pays: d?.pays, balances, add, attachProof };
}
