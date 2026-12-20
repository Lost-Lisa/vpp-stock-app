// Mould trials (job work for mould makers / other firms): moulds come in with a tag, are tried on a
// machine (T0, T1 after corrections, T2 …), each trial is costed (machine hours × rate + material +
// setup + delivery + other), billed on a trial invoice and paid. Turned on per firm in settings/modules.
// Firestore: moulds/{id}, trials/{id}, trialInvoices/{id}, settings/modules {trials}.
import { useCallback, useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { Op } from '../lib/backend/types';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { bumpMaterials, useBump } from './materials';
import { partyMoveOp } from './partyMaterial';

export type MouldStatus = 'received' | 'trial' | 'correction' | 'approved' | 'returned';
export const MOULD_STATUS: { id: MouldStatus; hi: string; en: string; tone: 'neutral' | 'pending' | 'due' | 'ok' }[] = [
  { id: 'received', hi: 'आया', en: 'Received', tone: 'neutral' },
  { id: 'trial', hi: 'ट्रायल में', en: 'In trial', tone: 'pending' },
  { id: 'correction', hi: 'सुधार को गया', en: 'Out for correction', tone: 'due' },
  { id: 'approved', hi: 'पास', en: 'Approved', tone: 'ok' },
  { id: 'returned', hi: 'वापस दिया', en: 'Returned', tone: 'neutral' },
];

export interface Mould {
  id: string;
  /** tag number: TM001 */
  no: number;
  name: string;
  /** who the trial is for (mould maker / customer / vendor) */
  party: string;
  partyPhone?: string;
  cavities?: number;
  material?: string;
  partWeightG?: number;
  tonnage?: number;
  status: MouldStatus;
  corrections: number;
  receivedOn: string;
  note?: string;
  at: string;
  byName?: string;
}

export type TrialStatus = 'booked' | 'running' | 'done' | 'cancelled';
export type TrialResult = 'ok' | 'correction' | 'reject';
export const TRIAL_RESULTS: { id: TrialResult; hi: string; en: string }[] = [
  { id: 'ok', hi: 'ठीक / पास', en: 'OK / approved' },
  { id: 'correction', hi: 'सुधार चाहिए', en: 'Needs correction' },
  { id: 'reject', hi: 'फ़ेल', en: 'Failed' },
];

export interface Trial {
  /** missing = approved; a booking waits for a trial approver before it can start */
  approval?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  id: string;
  mouldId: string;
  mouldNo: number;
  mouldName: string;
  party: string;
  /** 0 = T0, 1 = T1 (first re-trial) … */
  round: number;
  machineId: string;
  machineName: string;
  status: TrialStatus;
  plannedStart: string;
  plannedHours: number;
  startedAt?: string;
  endedAt?: string;
  /** charged hours (actual once finished) */
  hours?: number;
  ratePerHour: number;
  materialKg?: number;
  materialRate?: number;
  /** 'party' = the party gave the material: not charged, taken from their register */
  materialBy?: 'us' | 'party';
  materialName?: string;
  setupCharge?: number;
  deliveryCharge?: number;
  otherCharge?: number;
  shots?: number;
  result?: TrialResult;
  /** what has to be corrected in the mould */
  correction?: string;
  note?: string;
  invoiceId?: string;
  invoiceNo?: string;
  at: string;
  byName?: string;
}

export interface TrialInvoice {
  /** missing = approved; an invoice waits for a trial approver before printing / payments */
  approval?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  id: string;
  no: string;
  party: string;
  partyPhone?: string;
  trialIds: string[];
  lines: { label: string; amount: number }[];
  subtotal: number;
  gstRate: number;
  gst: number;
  total: number;
  paid: number;
  payments?: { at: string; amount: number; mode: string; ref?: string; byName?: string }[];
  at: string;
  byName?: string;
}

export const mouldTag = (no: number) => `TM${String(no).padStart(3, '0')}`;
export const mouldCode = (no: number) => `VPP-MLD-${String(no).padStart(3, '0')}`;
export const roundLabel = (r: number) => `T${r}`;

/** hours charged: actual when finished, else the plan */
export const trialHours = (t: Trial) =>
  t.hours ?? (t.startedAt && t.endedAt ? Math.max(0, (new Date(t.endedAt).getTime() - new Date(t.startedAt).getTime()) / 3600000) : t.plannedHours);

export function trialCost(t: Trial) {
  const machine = Math.round(trialHours(t) * t.ratePerHour);
  const material = t.materialBy === 'party' ? 0 : Math.round((t.materialKg ?? 0) * (t.materialRate ?? 0));
  const extra = (t.setupCharge ?? 0) + (t.deliveryCharge ?? 0) + (t.otherCharge ?? 0);
  return { machine, material, extra, total: machine + material + extra };
}

/** When a booking ends (planned or actual). */
export const trialEnd = (t: Trial) =>
  t.endedAt ?? new Date(new Date(t.startedAt ?? t.plannedStart).getTime() + t.plannedHours * 3600000).toISOString();

/** Next free time on a machine after the bookings / running trials on it (from now). */
export function nextFree(machineId: string, trials: Trial[], now = Date.now()) {
  const busy = trials
    .filter((t) => t.machineId === machineId && (t.status === 'booked' || t.status === 'running'))
    .map((t) => ({ from: new Date(t.startedAt ?? t.plannedStart).getTime(), to: new Date(trialEnd(t)).getTime() }))
    .sort((a, b) => a.from - b.from);
  let free = now;
  for (const b of busy) if (b.from <= free && b.to > free) free = b.to;
  return { free: new Date(free).toISOString(), bookings: busy.filter((b) => b.to > now).length };
}

export function useModules() {
  const bump = useBump();
  const [m, setM] = useState<{ trials: boolean } | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    backend
      .getDoc('settings', 'modules')
      .then((d) => alive && setM({ trials: !!d?.trials }))
      .catch(() => alive && setM({ trials: false }));
    return () => {
      alive = false;
    };
  }, [bump]);
  const save = useCallback(async (next: { trials: boolean }) => {
    await backend.commit([{ kind: 'set', col: 'settings', id: 'modules', data: { trials: next.trials, updatedAt: SERVER_TIME } }]);
    bumpMaterials();
  }, []);
  return { modules: m, save };
}

