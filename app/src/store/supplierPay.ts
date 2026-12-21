// Money paid to raw-material suppliers (at the company's cost). A payment can be saved before its proof:
// it stays "proof pending" until someone adds the slip photo. Balance per supplier = delivered − paid.
// Firestore: supplierPayments/{id}; the slip photo is paymentProofs/{id}.
import { useCallback, useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { bumpMaterials, Purchase, useBump } from './materials';
import { AppError } from '../lib/backend/types';
import { flagOp } from './flags';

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
      // the same UTR / reference used before (customer or supplier, any date) waits for Finance with a flag
      const ref = clean(p.ref, 40);
      let dup = '';
      if (ref && p.mode !== 'cash') {
        const [c, sp] = await Promise.all([
          backend.query('payments', [{ field: 'ref', op: '==', value: ref }], { limit: 3 }).catch(() => []),
          backend.query('supplierPayments', [{ field: 'ref', op: '==', value: ref }], { limit: 3 }).catch(() => []),
        ]);
        const hit = (c as unknown as { customer: string; amount: number; reversed?: boolean }[]).find((x) => !x.reversed);
        const hitS = (sp as unknown as { supplier: string; amount: number }[])[0];
        if (hit || hitS) {
          dup = hit ? `${hit.customer} ₹${hit.amount}` : `supplier ${hitS.supplier} ₹${hitS.amount}`;
          const rules = await backend.getDoc('settings', 'production').catch(() => null);
          if (rules?.blockDupUtr === true) throw new AppError('ref', `यह UTR पहले इस्तेमाल हो चुका (${dup}) · This reference was already used (${dup})`);
        }
      }
      const st = { at, byUid: info?.uid ?? '', byName: member?.name ?? '', via: { channel: 'app', label: member?.name ?? 'App' }, createdAt: SERVER_TIME };
      await backend.commit([
        ...(dup ? [flagOp(st, 'dupUtr', `${p.supplier.trim()} ₹${p.amount}: reference ${ref} already used (${dup})`, { col: 'supplierPayments', id })] : []),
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
            approval: approver && !dup ? 'approved' : 'pending',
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
