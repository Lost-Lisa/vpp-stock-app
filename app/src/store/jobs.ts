// Job work: a vendor brings their mould and raw material; we give machine time and labour.
// - Job order (waits for a trial / job approver): vendor, item, billed per piece or per hour, rate.
// - "Made" entries: pieces and hours on a machine; vendor material used comes off the vendor's register
//   (partyMaterial), never our stock. Using more than the vendor gave raises a flag.
// - Challan: pieces sent back to the vendor.
// - Bill: pieces sent × rate, or hours × rate → a trial / job invoice (same approval and payments as trials).
import { useCallback, useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { AppError, Op } from '../lib/backend/types';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { flagOp } from './flags';
import { bumpMaterials, useBump } from './materials';
import { partyMoveOp, PartyStock } from './partyMaterial';

export type JobBasis = 'pieces' | 'hours';

export interface JobOrder {
  id: string;
  no: string;
  party: string;
  partyPhone?: string;
  item: string;
  basis: JobBasis;
  rate: number;
  /** pieces ordered (planned) */
  planned: number;
  made: number;
  hours: number;
  sent: number;
  /** pieces / hours already put on a bill */
  billedQty: number;
  status: 'open' | 'closed';
  approval?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  note?: string;
  at: string;
  byName?: string;
}

export interface JobEntry {
  id: string;
  jobId: string;
  jobNo: string;
  party: string;
  kind: 'made' | 'challan';
  pcs: number;
  hours?: number;
  machine?: string;
  material?: string;
  matQty?: number;
  unit?: string;
  challanNo?: string;
  vehicle?: string;
  note?: string;
  at: string;
  byName?: string;
}

export function useJobs(enabled: boolean) {
  const bump = useBump();
  const { info, member, can, isAdmin } = useAuth();
  const approver = isAdmin || can('approve') || can('apTrials');
  const [jobs, setJobs] = useState<JobOrder[] | undefined>(undefined);
  const [entries, setEntries] = useState<JobEntry[] | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    Promise.all([backend.query('jobOrders', []), backend.query('jobEntries', [], { orderBy: 'at', desc: true, limit: 300 })])
      .then(([j, e]) => {
        if (!alive) return;
        setJobs((j as unknown as JobOrder[]).sort((a, b) => b.at.localeCompare(a.at)));
        setEntries(e as unknown as JobEntry[]);
      })
      .catch(() => alive && (setJobs([]), setEntries([])));
    return () => {
      alive = false;
    };
  }, [enabled, bump]);

  const who = { uid: info?.uid ?? '', name: member?.name ?? '' };
  const stamp = () => ({ at: new Date().toISOString(), byUid: who.uid, byName: who.name, via: { channel: 'app', label: who.name || 'App' }, createdAt: SERVER_TIME });
  const run = async (ops: Op[]) => {
    await backend.commit(ops);
    bumpMaterials();
  };

  const place = useCallback(
    async (j: { party: string; partyPhone?: string; item: string; basis: JobBasis; rate: number; planned: number; note?: string }) => {
      const year = new Date().getFullYear();
      const no = `JOB-${year}-${String((jobs ?? []).filter((x) => x.no.includes(`-${year}-`)).length + 1).padStart(3, '0')}`;
      await run([
        {
          kind: 'set',
          col: 'jobOrders',
          id: newId(),
          data: { ...stamp(), no, party: j.party.trim().slice(0, 60), ...(j.partyPhone ? { partyPhone: j.partyPhone } : {}), item: j.item.trim().slice(0, 80), basis: j.basis, rate: j.rate, planned: Math.round(j.planned), made: 0, hours: 0, sent: 0, billedQty: 0, status: 'open', approval: approver ? 'approved' : 'pending', ...(j.note?.trim() ? { note: j.note.trim().slice(0, 200) } : {}) },
        },
      ]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [jobs, approver, who.uid, who.name],
  );

  const decide = useCallback(
    async (j: JobOrder, ok: boolean) => run([{ kind: 'update', col: 'jobOrders', id: j.id, data: { approval: ok ? 'approved' : 'rejected', approvedBy: who.name, ...(ok ? {} : { status: 'closed' }), updatedAt: SERVER_TIME } }]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [who.name],
  );

  /** pieces made for the vendor (not our stock); vendor material used comes off their register */
  const addMade = useCallback(
    async (j: JobOrder, e: { pcs: number; hours: number; machine?: string; material?: string; matQty?: number; unit?: string; note?: string }, partyStock?: PartyStock) => {
      if (j.approval === 'pending') throw new AppError('approval', 'जॉब ऑर्डर मंज़ूरी के लिए है · This job order is under approval');
      const s = stamp();
      const id = newId();
      const ops: Op[] = [
        { kind: 'set', col: 'jobEntries', id, data: { ...s, jobId: j.id, jobNo: j.no, party: j.party, kind: 'made', pcs: Math.round(e.pcs), hours: e.hours, ...(e.machine ? { machine: e.machine } : {}), ...(e.material && e.matQty ? { material: e.material, matQty: e.matQty, unit: e.unit ?? 'kg' } : {}), ...(e.note?.trim() ? { note: e.note.trim().slice(0, 200) } : {}) } },
        { kind: 'inc', col: 'jobOrders', id: j.id, path: ['made'], by: Math.round(e.pcs) },
        { kind: 'inc', col: 'jobOrders', id: j.id, path: ['hours'], by: e.hours },
      ];
      if (e.material && e.matQty) {
        ops.push(partyMoveOp({ party: j.party, material: e.material, kind: 'used', qty: e.matQty, unit: e.unit ?? 'kg', note: `${j.no}` }, who));
        const have = partyStock?.lines.find((l) => l.material.toLowerCase() === e.material!.toLowerCase())?.qty ?? 0;
        if (e.matQty > have) ops.push(flagOp(s, 'negMaterial', `${j.party} (${j.no}): used ${e.matQty} ${e.unit ?? 'kg'} ${e.material}, vendor register had ${have}`, { col: 'jobEntries', id }));
      }
      await run(ops);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [who.uid, who.name],
  );

  /** challan: pieces sent back to the vendor */
  const addChallan = useCallback(
    async (j: JobOrder, c: { pcs: number; vehicle?: string; note?: string }) => {
      const s = stamp();
      const left = j.made - j.sent;
      const ops: Op[] = [];
      const challanNo = `${j.no}-C${String((entries ?? []).filter((x) => x.jobId === j.id && x.kind === 'challan').length + 1).padStart(2, '0')}`;
      const id = newId();
      ops.push(
        { kind: 'set', col: 'jobEntries', id, data: { ...s, jobId: j.id, jobNo: j.no, party: j.party, kind: 'challan', pcs: Math.round(c.pcs), challanNo, ...(c.vehicle ? { vehicle: c.vehicle.slice(0, 20) } : {}), ...(c.note?.trim() ? { note: c.note.trim().slice(0, 200) } : {}) } },
        { kind: 'inc', col: 'jobOrders', id: j.id, path: ['sent'], by: Math.round(c.pcs) },
      );
      if (c.pcs > left) ops.push(flagOp(s, 'negStock', `${j.party} (${j.no}): challan ${challanNo} sends ${c.pcs} pcs but only ${left} made and not sent`, { col: 'jobEntries', id }));
      await run(ops);
      return challanNo;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, who.uid, who.name],
  );

  /** bill what is not billed yet: pieces sent × rate, or hours × rate (a trial / job invoice) */
  const bill = useCallback(
    async (j: JobOrder, gstRate: number, prefix: string, invoices: { no: string }[]) => {
      const qty = j.basis === 'pieces' ? j.sent - j.billedQty : Math.round((j.hours - j.billedQty) * 100) / 100;
      if (qty <= 0) throw new AppError('bill', 'बिल के लिए कुछ बाकी नहीं · Nothing left to bill');
      const amount = Math.round(qty * j.rate);
      const gst = Math.round((amount * gstRate) / 100);
      const year = new Date().getFullYear();
      const no = `${prefix}-J${year}-${String(invoices.filter((i) => i.no.includes(`-J${year}-`)).length + 1).padStart(3, '0')}`;
      const s = stamp();
      await run([
        {
          kind: 'set',
          col: 'trialInvoices',
          id: newId(),
          data: { ...s, updatedAt: SERVER_TIME, no, party: j.party, ...(j.partyPhone ? { partyPhone: j.partyPhone } : {}), trialIds: [], jobId: j.id, lines: [{ label: `${j.no} ${j.item}: ${qty} ${j.basis === 'pieces' ? 'pcs' : 'hours'} × ₹${j.rate}`, amount }], subtotal: amount, gstRate, gst, total: amount + gst, paid: 0, payments: [], approval: approver ? 'approved' : 'pending' },
        },
        { kind: 'inc', col: 'jobOrders', id: j.id, path: ['billedQty'], by: qty },
      ]);
      return no;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [approver, who.uid, who.name],
  );

  const close = useCallback(
    async (j: JobOrder) => run([{ kind: 'update', col: 'jobOrders', id: j.id, data: { status: 'closed', updatedAt: SERVER_TIME } }]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return { jobs, entries, approver, place, decide, addMade, addChallan, bill, close };
}
