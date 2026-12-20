// Storage areas for bags: rooms/racks the firm names itself, plus a fixed Dustbin / Recycle area.
// Firestore: settings/storage {areas: Area[]}; each bag carries `area` (id) and the move is kept in
// bagMoves (kind 'place') so the tag history shows where a bag went and who moved it.
import { useCallback, useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { Bag, bagChange, useBagActions } from './bags';
import { bumpMaterials, useBump } from './materials';
import type { Op } from '../lib/backend/types';

export interface Area {
  id: string;
  name: string;
  /** removed areas stay so old history still reads */
  active: boolean;
}

/** Bags here are rejects / waste for regrinding: never auto-picked for a sale. */
export const BIN: Area = { id: 'bin', name: 'Dustbin / Recycle', active: true };

export function useAreas() {
  const bump = useBump();
  const [list, setList] = useState<Area[] | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    backend
      .getDoc('settings', 'storage')
      .then((d) => alive && setList(((d?.areas as Area[]) ?? []).slice()))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [bump]);
  const save = useCallback(async (next: Area[]) => {
    await backend.commit([{ kind: 'set', col: 'settings', id: 'storage', data: { areas: next.slice(0, 60), updatedAt: SERVER_TIME } }]);
    bumpMaterials();
  }, []);
  const all = [...(list ?? []), BIN];
  const nameOf = (id?: string | null) => (id ? all.find((a) => a.id === id)?.name ?? id : '');
  return { areas: list, active: (list ?? []).filter((a) => a.active), all, nameOf, save };
}

export function useMoveBags() {
  const { actor } = useBagActions();
  return useCallback(
    async (bags: Bag[], area: string | null, areaName: string) => {
      const a = actor();
      const ops: Op[] = [];
      for (const b of bags) {
        if ((b.area ?? null) === area) continue;
        ops.push(...bagChange(a, b, { area, areaAt: a.at }, { kind: 'place', qty: b.qty, productId: b.productId, note: area ? areaName : 'No place' }));
      }
      for (let i = 0; i < ops.length; i += 400) await backend.commit(ops.slice(i, i + 400));
      bumpMaterials();
    },
    [actor],
  );
}
