import { groupOf } from './catalog';
// Raw material per product ("recipe"): for a batch (e.g. 1,000 mugs or 1,000 caps) how much of each
// raw material (granules, masterbatch, packing), labour and other running cost. A product can have
// several variants (different mix). When production is added, the chosen variant is scaled to the
// quantity and taken out of raw material stock automatically; the admin can correct it later
// (+ take more / − give back), and every change is kept.
//
// Firestore (business data):
//   recipes/{id}    productId, name, batchQty, items[], labour, costs, isDefault
//   prodUse/{movementId}  what one production entry used: lines, labour, cost, edits[]
import { useEffect, useMemo, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { Op } from '../lib/backend/types';
import { newId } from '../lib/format';
import { kgPerUnit, Material, moveOpsById, qtyText, round3, UNIT_TEXT, useBump } from './materials';
import { useStore } from './store';

export interface RecipeItem {
  materialId: string;
  size?: string;
  /** base unit of the material, per batch */
  qty: number;
  /** steel bars entered as pieces × length */
  rods?: number;
  lengthFt?: number;
}

export interface Recipe {
  id: string;
  productId: string;
  name: string; // variant: "Standard", "Strong mix"…
  batchQty: number; // pieces this recipe makes
  items: RecipeItem[];
  labour?: number; // workers per batch
  labourCost?: number; // ₹ per batch
  otherCost?: number; // ₹ per batch (electricity, mould upkeep…)
  isDefault?: boolean;
  note?: string;
}

export interface UseLine {
  materialId: string;
  size?: string;
  qty: number; // base unit
}

export interface ProdUse {
  id: string; // = movement id
  productId: string;
  productName: string;
  qty: number;
  recipeId?: string;
  recipeName?: string;
  lines: UseLine[];
  labour?: number;
  labourCost?: number;
  otherCost?: number;
  /** ₹ per base unit at the time (only when the person could see purchase rates) */
  rates?: Record<string, number>;
  edits?: { at: string; byName: string; changes: string }[];
  reversed?: boolean;
  at: string;
  byName: string;
}

const useKey = () => {
  const { lastSync, live } = useStore();
  const bump = useBump();
  return `${live ? 0 : lastSync?.getTime() ?? 0}-${bump}`;
};

export function useRecipes() {
  const key = useKey();
  const [list, setList] = useState<Recipe[] | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    backend.query('recipes', []).then((d) => alive && setList(d as unknown as Recipe[])).catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [key]);
  return list;
}

export function useProdUses(limit = 30) {
  const key = useKey();
  const [list, setList] = useState<ProdUse[] | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    backend.query('prodUse', [], { orderBy: 'createdAt', desc: true, limit }).then((d) => alive && setList(d as unknown as ProdUse[])).catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [key, limit]);
  return list;
}

/** A recipe made for a whole product group is stored with productId `g:<groupId>` and serves every colour. */
export const groupKey = (groupId: string) => `g:${groupId}`;
const byDefault = (a: Recipe, b: Recipe) => Number(!!b.isDefault) - Number(!!a.isDefault) || a.name.localeCompare(b.name);
/** Recipes for a product: its own (colour-specific) first, then its group's. Pass a group key for the group's only. */
export const recipesFor = (all: Recipe[] | undefined, productId: string) => {
  if (productId.startsWith('g:')) return (all ?? []).filter((r) => r.productId === productId).sort(byDefault);
  const own = (all ?? []).filter((r) => r.productId === productId).sort(byDefault);
  const group = (all ?? []).filter((r) => r.productId === groupKey(groupOf(productId).id)).sort(byDefault);
  return [...own, ...group];
};

/** Scale a recipe to a quantity of pieces. */
export function scale(r: Recipe, qty: number) {
  const f = r.batchQty > 0 ? qty / r.batchQty : 0;
  return {
    lines: r.items.filter((i) => i.qty > 0).map((i) => ({ materialId: i.materialId, size: i.size, qty: round3(i.qty * f) })),
    labour: r.labour ? Math.max(1, Math.round(r.labour * f)) : 0,
    labourCost: r.labourCost ? Math.round(r.labourCost * f) : 0,
    otherCost: r.otherCost ? Math.round(r.otherCost * f) : 0,
  };
}

