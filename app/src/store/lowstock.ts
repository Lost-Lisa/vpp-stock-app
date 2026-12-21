// Low stock for the Notifications page: finished goods below their "low at" level (refill = production)
// and raw material below its "low at" level (refill = a pre-filled purchase: suggested qty, last supplier and rate).
import { useMemo } from 'react';
import { groupIN } from '../lib/format';
import { PRODUCTS } from './catalog';
import { stockKey, useMaterials } from './materials';
import { stockOf } from './selectors';
import { useStore } from './store';

export interface LowItem {
  key: string;
  kind: 'goods' | 'material';
  id: string;
  title: string;
  sub: string;
  /** suggested refill: back up to twice the low level */
  suggest: number;
}

export function useLowStock(): LowItem[] {
  const { data } = useStore();
  const { materials, stock } = useMaterials();
  return useMemo(() => {
    const out: LowItem[] = [];
    for (const p of PRODUCTS) {
      const have = stockOf(data, p.id);
      if (p.lowStockAt > 0 && have < p.lowStockAt)
        out.push({ key: `g${p.id}`, kind: 'goods', id: p.id, title: p.nameEn, sub: `${groupIN(have)} pcs left · low below ${groupIN(p.lowStockAt)}`, suggest: Math.max(0, p.lowStockAt * 2 - have) });
    }
    for (const m of materials) {
      if (m.hidden || m.deleted || !(m.lowAt > 0) || !stock) continue;
      const have = (m.sizes ?? []).reduce((s, v) => s + (stock[stockKey(m.id, v)] ?? 0), stock[stockKey(m.id)] ?? 0);
      if (have <= m.lowAt)
        out.push({ key: `m${m.id}`, kind: 'material', id: m.id, title: m.nameEn, sub: `${groupIN(have)} ${m.unit} left · low at ${groupIN(m.lowAt)}`, suggest: Math.max(1, Math.ceil(m.lowAt * 2 - have)) });
    }
    return out;
  }, [data, materials, stock]);
}