export function useTrials(enabled: boolean) {
  const bump = useBump();
  const { info, member, can } = useAuth();
  const approver = can('approve') || can('apTrials');
  const [d, setD] = useState<{ moulds: Mould[]; trials: Trial[]; invoices: TrialInvoice[] } | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    Promise.all([backend.query('moulds', []), backend.query('trials', []), backend.query('trialInvoices', [])])
      .then(([m, t, i]) =>
        alive &&
        setD({
          moulds: (m as unknown as Mould[]).sort((a, b) => b.no - a.no),
          trials: (t as unknown as Trial[]).sort((a, b) => b.plannedStart.localeCompare(a.plannedStart)),
          invoices: (i as unknown as TrialInvoice[]).sort((a, b) => b.at.localeCompare(a.at)),
        }),
      )
      .catch(() => alive && setD({ moulds: [], trials: [], invoices: [] }));
    return () => {
      alive = false;
    };
  }, [enabled, bump]);

  const stamp = () => ({ at: new Date().toISOString(), byUid: info?.uid ?? '', byName: member?.name ?? '', updatedAt: SERVER_TIME });
  const run = async (ops: Op[]) => {
    await backend.commit(ops);
    bumpMaterials();
  };

  const saveMould = (m: Partial<Mould> & { name: string; party: string }) => {
    const id = m.id ?? newId();
    const no = m.no ?? Math.max(0, ...(d?.moulds ?? []).map((x) => x.no)) + 1;
    const data = { ...m, id: undefined, no, status: m.status ?? 'received', corrections: m.corrections ?? 0, receivedOn: m.receivedOn ?? new Date().toISOString().slice(0, 10), ...stamp() };
    delete (data as { id?: string }).id;
    return run([{ kind: 'set', col: 'moulds', id, data }]).then(() => id);
  };

  const bookTrial = (t: Omit<Trial, 'id' | 'at' | 'byName' | 'status' | 'round'>) => {
    const round = (d?.trials ?? []).filter((x) => x.mouldId === t.mouldId && x.status !== 'cancelled').length;
    return run([
      { kind: 'set', col: 'trials', id: newId(), data: { ...t, round, status: 'booked', approval: approver ? 'approved' : 'pending', ...stamp() } },
      { kind: 'update', col: 'moulds', id: t.mouldId, data: { status: 'trial', updatedAt: SERVER_TIME } },
    ]);
  };

  const updateTrial = (t: Trial, patch: Partial<Trial>) => {
    const ops: Op[] = [{ kind: 'update', col: 'trials', id: t.id, data: { ...patch, updatedAt: SERVER_TIME } }];
    // party material used in the trial comes out of that party's register
    const kg = patch.materialKg ?? 0;
    if (patch.status === 'done' && t.status !== 'done' && t.materialBy === 'party' && kg > 0)
      ops.push(partyMoveOp({ party: t.party, material: t.materialName || 'Trial material', kind: 'used', qty: kg, unit: 'kg', trialId: t.id, note: `${roundLabel(t.round)} ${t.mouldName}` }, { uid: info?.uid ?? '', name: member?.name ?? '' }));
    if (patch.result) {
      const status: MouldStatus = patch.result === 'ok' ? 'approved' : patch.result === 'correction' ? 'correction' : 'trial';
      ops.push({ kind: 'update', col: 'moulds', id: t.mouldId, data: { status, updatedAt: SERVER_TIME } });
      if (patch.result === 'correction' && t.result !== 'correction') ops.push({ kind: 'inc', col: 'moulds', id: t.mouldId, path: ['corrections'], by: 1 });
    }
    return run(ops);
  };

  const makeInvoice = (party: string, trials: Trial[], gstRate: number, prefix: string) => {
    const lines = trials.flatMap((t) => {
      const c = trialCost(t);
      const head = `${mouldTag(t.mouldNo)} ${t.mouldName} · ${roundLabel(t.round)} on ${t.machineName}`;
      return [
        { label: `${head}: machine ${trialHours(t).toFixed(1)} h × ₹${t.ratePerHour}`, amount: c.machine },
        ...(c.material ? [{ label: `${head}: material ${t.materialKg} kg × ₹${t.materialRate}`, amount: c.material }] : []),
        ...(t.setupCharge ? [{ label: `${head}: setup / mould loading`, amount: t.setupCharge }] : []),
        ...(t.deliveryCharge ? [{ label: `${head}: delivery`, amount: t.deliveryCharge }] : []),
        ...(t.otherCharge ? [{ label: `${head}: other`, amount: t.otherCharge }] : []),
      ];
    });
    const subtotal = lines.reduce((s, l) => s + l.amount, 0);
    const gst = Math.round((subtotal * gstRate) / 100);
    const year = new Date().getFullYear();
    const seq = (d?.invoices ?? []).filter((i) => i.no.includes(`-T${year}-`)).length + 1;
    const no = `${prefix}-T${year}-${String(seq).padStart(3, '0')}`;
    const id = newId();
    const phone = d?.moulds.find((m) => m.party === party && m.partyPhone)?.partyPhone;
    return run([
      { kind: 'set', col: 'trialInvoices', id, data: { no, party, partyPhone: phone, trialIds: trials.map((t) => t.id), lines, subtotal, gstRate, gst, total: subtotal + gst, paid: 0, payments: [], approval: approver ? 'approved' : 'pending', ...stamp() } },
      ...trials.map((t): Op => ({ kind: 'update', col: 'trials', id: t.id, data: { invoiceId: id, invoiceNo: no, updatedAt: SERVER_TIME } })),
    ]).then(() => id);
  };

  const addInvoicePayment = (inv: TrialInvoice, p: { amount: number; mode: string; ref?: string }) =>
    run([
      {
        kind: 'update',
        col: 'trialInvoices',
        id: inv.id,
        data: { paid: inv.paid + p.amount, payments: [...(inv.payments ?? []), { at: new Date().toISOString(), amount: p.amount, mode: p.mode, ref: p.ref || null, byName: member?.name ?? '' }], updatedAt: SERVER_TIME },
      },
    ]);

  /** trial approver: a turned-down booking is cancelled; a turned-down invoice frees its trials to be billed again */
  const decideTrial = (t: Trial, ok: boolean) =>
    run([{ kind: 'update', col: 'trials', id: t.id, data: { approval: ok ? 'approved' : 'rejected', approvedBy: member?.name ?? '', ...(ok ? {} : { status: 'cancelled' }), updatedAt: SERVER_TIME } }]);
  const decideInvoice = (inv: TrialInvoice, ok: boolean) =>
    run([
      { kind: 'update', col: 'trialInvoices', id: inv.id, data: { approval: ok ? 'approved' : 'rejected', approvedBy: member?.name ?? '', updatedAt: SERVER_TIME } },
      ...(ok ? [] : inv.trialIds.map((id): Op => ({ kind: 'update', col: 'trials', id, data: { invoiceId: null, invoiceNo: null, updatedAt: SERVER_TIME } }))),
    ]);

  return { data: d, saveMould, bookTrial, updateTrial, makeInvoice, addInvoicePayment, decideTrial, decideInvoice };
}
