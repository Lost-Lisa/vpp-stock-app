// Raw material: what we buy (PP / HDPE granules, masterbatch, cartons, poly bags), from whom,
// ordered → delivered (truck number, driver), and what we use. Stock is kept in each material's
// base unit (kg, pcs) in meta/materialStock; sizes (masterbatch colours) get their own stock line.
//
// Firestore (business data, so it follows the admin's test copy too):
//   purchases/{id}       one order: qty, rate, supplier, status ordered|delivered|cancelled, truck, driver
//   materialMoves/{id}   use (−) or opening/correction stock (+)
//   meta/materialStock   {stock: {key: qty}}   key = materialId or materialId__size
//   meta/materials       {list: Material[], photos: {materialId: photoId}}  added materials + real photos
import { useCallback, useEffect, useMemo, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { Op } from '../lib/backend/types';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { useStore } from './store';

export type MatUnit = 'ton' | 'kg' | 'bag' | 'L' | 'ml' | 'pcs' | 'cft';

export const UNIT_TEXT: Record<MatUnit, { hi: string; en: string }> = {
  ton: { hi: 'टन', en: 'ton' },
  kg: { hi: 'किलो', en: 'kg' },
  bag: { hi: 'बोरी', en: 'bag' },
  L: { hi: 'लीटर', en: 'L' },
  ml: { hi: 'मि.ली.', en: 'ml' },
  pcs: { hi: 'पीस', en: 'pcs' },
  cft: { hi: 'घन फुट', en: 'cft' },
};

export interface Material {
  id: string;
  nameHi: string;
  nameEn: string;
  /** stock is counted in this unit */
  unit: MatUnit;
  /** other units it can be bought in: 1 of `unit` here = `factor` of the base unit */
  buyUnits?: { unit: MatUnit; factor: number }[];
  /** stock lines: every type × colour × size, e.g. "Virgin · Red" (built from the three lists below when any is set) */
  sizes?: string[];
  /** type / quality: Virgin, Medium, Low */
  qualities?: string[];
  /** colours, e.g. Red, Blue */
  colours?: string[];
  /** plain sizes as the admin typed them (before combining) */
  rawSizes?: string[];
  /** types (Virgin, Medium, Low…), each with its own colours and sizes/grades */
  types?: MatType[];
  /** below this, flagged "Low" (base unit) */
  lowAt: number;
  icon: string;
  /** productPhotos/{photoId}: real photo the admin added */
  photoId?: string;
  custom?: boolean;
  /** shelf on the Raw material screen */
  group?: MatGroup;
  /** hidden from pickers and the stock list (history keeps the name) */
  hidden?: boolean;
  /** deleted by the admin: gone from every list (old records keep the name) */
  deleted?: boolean;
}

/** One type of a material and the options it comes in. Stock line = "Type · Colour · Size". */
export interface MatType {
  name: string;
  colours?: string[];
  sizes?: string[];
}

export type MatGroup = 'granules' | 'colour' | 'packing' | 'consumables' | 'other';
export const MAT_GROUPS: { id: MatGroup; hi: string; en: string }[] = [
  { id: 'granules', hi: 'दाना (ग्रेन्यूल)', en: 'Granules' },
  { id: 'colour', hi: 'रंग (मास्टरबैच)', en: 'Colour' },
  { id: 'packing', hi: 'पैकिंग', en: 'Packing' },
  { id: 'consumables', hi: 'मशीन का सामान', en: 'Consumables & maintenance' },
  { id: 'other', hi: 'अन्य', en: 'Other' },
];
const DEFAULT_GROUP: Record<string, MatGroup> = { pp: 'granules', hdpe: 'granules', regrind: 'granules', masterbatch: 'colour', carton: 'packing', polybag: 'packing', silicone: 'consumables', hydraulic: 'consumables' };
export const groupOfMaterial = (m: Material): MatGroup => m.group ?? DEFAULT_GROUP[m.id] ?? 'other';
/** Quality grades kept as their own stock lines (like sizes). */
export const QUALITIES = ['Virgin', 'Medium', 'Low'];

/** Type, colour and size are kept apart; each mix gets its own stock line ("Virgin · Red · 3 mm"). */
const combine = (lists: string[][]) => lists.filter((l) => l.length).reduce<string[]>((acc, l) => (acc.length ? acc.flatMap((a) => l.map((x) => `${a} · ${x}`)) : [...l]), []);

/** The types of a material, also for materials saved the older way (one quality list for all). */
export function typesOf(m: Material): MatType[] {
  if (m.types?.length) return m.types;
  if (m.qualities?.length) return m.qualities.map((name) => ({ name, colours: m.colours, sizes: m.rawSizes }));
  return [];
}

/** Stock line text from its parts. */
export const variantOf = (parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

export function withVariants(m: Material): Material {
  if (m.types?.length) {
    const sizes = m.types.flatMap((t) => combine([[t.name], t.colours ?? [], t.sizes ?? []]));
    return { ...m, qualities: m.types.map((t) => t.name), rawSizes: [], sizes: sizes.slice(0, 120) };
  }
  // older saves kept the quality names inside sizes
  const legacyQ = (m.sizes ?? []).filter((s) => QUALITIES.includes(s));
  const qualities = m.qualities ?? (legacyQ.length ? legacyQ : undefined);
  const raw = (m.qualities || m.colours ? m.sizes : (m.sizes ?? []).filter((s) => !QUALITIES.includes(s))) ?? [];
  const taken = new Set([...(qualities ?? []), ...(m.colours ?? [])]);
  const lists = [qualities ?? [], m.colours ?? [], raw.filter((s) => !taken.has(s))].filter((l) => l.length);
  if (!lists.length) return { ...m, qualities, rawSizes: [], sizes: undefined };
  const combos = lists.reduce<string[]>((acc, l) => (acc.length ? acc.flatMap((a) => l.map((x) => `${a} · ${x}`)) : [...l]), []);
  return { ...m, qualities, rawSizes: raw, sizes: combos.slice(0, 60) };
}
/** Admin changes to any material (built-in or added), kept in meta/materials.edits. */
export type MaterialEdit = Partial<Pick<Material, 'nameHi' | 'nameEn' | 'group' | 'hidden' | 'deleted' | 'lowAt' | 'sizes' | 'qualities' | 'colours' | 'types'>>;

export const BUILTIN_MATERIALS: Material[] = [
  { id: 'pp', nameHi: 'PP दाना', nameEn: 'PP granules', unit: 'kg', buyUnits: [{ unit: 'bag', factor: 25 }, { unit: 'ton', factor: 1000 }], lowAt: 250, icon: 'package' },
  { id: 'hdpe', nameHi: 'HDPE दाना', nameEn: 'HDPE granules', unit: 'kg', buyUnits: [{ unit: 'bag', factor: 25 }, { unit: 'ton', factor: 1000 }], lowAt: 250, icon: 'package' },
  { id: 'regrind', nameHi: 'पिसा माल (रीग्राइंड)', nameEn: 'Regrind (ground scrap)', unit: 'kg', lowAt: 0, icon: 'shapes' },
  {
    id: 'masterbatch',
    nameHi: 'मास्टरबैच (रंग)',
    nameEn: 'Masterbatch (colour)',
    unit: 'kg',
    buyUnits: [{ unit: 'bag', factor: 25 }],
    colours: ['Red', 'Blue', 'Green', 'Yellow', 'Pink', 'White', 'Black'],
    lowAt: 5,
    icon: 'drop',
  },
  { id: 'carton', nameHi: 'कार्टन (डिब्बा)', nameEn: 'Carton box', unit: 'pcs', lowAt: 50, icon: 'package' },
  { id: 'polybag', nameHi: 'पॉली बैग', nameEn: 'Poly bag', unit: 'kg', lowAt: 5, icon: 'package' },
  { id: 'silicone', nameHi: 'सिलिकॉन स्प्रे', nameEn: 'Silicone spray', unit: 'pcs', lowAt: 5, icon: 'drop' },
  { id: 'hydraulic', nameHi: 'हाइड्रोलिक तेल', nameEn: 'Hydraulic oil', unit: 'L', lowAt: 20, icon: 'drop' },
];

/** Rough weight in kg of one base unit (for mix ratios by weight); null = not by weight. */
export function kgPerUnit(unit: MatUnit): number | null {
  return unit === 'ton' ? 1000 : unit === 'kg' ? 1 : unit === 'bag' ? 50 : unit === 'L' ? 1 : unit === 'ml' ? 0.001 : null;
}

/** Steel bar weight: d²/162 kg per metre (d in mm). "8 mm" → 8. */
export function rodKg(size: string | undefined, count: number, lengthFt: number): number {
  const d = parseFloat(String(size ?? '').replace(/[^\d.]/g, ''));
  if (!(d > 0) || !(count > 0) || !(lengthFt > 0)) return 0;
  return round3(((d * d) / 162) * lengthFt * 0.3048 * count);
}

export type PurchaseStatus = 'ordered' | 'delivered' | 'cancelled';

export interface Purchase {
  id: string;
  /** missing = approved; pending = waits for a stock-order approver before it is ordered / received */
  approval?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  materialId: string;
  materialName: string;
  size?: string;
  qty: number; // in `unit`
  unit: MatUnit;
  baseQty: number; // in the material's stock unit
  rate: number; // ₹ per `unit` (e.g. per bag)
  total: number;
  supplier: string;
  supplierPhone?: string;
  status: PurchaseStatus;
  orderedOn: string; // YYYY-MM-DD
  deliveredOn?: string;
  deliveredQty?: number; // base unit actually received
  truckNo?: string;
  driverName?: string;
  driverPhone?: string;
  note?: string;
  at: string;
  byName: string;
}

/** use = out of stock, opening = stock added by hand, return = given back (corrections) */
export type MoveType = 'use' | 'opening' | 'return';
export interface MaterialMove {
  id: string;
  materialId: string;
  size?: string;
  type: MoveType;
  qty: number; // base unit
  purpose?: 'production' | 'generator' | 'vehicle' | 'adjust' | 'other';
  note?: string;
  refId?: string;
  at: string;
  byName: string;
}

export const stockKey = (materialId: string, size?: string) => (size ? `${materialId}__${size.replace(/[^a-zA-Z0-9]/g, '')}` : materialId);
export const toBase = (m: Material, qty: number, unit: MatUnit) => (unit === m.unit ? qty : qty * (m.buyUnits?.find((u) => u.unit === unit)?.factor ?? 1));
export const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const qtyText = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-IN') : round3(n).toLocaleString('en-IN', { maximumFractionDigits: 3 }));
export const todayISO = () => {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000); // India day
  return d.toISOString().slice(0, 10);
};

// re-read lists after our own saves (low-data mode has no listeners)
let bumpN = 0;
const bumpers = new Set<(n: number) => void>();
export const bumpMaterials = () => {
  bumpN += 1;
  bumpers.forEach((f) => f(bumpN));
};
export function useBump() {
  const [n, setN] = useState(bumpN);
  useEffect(() => {
    bumpers.add(setN);
    return () => {
      bumpers.delete(setN);
    };
  }, []);
  return n;
}

/** Built-in + admin-added materials. */
export function useMaterials() {
  const { lastSync, live } = useStore();
  const bump = useBump();
  const [custom, setCustom] = useState<Material[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [edits, setEdits] = useState<Record<string, MaterialEdit>>({});
  const [stock, setStock] = useState<Record<string, number> | undefined>(undefined);
  const key = `${live ? 0 : lastSync?.getTime() ?? 0}-${bump}`;
  useEffect(() => {
    let alive = true;
    backend
      .getDoc('meta', 'materials')
      .then((d) => {
        if (!alive) return;
        setCustom(((d?.list as Material[]) ?? []).map((m) => ({ ...m, custom: true })));
        setPhotos((d?.photos as Record<string, string>) ?? {});
        setEdits((d?.edits as Record<string, MaterialEdit>) ?? {});
      })
      .catch(() => {});
    backend.getDoc('meta', 'materialStock').then((d) => alive && setStock((d?.stock as Record<string, number>) ?? {})).catch(() => alive && setStock({}));
    return () => {
      alive = false;
    };
  }, [key]);
  const materials = useMemo(
    () => [...BUILTIN_MATERIALS, ...custom].map((m) => withVariants({ ...m, ...edits[m.id], ...(photos[m.id] ? { photoId: photos[m.id] } : {}) })),
    [custom, photos, edits],
  );
  /** for pickers: hidden ones left out */
  const active = useMemo(() => materials.filter((m) => !m.hidden && !m.deleted), [materials]);
  return { materials, active, stock, custom, edits };
}

export function usePurchases(enabled: boolean) {
  const { lastSync, live } = useStore();
  const bump = useBump();
  const [recent, setRecent] = useState<Purchase[] | undefined>(undefined);
  const [open, setOpen] = useState<Purchase[]>([]);
  const [error, setError] = useState('');
  const key = `${live ? 0 : lastSync?.getTime() ?? 0}-${bump}`;
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    backend
      .query('purchases', [], { orderBy: 'createdAt', desc: true, limit: 60 })
      .then((d) => alive && setRecent(d as unknown as Purchase[]))
      .catch((e) => alive && (setRecent([]), setError(String((e as Error)?.message ?? e))));
    // every order still waiting for delivery, however old
    backend
      .query('purchases', [{ field: 'status', op: '==', value: 'ordered' }])
      .then((d) => alive && setOpen((d as unknown as Purchase[]).sort((a, b) => a.orderedOn.localeCompare(b.orderedOn))))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, key]);
  return { recent, open, error };
}

