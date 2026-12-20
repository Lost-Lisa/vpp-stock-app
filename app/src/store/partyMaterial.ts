// Material that belongs to a party (customer / vendor) and is kept with us for job work or trials. It is
// not our stock: a register per party (GST job work: received, used, returned, scrap, with challan no.).
// Firestore: partyMaterial/{id} moves; balance = in − used − returned − scrap.
import { useCallback, useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { Op } from '../lib/backend/types';
import { newId } from '../lib/format';
import { useAuth } from './auth';
import { bumpMaterials, useBump } from './materials';

export type PartyMoveKind = 'in' | 'used' | 'return' | 'scrap';
export const PARTY_MOVES: { id: PartyMoveKind; hi: string; en: string; sign: 1 | -1 }[] = [
  { id: 'in', hi: 'पार्टी से आया', en: 'Received from party', sign: 1 },
  { id: 'used', hi: 'काम में लगा', en: 'Used', sign: -1 },
  { id: 'return', hi: 'पार्टी को वापस', en: 'Returned to party', sign: -1 },
  { id: 'scrap', hi: 'स्क्रैप / वेस्ट', en: 'Scrap / waste', sign: -1 },
];

export interface PartyMove {
  id: string;
  party: string;
  /** e.g. "PP granules · Natural" (free text, so any party material fits) */
  material: string;
  kind: PartyMoveKind;
  qty: number;
  unit: string;
  challan?: string;
  trialId?: string;
  note?: string;
  at: string;
  byName?: string;
}

export interface PartyStock {
  party: string;
  lines: { material: string; unit: string; qty: number; inQty: number }[];
}

export const partyMoveOp = (m: Omit<PartyMove, 'id' | 'at' | 'byName'>, who: { uid: string; name: string }): Op => ({
  kind: 'set',
  col: 'partyMaterial',
  id: newId(),
  data: { ...m, party: m.party.trim(), material: m.material.trim(), at: new Date().toISOString(), byUid: who.uid, byName: who.name, via: { channel: 'app', label: who.name }, createdAt: SERVER_TIME },
});

export function usePartyMaterial(enabled: boolean) {
  const bump = useBump();
  const { info, member } = useAuth();
  const [moves, setMoves] = useState<PartyMove[] | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    backend
      .query('partyMaterial', [])
      .then((d) => alive && setMoves((d as unknown as PartyMove[]).sort((a, b) => b.at.localeCompare(a.at))))
      .catch(() => alive && setMoves([]));
    return () => {
      alive = false;
    };
  }, [enabled, bump]);

  const stocks: PartyStock[] | undefined = moves
    ? [...new Set(moves.map((m) => m.party))].sort().map((party) => {
        const map = new Map<string, { material: string; unit: string; qty: number; inQty: number }>();
        for (const m of moves.filter((x) => x.party === party)) {
          const k = `${m.material.toLowerCase()}|${m.unit}`;
          const l = map.get(k) ?? { material: m.material, unit: m.unit, qty: 0, inQty: 0 };
          const sign = PARTY_MOVES.find((x) => x.id === m.kind)?.sign ?? 1;
          l.qty = Math.round((l.qty + sign * m.qty) * 1000) / 1000;
          if (m.kind === 'in') l.inQty += m.qty;
          map.set(k, l);
        }
        return { party, lines: [...map.values()] };
      })
    : undefined;

  const add = useCallback(
    async (m: Omit<PartyMove, 'id' | 'at' | 'byName'>) => {
      await backend.commit([partyMoveOp(m, { uid: info?.uid ?? '', name: member?.name ?? '' })]);
      bumpMaterials();
    },
    [info, member],
  );
  return { moves, stocks, add };
}
