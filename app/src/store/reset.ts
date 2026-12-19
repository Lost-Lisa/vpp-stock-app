// Admin tools for the two copies of the data: seeding the test copy and resetting either copy.
// A reset of LIVE data first copies every document it removes to backups/{id}/… (admin-only).
import { getEnv } from '../lib/env';
import { backend, Doc, DocData, envCol, liveBackend, Op, SERVER_TIME } from '../lib/backend';
import { newId } from '../lib/format';
import { todayKey } from './auth';
import { BUILTIN_GROUPS, BUILTIN_PRODUCTS } from './catalog';
import { rebuildAll } from './rebuild';

export type ResetGroup = 'stock' | 'sales' | 'payments' | 'expenses' | 'people';

export const RESET_GROUPS: { id: ResetGroup; hi: string; en: string }[] = [
  { id: 'stock', hi: 'स्टॉक और उत्पादन (स्टॉक शून्य)', en: 'Stock & production (stock to zero)' },
  { id: 'sales', hi: 'बिक्री, ऑर्डर और डिलीवरी', en: 'Sales, orders & deliveries' },
  { id: 'payments', hi: 'प्राप्त भुगतान', en: 'Payments received' },
  { id: 'expenses', hi: 'खर्च और साझेदार हिसाब', en: 'Expenses & partner dues' },
  { id: 'people', hi: 'ग्राहक और ड्राइवर', en: 'Customers & drivers' },
];

const strip = (d: Doc): DocData => {
  const { id: _id, ...rest } = d;
  return rest;
};

async function chunked(ops: Op[], size = 400) {
  for (let i = 0; i < ops.length; i += size) await liveBackend.commit(ops.slice(i, i + size));
}

/** Creates the test copy's starting point (products, prices, partners, zero totals) from live. */
export async function seedTest(startDay: string, force = false): Promise<void> {
  if (getEnv() !== 'test') return;
  if (!force && (await backend.getDoc('meta', 'catalog'))) return;
  const [cat, prices, partners] = await Promise.all([
    liveBackend.getDoc('meta', 'catalog'),
    liveBackend.getDoc('meta', 'prices'),
    liveBackend.query('partners', []),
  ]);
  await backend.commit([
    { kind: 'set', col: 'meta', id: 'catalog', data: { products: (cat?.products as unknown[]) ?? JSON.parse(JSON.stringify(BUILTIN_PRODUCTS)), groups: (cat?.groups as unknown[]) ?? JSON.parse(JSON.stringify(BUILTIN_GROUPS)), updatedAt: SERVER_TIME } },
    { kind: 'set', col: 'meta', id: 'prices', data: { prices: (prices?.prices as DocData) ?? {}, deliveryFee: (prices?.deliveryFee as number) ?? 0 } },
    { kind: 'set', col: 'meta', id: 'stock', data: { stock: {}, since: startDay, resetAt: new Date().toISOString() } },
    { kind: 'set', col: 'meta', id: 'partnerTotals', data: { partners: {}, since: startDay } },
    { kind: 'set', col: 'meta', id: 'money', data: { sold: 0, paid: 0, since: startDay } },
    ...partners.map((p) => ({ kind: 'set' as const, col: 'partners', id: p.id, data: { nameHi: p.nameHi, roleHi: p.roleHi, roleEn: p.roleEn } })),
  ]);
}

/**
 * Deletes the chosen kinds of entries from the data copy this device uses, then recounts all
 * totals. Products, prices, partners, people and logins are never touched.
 * Returns the backup id for a live reset.
 */
export async function resetData(groups: ResetGroup[], startDay: string, by: { uid: string; name: string }): Promise<{ removed: number; backupId?: string }> {
  const env = getEnv();
  const g = new Set(groups);
  const plan: { col: string; keep?: (d: Doc) => boolean }[] = [];
  if (g.has('stock')) plan.push({ col: 'movements' });
  else if (g.has('sales')) plan.push({ col: 'movements', keep: (d) => d.type !== 'sale' });
  if (g.has('sales')) plan.push({ col: 'sales' }, { col: 'deliveries' });
  if (g.has('payments')) plan.push({ col: 'payments' });
  if (g.has('expenses')) plan.push({ col: 'expenses' }, { col: 'repayments' });
  if (g.has('people')) plan.push({ col: 'customers' }, { col: 'drivers' });
  if (!plan.length) return { removed: 0 };

  const entries = await Promise.all(plan.map(async (p) => ({ col: p.col, docs: (await backend.query(p.col, [])).filter((d) => !p.keep?.(d)) })));
  // chart totals are recounted from what is left
  const derived = await Promise.all(['stockDays', 'stockMonths', 'moneyDays', 'moneyMonths'].map(async (col) => ({ col, docs: await backend.query(col, []) })));

  const removed = entries.reduce((n, e) => n + e.docs.length, 0);
  let backupId: string | undefined;
  const ops: Op[] = [];
  if (env === 'live') {
    backupId = `${todayKey()}-${newId().slice(0, 6)}`;
    await liveBackend.commit([
      {
        kind: 'set',
        col: 'backups',
        id: backupId,
        data: { at: new Date().toISOString(), byUid: by.uid, byName: by.name, groups, counts: Object.fromEntries(entries.map((e) => [e.col, e.docs.length])), createdAt: SERVER_TIME },
      },
    ]);
    for (const e of entries) for (const d of e.docs) ops.push({ kind: 'set', col: `backups/${backupId}/${e.col}`, id: d.id, data: strip(d) });
  }
  for (const e of [...entries, ...derived]) for (const d of e.docs) ops.push({ kind: 'delete', col: envCol(e.col), id: d.id });
  await chunked(ops);
  await rebuildAll(startDay, backend, new Date().toISOString());
  return { removed, backupId };
}