/** ₹ per base unit, from recent delivered purchases (weighted average). Needs purchase access. */
export function useMaterialRates(enabled: boolean) {
  const { recent } = usePurchases(enabled);
  return useMemo(() => {
    const sum: Record<string, { rs: number; q: number }> = {};
    for (const p of recent ?? []) {
      if (p.status !== 'delivered' || !(p.baseQty > 0)) continue;
      const s = (sum[p.materialId] ??= { rs: 0, q: 0 });
      s.rs += p.total;
      s.q += p.baseQty;
    }
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(sum)) if (v.q > 0) out[k] = v.rs / v.q;
    return out;
  }, [recent]);
}

export interface VariantRates {
  /** ₹ per base unit, by stock key; `<materialId>*` = all lines of the material together */
  byKey: Record<string, { avg: number; last: number; on: string }>;
  byMaterial: Record<string, boolean>;
}

/** Buying rates from delivered purchases: weighted average and the latest, per stock line and per material. */
export function useVariantRates(enabled: boolean): VariantRates {
  const { recent } = usePurchases(enabled);
  return useMemo(() => {
    const acc: Record<string, { rs: number; q: number; last: number; on: string }> = {};
    const add = (k: string, p: Purchase) => {
      const a = (acc[k] ??= { rs: 0, q: 0, last: 0, on: '' });
      a.rs += p.total;
      a.q += p.baseQty;
      const day = p.deliveredOn ?? p.orderedOn ?? '';
      if (day >= a.on) [a.last, a.on] = [p.total / p.baseQty, day];
    };
    for (const p of recent ?? []) {
      if (p.status !== 'delivered' || !(p.baseQty > 0)) continue;
      add(stockKey(p.materialId, p.size), p);
      add(`${p.materialId}*`, p);
    }
    const byKey: VariantRates['byKey'] = {};
    const byMaterial: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(acc)) {
      if (!(v.q > 0)) continue;
      byKey[k] = { avg: v.rs / v.q, last: v.last, on: v.on };
      if (k.endsWith('*')) byMaterial[k.slice(0, -1)] = true;
    }
    return { byKey, byMaterial };
  }, [recent]);
}

