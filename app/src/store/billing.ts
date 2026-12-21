// Bills (tax invoices) with GST, and the firm's billing settings.
//
// - B2B: rates are before GST; GST is added on the bill. Goods leave only in bags (no loose pieces).
// - B2C: rates already include GST; the bill shows the GST inside them. Loose pieces may be sold.
// - Seller and buyer in the same state (first two digits of the GSTIN) → CGST + SGST, else IGST.
// - One bill = one invoice number (VPP/26-27/0001, per financial year April–March) with many lines.
//   Each line is still a normal sale (customer dues, deliveries, stock) so everything else keeps working.
//
// Firestore:
//   settings/billing   firm GSTIN, state, address, contact, HSN, GST rate, prefix, bank, terms (admin)
//   invoices/inv-{key} key = FY start year × 100000 + serial (doc id = number: never two bills with one number)
import { useCallback, useEffect, useState } from 'react';
import { BRAND } from '../config/brand';
import { backend, SERVER_TIME } from '../lib/backend';
import { AppError, Op } from '../lib/backend/types';
import { newId } from '../lib/format';
import { pendingProduction } from './pending';
import { checkPayment } from './paycheck';
import { stockAgg, moneyAgg } from './aggregates';
import { useAuth } from './auth';
import { Actor, Bag, BagPick, bagChange, isContainer, takeOps } from './bags';
import { productById } from './catalog';
import { bumpMaterials, useBump } from './materials';
import { computeTotal } from './selectors';
import { customerId, statusFor, useStore } from './store';
import { PayMode, ProductId, Vehicle } from './types';

export type SaleType = 'b2b' | 'b2c';

export interface BillingSettings {
  firmName: string;
  gstin: string;
  stateCode: string;
  address: string;
  phone: string;
  email: string;
  hsn: string;
  gstRate: number;
  prefix: string;
  bankName: string;
  bankAccount: string;
  bankIfsc: string;
  bankBranch: string;
  upi: string;
  terms: string;
  /** days a buyer has to pay; later counts as a late payment in Reports */
  creditDays: number;
}

export const DEFAULT_BILLING: BillingSettings = {
  firmName: BRAND.name,
  gstin: '',
  stateCode: '09',
  address: BRAND.contact.address,
  phone: BRAND.contact.people.map((p) => p.phone).join(', '),
  email: BRAND.contact.email,
  hsn: '3924',
  gstRate: 18,
  prefix: 'VPP',
  bankName: '',
  bankAccount: '',
  bankIfsc: '',
  bankBranch: '',
  upi: '',
  creditDays: 30,
  terms: 'Goods once sold will not be taken back. Interest @18% p.a. on bills unpaid after 30 days. Subject to Prayagraj jurisdiction.',
};

export const BILLING_KEYS = Object.keys(DEFAULT_BILLING) as (keyof BillingSettings)[];

export function useBilling() {
  const bump = useBump();
  const [s, setS] = useState<BillingSettings | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    backend
      .getDoc('settings', 'billing')
      .then((d) => alive && setS({ ...DEFAULT_BILLING, ...((d ?? {}) as Partial<BillingSettings>) }))
      .catch(() => alive && setS(DEFAULT_BILLING));
    return () => {
      alive = false;
    };
  }, [bump]);
  const save = useCallback(async (next: BillingSettings) => {
    if (next.gstin && !gstinValid(next.gstin)) throw new AppError('gstin', 'GSTIN सही नहीं · The GSTIN is not valid');
    const clean = Object.fromEntries(BILLING_KEYS.map((k) => [k, typeof next[k] === 'string' ? (next[k] as string).trim() : next[k]]));
    await backend.commit([{ kind: 'set', col: 'settings', id: 'billing', data: { ...clean, gstRate: Number(next.gstRate) || 0, creditDays: Math.max(0, Math.round(Number(next.creditDays) || 0)), updatedAt: SERVER_TIME } }]);
    bumpMaterials();
  }, []);
  return { settings: s, save };
}

// ───────────── states and GSTIN ─────────────

export const STATES: { code: string; name: string }[] = [
  ['01', 'Jammu & Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'],
  ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'],
  ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'],
  ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'],
  ['24', 'Gujarat'], ['26', 'Dadra & Nagar Haveli and Daman & Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'],
  ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'], ['35', 'Andaman & Nicobar'],
  ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'],
].map(([code, name]) => ({ code, name }));
export const stateName = (code?: string) => STATES.find((s) => s.code === code)?.name ?? '';