/** "Cement 1 : Fly ash 6.4 : Stone dust 2" by weight (smallest = 1). */
export function ratioText(items: RecipeItem[], materials: Material[], bi: (h: string, e: string) => string) {
  const parts = items
    .map((i) => {
      const m = materials.find((x) => x.id === i.materialId);
      const k = m ? kgPerUnit(m.unit) : null;
      return m && k && i.qty > 0 ? { name: bi(m.nameHi, m.nameEn), kg: i.qty * k } : null;
    })
    .filter((x): x is { name: string; kg: number } => !!x);
  if (parts.length < 2) return '';
  const min = Math.min(...parts.map((p) => p.kg));
  return parts
    .sort((a, b) => a.kg - b.kg)
    .map((p) => `${p.name} ${round(p.kg / min)}`)
    .join(' : ');
}
/** ₹ with paise, for per-piece costs (₹3.80). */
export const rupee2 = (n: number) => `₹${(Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Per-piece amount in a readable unit: small tons as kg, small litres as ml. */
export function perPieceText(qty: number, unit: string, bi: (h: string, e: string) => string) {
  if (unit === 'kg' && qty < 1) return bi(`${qtyText(round3(qty * 1000))} ग्राम`, `${qtyText(round3(qty * 1000))} g`);
  if (unit === 'ton' && qty < 1) return bi(`${qtyText(round3(qty * 1000))} किलो`, `${qtyText(round3(qty * 1000))} kg`);
  if (unit === 'L' && qty < 1) return bi(`${qtyText(round3(qty * 1000))} मि.ली.`, `${qtyText(round3(qty * 1000))} ml`);
  if (unit === 'bag' && qty < 1) return bi(`${qtyText(round3(qty * 50))} किलो`, `${qtyText(round3(qty * 50))} kg`);
  const u = UNIT_TEXT[unit as keyof typeof UNIT_TEXT] ?? UNIT_TEXT.kg;
  return bi(`${qtyText(round3(qty))} ${u.hi}`, `${qtyText(round3(qty))} ${u.en}`);
}

const round = (n: number) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

/** Running cost: materials at their rates + labour + other. */
export function runningCost(lines: UseLine[], rates: Record<string, number>, extra: { labourCost?: number; otherCost?: number }) {
  let material = 0;
  let missing = 0;
  for (const l of lines) {
    if (!(l.qty > 0)) continue;
    const r = rates[l.materialId];
    if (r === undefined) missing++;
    else material += l.qty * r;
  }
  const total = material + (extra.labourCost ?? 0) + (extra.otherCost ?? 0);
  return { material: Math.round(material), total: Math.round(total), missing };
}

export function lineText(l: UseLine, materials: Material[], bi: (h: string, e: string) => string) {
  const m = materials.find((x) => x.id === l.materialId);
  const u = UNIT_TEXT[m?.unit ?? 'kg'];
  return `${m ? bi(m.nameHi, m.nameEn) : l.materialId}${l.size ? ` ${l.size}` : ''}: ${qtyText(l.qty)} ${bi(u.hi, u.en)}`;
}

export function recipeOps(r: Recipe, others: Recipe[]): Op[] {
  const clean = (n?: number) => (n && n > 0 ? round3(n) : 0);
  const data: Record<string, unknown> = {
    productId: r.productId,
    name: r.name.trim() || 'Standard',
    batchQty: Math.round(r.batchQty),
    items: r.items.filter((i) => i.qty > 0).map((i) => ({ materialId: i.materialId, qty: round3(i.qty), ...(i.size ? { size: i.size } : {}), ...(i.rods ? { rods: i.rods, lengthFt: i.lengthFt ?? 0 } : {}) })),
    labour: clean(r.labour),
    labourCost: clean(r.labourCost),
    otherCost: clean(r.otherCost),
    isDefault: !!r.isDefault,
    note: r.note?.trim() ?? '',
    updatedAt: SERVER_TIME,
  };
  const ops: Op[] = [{ kind: 'set', col: 'recipes', id: r.id, data }];
  // only one default per product
  if (r.isDefault) for (const o of others) if (o.id !== r.id && o.productId === r.productId && o.isDefault) ops.push({ kind: 'update', col: 'recipes', id: o.id, data: { isDefault: false, updatedAt: SERVER_TIME } });
  return ops;
}

export const newRecipeId = () => `rc-${newId()}`;

export interface UsePlan {
  recipe?: Recipe;
  lines: UseLine[];
  labour: number;
  labourCost: number;
  otherCost: number;
  rates?: Record<string, number>;
}

/** Everything one production entry uses, written in the same save as the production itself. */
export function prodUseOps(s: Record<string, unknown>, movementId: string, product: { id: string; name: string }, qty: number, plan: UsePlan): Op[] {
  const data: Record<string, unknown> = {
    ...s,
    productId: product.id,
    productName: product.name,
    qty,
    lines: plan.lines.map((l) => ({ materialId: l.materialId, qty: round3(l.qty), ...(l.size ? { size: l.size } : {}) })),
    labour: plan.labour,
    labourCost: plan.labourCost,
    otherCost: plan.otherCost,
    edits: [],
  };
  if (plan.recipe) {
    data.recipeId = plan.recipe.id;
    data.recipeName = plan.recipe.name;
  }
  if (plan.rates && Object.keys(plan.rates).length) data.rates = Object.fromEntries(Object.entries(plan.rates).map(([k, v]) => [k, Math.round(v * 100) / 100]));
  const ops: Op[] = [
    { kind: 'set', col: 'prodUse', id: movementId, data },
    // first, so every stock change in this save carries it (rules: production only takes stock out
    // together with a new production entry)
    { kind: 'set', col: 'meta', id: 'materialStock', data: { lastUse: movementId }, merge: true },
  ];
  for (const l of plan.lines) if (l.qty > 0) ops.push(...moveOpsById(s, { materialId: l.materialId, size: l.size, type: 'use', qty: l.qty, purpose: 'production', note: `${product.name} ${qty}`, refId: movementId }));
  return ops;
}

/**
 * Admin correction: new amounts for each line. Differences go back into stock (return) or come out
 * (use); the record keeps the new lines and a note of what changed, who, and when.
 */
export function prodUseEditOps(s: Record<string, unknown>, p: ProdUse, next: UseLine[], byName: string, materials: Material[], bi: (h: string, e: string) => string, reverse = false): Op[] {
  const key = (l: { materialId: string; size?: string }) => `${l.materialId}|${l.size ?? ''}`;
  const before = new Map(p.lines.map((l) => [key(l), l.qty]));
  const after = new Map((reverse ? [] : next).map((l) => [key(l), l.qty]));
  const ops: Op[] = [];
  const changes: string[] = [];
  for (const k of new Set([...before.keys(), ...after.keys()])) {
    const [materialId, size] = k.split('|');
    const d = round3((after.get(k) ?? 0) - (before.get(k) ?? 0));
    if (Math.abs(d) < 1e-9) continue;
    ops.push(...moveOpsById(s, { materialId, size: size || undefined, type: d > 0 ? 'use' : 'return', qty: Math.abs(d), purpose: 'adjust', note: `${p.productName} ${p.qty}`, refId: p.id }));
    changes.push(`${d > 0 ? '+' : '−'}${lineText({ materialId, size: size || undefined, qty: Math.abs(d) }, materials, bi)}`);
  }
  if (!ops.length) return [];
  const lines = reverse ? [] : next.filter((l) => l.qty > 0).map((l) => ({ materialId: l.materialId, qty: round3(l.qty), ...(l.size ? { size: l.size } : {}) }));
  const edits = [...(p.edits ?? []), { at: new Date().toISOString(), byName, changes: (reverse ? `${bi('पूरा वापस', 'Reversed all')}: ` : '') + changes.join(', ') }].slice(-30);
  ops.unshift({ kind: 'update', col: 'prodUse', id: p.id, data: { lines, edits, reversed: reverse, editedAt: SERVER_TIME } });
  return ops;
}

/** Labels for a recipe row in lists. */
export function useRecipeSummary(r: Recipe | undefined, materials: Material[], bi: (h: string, e: string) => string) {
  return useMemo(() => (r ? r.items.map((i) => lineText(i, materials, bi)).join(' · ') : ''), [r, materials, bi]);
}