export function useMaterialMoves() {
  const { lastSync, live } = useStore();
  const bump = useBump();
  const [moves, setMoves] = useState<MaterialMove[]>([]);
  const key = `${live ? 0 : lastSync?.getTime() ?? 0}-${bump}`;
  useEffect(() => {
    let alive = true;
    backend.query('materialMoves', [], { orderBy: 'createdAt', desc: true, limit: 30 }).then((d) => alive && setMoves(d as unknown as MaterialMove[])).catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  return moves;
}

/** Who/when on every entry (rules check byUid and the server time). */
export function useStamp() {
  const { info, member } = useAuth();
  return useCallback(
    () => ({ at: new Date().toISOString(), byUid: info?.uid ?? '', byName: member?.name ?? '', via: { channel: 'app', label: member?.name ?? 'App' }, createdAt: SERVER_TIME }),
    [info, member],
  );
}

export async function commitMaterials(ops: Op[]) {
  await backend.commit(ops);
  bumpMaterials();
}

export const stockInc = (key: string, by: number): Op => ({ kind: 'inc', col: 'meta', id: 'materialStock', path: ['stock', key], by: round3(by) });

export interface PurchaseInput {
  /** made by a stock-order approver: no approval needed */
  approved?: boolean;
  material: Material;
  size?: string;
  qty: number;
  unit: MatUnit;
  rate: number;
  supplier: string;
  supplierPhone?: string;
  delivered: boolean;
  orderedOn: string;
  truckNo?: string;
  driverName?: string;
  driverPhone?: string;
  note?: string;
}

export function purchaseOps(s: Record<string, unknown>, i: PurchaseInput): Op[] {
  const id = newId();
  const baseQty = round3(toBase(i.material, i.qty, i.unit));
  const data: Record<string, unknown> = {
    ...s,
    materialId: i.material.id,
    materialName: `${i.material.nameHi} · ${i.material.nameEn}`,
    qty: i.qty,
    unit: i.unit,
    baseQty,
    rate: i.rate,
    total: Math.round(i.qty * i.rate),
    supplier: i.supplier.trim(),
    status: i.delivered && i.approved ? 'delivered' : 'ordered',
    orderedOn: i.orderedOn,
    approval: i.approved ? 'approved' : 'pending',
  };
  // waiting for approval: it stays an order (no stock) until approved and marked arrived
  if (!i.approved) i = { ...i, delivered: false };
  if (i.size) data.size = i.size;
  if (i.supplierPhone?.trim()) data.supplierPhone = i.supplierPhone.trim();
  if (i.note?.trim()) data.note = i.note.trim();
  if (i.delivered) {
    data.deliveredOn = i.orderedOn;
    data.deliveredQty = baseQty;
  }
  if (i.truckNo?.trim()) data.truckNo = i.truckNo.trim().toUpperCase();
  if (i.driverName?.trim()) data.driverName = i.driverName.trim();
  if (i.driverPhone?.trim()) data.driverPhone = i.driverPhone.trim();
  const ops: Op[] = [{ kind: 'set', col: 'purchases', id, data }];
  if (i.delivered) ops.push(stockInc(stockKey(i.material.id, i.size), baseQty));
  return ops;
}

export function receiveOps(p: Purchase, r: { deliveredOn: string; deliveredQty: number; truckNo?: string; driverName?: string; driverPhone?: string }, byName: string): Op[] {
  const data: Record<string, unknown> = { status: 'delivered', deliveredOn: r.deliveredOn, deliveredQty: round3(r.deliveredQty), deliveredBy: byName, updatedAt: SERVER_TIME };
  if (r.truckNo?.trim()) data.truckNo = r.truckNo.trim().toUpperCase();
  if (r.driverName?.trim()) data.driverName = r.driverName.trim();
  if (r.driverPhone?.trim()) data.driverPhone = r.driverPhone.trim();
  return [{ kind: 'update', col: 'purchases', id: p.id, data }, stockInc(stockKey(p.materialId, p.size), r.deliveredQty)];
}

export const cancelOps = (p: Purchase, byName: string): Op[] => [
  { kind: 'update', col: 'purchases', id: p.id, data: { status: 'cancelled', deliveredBy: byName, updatedAt: SERVER_TIME } },
];

export function moveOps(s: Record<string, unknown>, i: { material: Material; size?: string; type: MoveType; qty: number; purpose?: MaterialMove['purpose']; note?: string; refId?: string }): Op[] {
  const data: Record<string, unknown> = { ...s, materialId: i.material.id, type: i.type, qty: round3(i.qty) };
  if (i.size) data.size = i.size;
  if (i.purpose) data.purpose = i.purpose;
  if (i.note?.trim()) data.note = i.note.trim();
  if (i.refId) data.refId = i.refId;
  return [
    { kind: 'set', col: 'materialMoves', id: newId(), data },
    stockInc(stockKey(i.material.id, i.size), i.type === 'use' ? -i.qty : i.qty),
  ];
}

/** Same as moveOps but by id (used by production use, where the material object may be custom). */
export function moveOpsById(s: Record<string, unknown>, i: { materialId: string; size?: string; type: MoveType; qty: number; purpose?: MaterialMove['purpose']; note?: string; refId?: string }): Op[] {
  const data: Record<string, unknown> = { ...s, materialId: i.materialId, type: i.type, qty: round3(i.qty) };
  if (i.size) data.size = i.size;
  if (i.purpose) data.purpose = i.purpose;
  if (i.note?.trim()) data.note = i.note.trim();
  if (i.refId) data.refId = i.refId;
  return [
    { kind: 'set', col: 'materialMoves', id: newId(), data },
    stockInc(stockKey(i.materialId, i.size), i.type === 'use' ? -i.qty : i.qty),
  ];
}

/** Stock lines to show: one per material, or one per size. */
export function stockLines(materials: Material[], stock: Record<string, number>) {
  return materials.flatMap((m) => {
    if (!m.sizes?.length) return [{ m, size: undefined as string | undefined, qty: stock[m.id] ?? 0 }];
    const held = m.sizes.map((size) => ({ m, size: size as string | undefined, qty: stock[stockKey(m.id, size)] ?? 0 })).filter((l) => l.qty !== 0);
    // stock entered before type/colour was set stays visible on its own line
    if (stock[m.id]) held.unshift({ m, size: undefined, qty: stock[m.id] });
    return held.length ? held : [{ m, size: undefined as string | undefined, qty: 0 }];
  });
}