const GST_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** 15 characters, right shape, right check digit (the last one). */
export function gstinValid(raw: string) {
  const g = raw.trim().toUpperCase();
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = GST_CHARS.indexOf(g[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(v / 36) + (v % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36] === g[14];
}
export const stateOfGstin = (g?: string) => (g && /^\d{2}/.test(g.trim()) ? g.trim().slice(0, 2) : undefined);

// ───────────── money ─────────────

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface BillLineMath {
  amount: number;
  taxable: number;
  tax: number;
  gross: number;
}

/** GST for a bill. B2B: rate + GST. B2C: GST is inside the rate. */
export function billMath(type: SaleType, amounts: number[], fee: number, rate: number, inter: boolean) {
  const one = (amount: number): BillLineMath => {
    if (type === 'b2b') {
      const tax = r2((amount * rate) / 100);
      return { amount, taxable: amount, tax, gross: r2(amount + tax) };
    }
    const taxable = r2((amount * 100) / (100 + rate));
    return { amount, taxable, tax: r2(amount - taxable), gross: amount };
  };
  const lines = amounts.map(one);
  const feeLine = one(fee);
  const all = [...lines, feeLine];
  const taxable = r2(all.reduce((s, l) => s + l.taxable, 0));
  const tax = r2(all.reduce((s, l) => s + l.tax, 0));
  const exact = r2(all.reduce((s, l) => s + l.gross, 0));
  const total = Math.round(exact);
  const cgst = inter ? 0 : r2(tax / 2);
  return { lines, fee: feeLine, taxable, tax, cgst, sgst: inter ? 0 : r2(tax - cgst), igst: inter ? tax : 0, exact, total, roundOff: r2(total - exact) };
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const three = (n: number) => `${n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' : ''}` : ''}${n % 100 ? two(n % 100) : ''}`;
/** 123456.5 → "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Fifty Paise Only" */
export function amountInWords(amount: number) {
  let n = Math.floor(Math.abs(amount));
  const paise = Math.round((Math.abs(amount) - n) * 100);
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (n) parts.push(three(n));
  const rupees = parts.join(' ') || 'Zero';
  return `Rupees ${rupees}${paise ? ` and ${two(paise)} Paise` : ''} Only`;
}

// ───────────── invoices ─────────────

/** Financial year (April–March) of a date: start year and "26-27". */
export const fyOf = (d: Date) => {
  const start = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return { start, label: `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}` };
};

export interface InvoiceLine {
  productId: ProductId;
  name: string;
  hsn: string;
  unit: string;
  qty: number;
  rate: number;
  amount: number;
  taxable: number;
  tax: number;
  saleId: string;
  bags?: number[];
}

export interface Invoice {
  id: string;
  /** missing = approved; pending = waiting for a sales approver, no goods leave */
  approval?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  key: number;
  no: string;
  fy: string;
  type: SaleType;
  customer: string;
  customerId: string;
  phone?: string;
  address?: string;
  gstin?: string;
  stateCode: string;
  inter: boolean;
  lines: InvoiceLine[];
  deliveryFee: number;
  feeTaxable: number;
  feeTax: number;
  gstRate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  received: number;
  orderId?: string;
  orderNo?: string;
  vehicle?: Vehicle;
  /** seller details as they were on the bill date */
  firm: Omit<BillingSettings, 'terms' | 'prefix' | 'gstRate' | 'hsn'> & { terms: string };
  at: string;
  byName: string;
}

export interface BillLineInput {
  productId: ProductId;
  qty: number;
  rate: number;
  /** bags the pieces leave in now (B2B: the only way) */
  picks: BagPick[];
  /** loose pieces handed over now (B2C only) */
  loose: number;
}

export interface BillInput {
  type: SaleType;
  customer: string;
  phone?: string;
  address?: string;
  gstin?: string;
  stateCode?: string;
  lines: BillLineInput[];
  deliveryFee: number;
  received: number;
  /** how the money received now came in (default cash) */
  payMode?: PayMode;
  payRef?: string;
  /** screenshot of a UPI / bank payment (compressed data URL) */
  payProof?: string;
  /** what the OCR read off the payment slip */
  paySlip?: { amount?: number; ref?: string; payer?: string };
  vehicle: Vehicle;
  trips: number;
  driverId?: string;
  gstRate: number;
  /** the order this bill confirms (its bags move from the order to the new sales) */
  order?: { id: string; no: string; lineCount: number };
  /** where the sale happened (Quick sale), for the sales map */
  geo?: { lat: number; lon: number };
}

export function useInvoice(id?: string) {
  const [inv, setInv] = useState<Invoice | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    backend
      .getDoc('invoices', id)
      .then((d) => alive && setInv(d as unknown as Invoice | null))
      .catch(() => alive && setInv(null));
    return () => {
      alive = false;
    };
  }, [id]);
  return id ? inv : null;
}

export function useBillActions() {
  const { member, info, can } = useAuth();
  const saleOk = can('approve') || can('apSales');
  const { data, refresh } = useStore();

  /** Saves the whole bill in one write. Returns the invoice id. */
  const createBill = useCallback(
    async (i: BillInput, settings: BillingSettings, bags: Bag[]) => {
      const name = i.customer.trim();
      if (!name) throw new AppError('customer', 'ग्राहक का नाम लिखें · Enter the customer name');
      // without sales approval the bill waits: nothing leaves until a sales approver approves it
      const lines = i.lines.filter((l) => l.qty > 0).map((l) => (saleOk ? l : { ...l, picks: [], loose: 0 }));
      if (!lines.length) throw new AppError('qty', 'कम से कम एक माल लिखें · Add at least one item');
      const gstin = i.gstin?.trim().toUpperCase() || undefined;
      if (gstin && !gstinValid(gstin)) throw new AppError('gstin', 'ग्राहक का GSTIN सही नहीं · The customer GSTIN is not valid');
      for (const l of lines) {
        const out = l.picks.reduce((s, p) => s + p.take, 0) + l.loose;
        if (i.type === 'b2b' && l.loose > 0) throw new AppError('bags', 'B2B में खुला माल नहीं, पहले बैग में भरें · B2B goes only in bags: pack the loose pieces first');
        if (out > l.qty) throw new AppError('qty', `${productById(l.productId).nameEn}: ${out} > ${l.qty}`);
        const stock = (data.totals.stock[l.productId] ?? 0) - (out > 0 ? ((await pendingProduction())[l.productId] ?? 0) : 0);
        if (out > stock) throw new AppError('stock', `${productById(l.productId).nameEn}: स्टॉक में सिर्फ़ ${stock} · only ${stock} in stock`);
      }
      const at = new Date().toISOString();
      const by = member?.name ?? '';
      const uid = info?.uid ?? '';
      const s = { at, byUid: uid, byName: by, via: { channel: 'app', label: by }, createdAt: SERVER_TIME };
      const a: Actor = { by, uid, at };
      const cid = customerId(name);
      const buyerState = (gstin ? stateOfGstin(gstin) : i.stateCode) || settings.stateCode;
      const inter = buyerState !== settings.stateCode;
      const rate = Math.max(0, Number(i.gstRate) || 0);
      const amounts = lines.map((l) => computeTotal(l.productId, l.qty, l.rate));
      const fee = Math.max(0, Math.round(i.deliveryFee));
      const m = billMath(i.type, amounts, fee, rate, inter);
      // dues per sale line in whole rupees; fee, its GST and rounding sit on the first line
      const lineTotals = m.lines.map((l) => Math.round(l.gross));
      lineTotals[0] += m.total - lineTotals.reduce((x, y) => x + y, 0);
      const received = Math.min(Math.max(0, Math.round(i.received)), m.total);
      const saleIds = lines.map(() => newId());
      const driver = i.driverId ? data.drivers.find((d) => d.id === i.driverId) : undefined;
      const driverInfo = driver ? { driverId: driver.id, driver: driver.name, driverPhone: driver.phone } : {};
      const fy = fyOf(new Date(at));

      // UPI / bank slip checked against the entry before the save (mismatch → waits for Finance, flagged)
      const chk = received > 0 ? await checkPayment({ customer: name, amount: received, mode: i.payMode ?? 'cash', details: { ref: i.payRef, slip: i.paySlip } }) : null;
      const build = (key: number, no: string): Op[] => {
        const invoiceId = `inv-${key}`;
        const ops: Op[] = [];
        let left = received;
        const invLines: InvoiceLine[] = [];
        lines.forEach((l, n) => {
          const p = productById(l.productId);
          const saleId = saleIds[n];
          const out = l.picks.reduce((x, pk) => x + pk.take, 0) + l.loose;
          const rec = Math.min(left, lineTotals[n]);
          left -= rec;
          ops.push({
            kind: 'set',
            col: 'sales',
            id: saleId,
            data: {
              ...s,
              ...(i.geo ? { geo: i.geo } : {}),
              customerId: cid,
              customer: name,
              productId: l.productId,
              qty: l.qty,
              rate: l.rate,
              goodsTotal: amounts[n],
              deliveryFee: n === 0 ? Math.round(m.fee.gross) : 0,
              total: lineTotals[n],
              received: rec,
              deliveredQty: out,
              vehicle: i.vehicle,
              trips: i.trips,
              status: statusFor(l.qty, out),
              ...driverInfo,
              type: i.type,
              gstRate: rate,
              taxable: m.lines[n].taxable,
              tax: m.lines[n].tax,
              invoiceId,
              invoiceNo: no,
              approval: saleOk ? 'approved' : 'pending',
              ...(i.order ? { orderId: i.order.id } : {}),
              updatedAt: SERVER_TIME,
            },
          });
          if (out > 0) {
            const did = newId();
            ops.push(
              { kind: 'set', col: 'deliveries', id: did, data: { ...s, saleId, customerId: cid, customer: name, productId: l.productId, qty: out, vehicle: i.vehicle, trips: i.trips, ...driverInfo, bags: l.picks.map((pk) => pk.bag.no) } },
              { kind: 'set', col: 'movements', id: `${did}-m`, data: { ...s, productId: l.productId, type: 'sale', qty: out, refId: saleId, note: name } },
              { kind: 'inc', col: 'meta', id: 'stock', path: ['stock', l.productId], by: -out },
              ...stockAgg(at, 'sold', l.productId, out),
            );
          }
          ops.push(...takeOps(a, l.picks, { customer: name, saleId, ref: no, bags, releaseLeft: out >= l.qty }));
          invLines.push({
            productId: l.productId,
            name: p.nameEn,
            hsn: settings.hsn,
            unit: p.rateUnit === 'per1000' ? '1000 pcs' : 'pcs',
            qty: l.qty,
            rate: l.rate,
            amount: amounts[n],
            taxable: m.lines[n].taxable,
            tax: m.lines[n].tax,
            saleId,
            bags: l.picks.map((pk) => pk.bag.no),
          });
        });
        // bags reserved for the order now belong to the sale of the same product (the ones not sent yet)
        if (i.order) {
          const owner = { kind: 'order', id: i.order.id };
          const taken = new Set(lines.flatMap((l) => l.picks.map((p) => p.bag.id)));
          for (const b of bags) {
            if (b.status !== 'filled' || taken.has(b.id) || !b.lockedFor || b.lockedFor.kind !== owner.kind || b.lockedFor.id !== owner.id) continue;
            const n = isContainer(b) ? 0 : lines.findIndex((l) => l.productId === b.productId);
            const lock = n >= 0 ? { kind: 'sale', id: saleIds[n], customer: name } : null;
            ops.push(...bagChange(a, b, { lockedFor: lock }, { kind: lock ? 'lock' : 'unlock', qty: b.qty, productId: b.productId, customer: name, ref: no, note: lock ? 'order → sale' : undefined }));
          }
          ops.push({
            kind: 'update',
            col: 'orders',
            id: i.order.id,
            data: { status: 'confirmed', statusAt: at, statusBy: by, bookedLines: Array.from({ length: i.order.lineCount }, (_, k) => k), updatedAt: SERVER_TIME },
          });
        }
        const firm = { ...settings } as Partial<BillingSettings>;
        delete firm.prefix;
        delete firm.gstRate;
        delete firm.hsn;
        ops.push(
          {
            kind: 'set',
            col: 'invoices',
            id: invoiceId,
            data: {
              ...s,
              key,
              no,
              fy: fy.label,
              type: i.type,
              customer: name,
              customerId: cid,
              ...(i.phone?.trim() ? { phone: i.phone.trim() } : {}),
              ...(i.address?.trim() ? { address: i.address.trim().slice(0, 200) } : {}),
              ...(gstin ? { gstin } : {}),
              stateCode: buyerState,
              inter,
              lines: invLines,
              deliveryFee: fee,
              feeTaxable: m.fee.taxable,
              feeTax: m.fee.tax,
              gstRate: rate,
              taxable: m.taxable,
              cgst: m.cgst,
              sgst: m.sgst,
              igst: m.igst,
              roundOff: m.roundOff,
              total: m.total,
              received,
              approval: saleOk ? 'approved' : 'pending',
              ...(i.order ? { orderId: i.order.id, orderNo: i.order.no } : {}),
              vehicle: i.vehicle,
              firm,
            },
          },
          {
            kind: 'set',
            col: 'customers',
            id: cid,
            data: {
              name,
              nameLower: name.toLowerCase(),
              lastAt: at,
              ...(i.phone?.trim() ? { phone: i.phone.trim() } : {}),
              ...(i.address?.trim() ? { billAddress: i.address.trim().slice(0, 200) } : {}),
              ...(gstin ? { gstin } : {}),
              ...(buyerState ? { stateCode: buyerState } : {}),
            },
            merge: true,
          },
          { kind: 'inc', col: 'customers', id: cid, path: ['sold'], by: m.total },
          { kind: 'inc', col: 'customers', id: cid, path: ['due'], by: m.total - received },
          { kind: 'inc', col: 'meta', id: 'money', path: ['sold'], by: m.total },
          ...moneyAgg(at, 'sales', m.total),
          ...moneyAgg(at, 'fees', fee),
        );
        if (received > 0)
          ops.push(
            ...(i.payProof ? [{ kind: 'set' as const, col: 'paymentProofs', id: `${invoiceId}-p`, data: { data: i.payProof, at: s.at, byUid: s.byUid } }] : []),
            { kind: 'set', col: 'payments', id: `${invoiceId}-p`, data: { ...s, customerId: cid, customer: name, amount: received, mode: i.payMode ?? 'cash', ref: i.payRef || undefined, proofId: i.payProof ? `${invoiceId}-p` : undefined, receivedBy: (i.payMode ?? 'cash') === 'cash' ? s.byUid : undefined, receivedByName: (i.payMode ?? 'cash') === 'cash' ? s.byName : undefined, saleId: saleIds[0], invoiceId, ...(chk?.fields ?? {}) } },
            ...(chk ? chk.ops(s, `${invoiceId}-p`) : []),
            { kind: 'inc', col: 'customers', id: cid, path: ['paid'], by: received },
            { kind: 'inc', col: 'meta', id: 'money', path: ['paid'], by: received },
            ...moneyAgg(at, 'received', received),
          );
        return ops;
      };

      // next serial of this financial year; the doc id is the number, so a clash is refused and retried
      for (let attempt = 0; ; attempt++) {
        const top = (await backend.query('invoices', [], { orderBy: 'key', desc: true, limit: 1 })) as unknown as Invoice[];
        const base = fy.start * 100000;
        const serial = (top[0] && top[0].key > base ? top[0].key - base : 0) + 1 + attempt;
        const key = base + serial;
        const no = `${settings.prefix || 'INV'}/${fy.label}/${String(serial).padStart(4, '0')}`;
        try {
          await backend.commit(build(key, no));
          bumpMaterials();
          refresh().catch(() => {});
          return `inv-${key}`;
        } catch (e) {
          if (attempt >= 4) throw e;
        }
      }
    },
    [member, info, data, refresh, saleOk],
  );

  /**
   * Sales approver: approve a waiting bill (goods may then leave), or turn it down: the bill is void, its sales
   * close, the customer's sold / due come back down (anything paid stays as credit) and bags held for it are freed.
   */
  const decideBill = useCallback(
    async (inv: Invoice, ok: boolean, bags: Bag[]) => {
      const at = new Date().toISOString();
      const by = member?.name ?? '';
      const mark = { approval: ok ? 'approved' : 'rejected', approvedBy: by, approvedAt: at };
      const saleIds = inv.lines.map((l) => l.saleId).filter(Boolean) as string[];
      const ops: Op[] = [
        { kind: 'update', col: 'invoices', id: inv.id, data: mark },
        ...saleIds.map((id): Op => ({ kind: 'update', col: 'sales', id, data: ok ? mark : { ...mark, finished: true, finishedAt: at, finishedBy: by, updatedAt: SERVER_TIME } })),
      ];
      if (!ok) {
        const a: Actor = { by, uid: info?.uid ?? '', at };
        ops.push(
          { kind: 'inc', col: 'customers', id: inv.customerId, path: ['sold'], by: -inv.total },
          { kind: 'inc', col: 'customers', id: inv.customerId, path: ['due'], by: -inv.total },
          { kind: 'inc', col: 'meta', id: 'money', path: ['sold'], by: -inv.total },
          ...moneyAgg(inv.at, 'sales', -inv.total),
          ...moneyAgg(inv.at, 'fees', -(inv.deliveryFee ?? 0)),
        );
        for (const b of bags) if (b.lockedFor?.kind === 'sale' && saleIds.includes(b.lockedFor.id)) ops.push(...bagChange(a, b, { lockedFor: null }, { kind: 'unlock', qty: b.qty, productId: b.productId, customer: inv.customer, ref: inv.no, note: 'bill turned down' }));
      }
      await backend.commit(ops);
      bumpMaterials();
      refresh();
    },
    [member, info, refresh],
  );

  return { createBill, decideBill };
}

/** Pieces for one line delivered later in bags (Delivery sheet): the delivery ops' bag part. */
export const deliveryBagOps = (a: Actor, picks: BagPick[], sale: { id: string; customer: string; invoiceNo?: string }, bags: Bag[], done: boolean) =>
  [...takeOps(a, picks, { customer: sale.customer, saleId: sale.id, ref: sale.invoiceNo, bags, releaseLeft: done })];

