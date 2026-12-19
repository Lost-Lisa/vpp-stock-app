// Database upgrades, run once by the first admin who opens a newer app.
// RULES: only add new collections/fields with safe defaults. Never rename or delete,
// so older apps (and the Google Sheet export) keep working on the same data.
import { APP_SCHEMA } from '../config/firebase';
import { liveBackend as backend, SERVER_TIME } from '../lib/backend';
import { ADDED_LATER, BUILTIN_PRODUCTS, resolveGroups, STD } from './catalog';
import { Product, ProductGroup } from './types';
import { rebuildAll } from './rebuild';

type Migration = (startDay: string) => Promise<void>;

/** MIGRATIONS[n] upgrades a database from schemaVersion n to n + 1. */
export const MIGRATIONS: Record<number, Migration> = {
  // 1 → 2: price list, money totals, customer dues/search fields, daily + monthly totals for charts.
  1: async (startDay) => {
    const existing = await backend.getDoc('meta', 'prices');
    if (!existing) {
      const prices: Record<string, number> = {};
      for (const p of BUILTIN_PRODUCTS) if (p.defaultRate) prices[p.id] = p.defaultRate;
      await backend.commit([{ kind: 'set', col: 'meta', id: 'prices', data: { prices, deliveryFee: 0 } }]);
    }
    await rebuildAll(startDay, backend);
  },
  // 2 → 3: products move into the database (meta/catalog) so the admin can add and edit them.
  // The old "RCC Fencing Pillar" keeps its id, stock and history and becomes the 7 ft pillar;
  // "RCC Fencing Pillar 6 ft" is new. Apps older than schema 3 show "update the app".
  2: async () => {
    const existing = await backend.getDoc('meta', 'catalog');
    if (existing) return;
    await backend.commit([{ kind: 'set', col: 'meta', id: 'catalog', data: { products: JSON.parse(JSON.stringify(BUILTIN_PRODUCTS)), updatedAt: SERVER_TIME } }]);
  },
  // 3 → 4: groups (Mug 1L, 96 Cap …) with quality batches. Every colour keeps its id, stock, rate
  // and history; it only gains groupId + batchId (standard batch). Nothing is removed or renamed.
  3: async () => {
    const cat = await backend.getDoc('meta', 'catalog');
    if (!cat) return;
    const products = ((cat.products as Product[]) ?? []).map((p) => ({ ...p }));
    const saved = (cat.groups as ProductGroup[] | undefined) ?? null;
    const { groups, byProduct } = resolveGroups(products, saved);
    for (const p of products) {
      if (!p.groupId) p.groupId = byProduct.get(p.id);
      if (!p.batchId) p.batchId = STD;
    }
    await backend.commit([
      { kind: 'update', col: 'meta', id: 'catalog', data: { products: JSON.parse(JSON.stringify(products)), groups: JSON.parse(JSON.stringify(groups)), updatedAt: SERVER_TIME } },
    ]);
  },
};

/**
 * Adds new built-in products to a database that already has its own product list. Each id is
 * added once and remembered in `seeded`, so a product the admin hid or removed never comes back.
 */
export async function topUpCatalog(): Promise<void> {
  const cat = await backend.getDoc('meta', 'catalog');
  if (!cat) return;
  const products = (cat.products as { id: string }[]) ?? [];
  const seeded = (cat.seeded as string[]) ?? [];
  const add = ADDED_LATER.filter((id) => !seeded.includes(id) && !products.some((p) => p.id === id));
  const mark = ADDED_LATER.filter((id) => !seeded.includes(id));
  if (!mark.length) return;
  const extra = BUILTIN_PRODUCTS.filter((p) => add.includes(p.id));
  await backend.commit([
    { kind: 'update', col: 'meta', id: 'catalog', data: { products: JSON.parse(JSON.stringify([...products, ...extra])), seeded: [...seeded, ...mark], updatedAt: SERVER_TIME } },
  ]);
}

export async function runMigrations(from: number, startDay: string): Promise<void> {
  for (let v = from; v < APP_SCHEMA; v++) {
    const step = MIGRATIONS[v];
    if (step) await step(startDay);
    await backend.commit([{ kind: 'update', col: 'meta', id: 'app', data: { schemaVersion: v + 1 } }]);
  }
}
