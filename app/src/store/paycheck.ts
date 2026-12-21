// UPI / bank payments are checked against their slip: amount, payer name and a reference number used before.
// A mismatch saves the payment as "waiting for Finance" with a flag; Finance approves it or reverses it.
// A reversal (bounced, failed, wrong entry) takes the money back off the customer in the same save.
import { useCallback } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { AppError, Op } from '../lib/backend/types';
import { slipIssues } from '../lib/ocr';
import { moneyAgg } from './aggregates';
import { useAuth } from './auth';
import { flagOp } from './flags';
import { bumpMaterials } from './materials';
import { Payment, PaymentDetails } from './types';

/**
 * Checks a non-cash payment (before the save). Returns extra fields for the payment and the flag ops to save with it.
 * Throws when the reference was already used and the admin switch "Block duplicate UTR" is on.
 */
export async function checkPayment(p: { customer: string; amount: number; mode: string; details?: PaymentDetails }) {
  const none = (): Op[] => [];
  if (p.mode === 'cash') return { fields: {}, ops: none };
  const d = p.details ?? {};
  const ref = d.ref?.trim().slice(0, 40);
  const issues = slipIssues(d.slip ? { ...d.slip, text: '' } : undefined, { amount: p.amount, names: [p.customer], ref });
  let dup = false;
  if (ref) {
    const same = ((await backend.query('payments', [{ field: 'ref', op: '==', value: ref }], { limit: 5 }).catch(() => [])) as unknown as Payment[]).filter((x) => !x.reversed);
    const supp = ((await backend.query('supplierPayments', [{ field: 'ref', op: '==', value: ref }], { limit: 5 }).catch(() => [])) as unknown as { supplier: string; amount: number }[]);
    if (same.length || supp.length) {
      const rules = await backend.getDoc('settings', 'production').catch(() => null);
      const where = same[0] ? `${same[0].customer} ₹${same[0].amount}` : `supplier ${supp[0].supplier} ₹${supp[0].amount}`;
      if (rules?.blockDupUtr === true) throw new AppError('ref', `यह UTR पहले इस्तेमाल हो चुका (${where}) · This reference was already used (${where})`);
      issues.push(`Reference ${ref} already used (${where})`);
      dup = true;
    }
  }
  if (!issues.length) return { fields: d.slip ? { slip: { amount: d.slip.amount ?? null, ref: d.slip.ref ?? null, payer: d.slip.payer ?? null } } : {}, ops: none };
  return {
    fields: { approval: 'pending', issues, ...(d.slip ? { slip: { amount: d.slip.amount ?? null, ref: d.slip.ref ?? null, payer: d.slip.payer ?? null } } : {}) },
    /** the flag, saved with the payment (stamp of that save, payment id) */
    ops: (stamp: Record<string, unknown>, pid: string): Op[] => [flagOp(stamp, dup ? 'dupUtr' : 'upiMismatch', `${p.customer} ₹${p.amount} ${p.mode.toUpperCase()}: ${issues.join('; ')}`, { col: 'payments', id: pid })],
  };
}

export function usePaymentDecisions() {
  const { member } = useAuth();
  const by = member?.name ?? '';
  /** anyone taking money: ask Finance to reverse a payment (bounced cheque, failed UPI, wrong entry) */
  const askReversal = useCallback(
    async (p: Payment, reason: string) => {
      await backend.commit([{ kind: 'update', col: 'payments', id: p.id, data: { approval: 'pending', reversalRequest: { by, at: new Date().toISOString(), reason: reason.trim().slice(0, 200) }, updatedAt: SERVER_TIME } }]);
      bumpMaterials();
    },
    [by],
  );
  /** Finance: approve (keep it) or reverse (the customer owes it again; the statement shows both lines) */
  const decide = useCallback(
    async (p: Payment, ok: boolean, reason?: string) => {
      const at = new Date().toISOString();
      const ops: Op[] = ok
        ? [{ kind: 'update', col: 'payments', id: p.id, data: { approval: 'approved', approvedBy: by, approvedAt: at, updatedAt: SERVER_TIME } }]
        : [
            { kind: 'update', col: 'payments', id: p.id, data: { approval: 'rejected', reversed: true, reversedBy: by, reversedAt: at, reversalReason: (reason || p.reversalRequest?.reason || (p.issues ?? []).join('; ') || 'reversed').slice(0, 200), updatedAt: SERVER_TIME } },
            { kind: 'inc', col: 'customers', id: p.customerId, path: ['paid'], by: -p.amount },
            { kind: 'inc', col: 'customers', id: p.customerId, path: ['due'], by: p.amount },
            { kind: 'inc', col: 'meta', id: 'money', path: ['paid'], by: -p.amount },
            ...moneyAgg(p.at, 'received', -p.amount),
          ];
      await backend.commit(ops);
      bumpMaterials();
    },
    [by],
  );
  return { askReversal, decide };
}
