// Production still under approval: counted in stock but not sellable yet. Kept apart from the store to avoid an import cycle.
import { backend } from '../lib/backend';
import { Movement } from './types';

/** Pieces per product from production entries still under approval. */
export async function pendingProduction(): Promise<Record<string, number>> {
  const list = (await backend.query('movements', [{ field: 'approval', op: '==' as const, value: 'pending' }]).catch(() => [])) as unknown as Movement[];
  const out: Record<string, number> = {};
  for (const m of list) if (m.type === 'production') out[m.productId] = (out[m.productId] ?? 0) + m.qty;
  return out;
}
