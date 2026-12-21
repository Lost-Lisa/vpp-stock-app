// Accountability: anything that happened outside the normal flow is written down as a flag
// (who, what, when, link). An approver reads it and marks it explained with a note. Nothing is deleted.
import { useCallback, useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { newId } from '../lib/format';
import { Op } from '../lib/backend/types';
import { useAuth } from './auth';
import { bumpMaterials, useBump } from './materials';

export type FlagKind =
  | 'negMaterial' // production used more raw material than in stock
  | 'noMaterial' // production saved without using raw material
  | 'negStock' // goods went below zero
  | 'lockReleased' // a reserved bag was released
  | 'upiMismatch' // payment slip amount / name differs
  | 'dupUtr' // payment reference used before
  | 'lateDelivery' // approved bill not delivered in time
  | 'stockCheck'; // counted stock differs from the books

export interface Flag {
  id: string;
  kind: FlagKind;
  text: string;
  /** where to look: e.g. { col: 'movements', id } */
  ref?: { col: string; id: string } | null;
  at: string;
  byUid: string;
  byName: string;
  explained?: boolean;
  explainedBy?: string;
  note?: string;
}

/** The op that writes a flag, to put in the same save as the thing it is about. */
export function flagOp(stamp: Record<string, unknown>, kind: FlagKind, text: string, ref?: { col: string; id: string }): Op {
  return { kind: 'set', col: 'flags', id: `f-${newId()}`, data: { ...stamp, kind, text: text.slice(0, 300), ref: ref ?? null, explained: false } };
}

export function useFlags(enabled: boolean) {
  const bump = useBump();
  const { member } = useAuth();
  const [list, setList] = useState<Flag[] | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    backend
      .query('flags', [], { limit: 300, orderBy: 'at', desc: true })
      .then((d) => alive && setList((d as unknown as Flag[]).filter((f) => !f.explained).sort((a, b) => b.at.localeCompare(a.at))))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [enabled, bump]);
  const explain = useCallback(
    async (f: Flag, note: string) => {
      await backend.commit([{ kind: 'update', col: 'flags', id: f.id, data: { explained: true, explainedBy: member?.name ?? '', explainedAt: new Date().toISOString(), note: note.slice(0, 300), updatedAt: SERVER_TIME } }]);
      bumpMaterials();
    },
    [member],
  );
  return { flags: list, explain };
}

/** Admin switch: block anything that would take stock (goods or raw material) below zero. */
export function useStockRules() {
  const bump = useBump();
  const [blockNegative, setBN] = useState(false);
  const [blockDupUtr, setBD] = useState(false);
  useEffect(() => {
    let alive = true;
    backend
      .getDoc('settings', 'production')
      .then((d) => {
        if (!alive) return;
        setBN(d?.blockNegative === true);
        setBD(d?.blockDupUtr === true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [bump]);
  const save = useCallback(async (on: boolean) => {
    await backend.commit([{ kind: 'set', col: 'settings', id: 'production', data: { blockNegative: on, updatedAt: SERVER_TIME }, merge: true }]);
    setBN(on);
    bumpMaterials();
  }, []);
  const saveDup = useCallback(async (on: boolean) => {
    await backend.commit([{ kind: 'set', col: 'settings', id: 'production', data: { blockDupUtr: on, updatedAt: SERVER_TIME }, merge: true }]);
    setBD(on);
    bumpMaterials();
  }, []);
  return { blockNegative, setBlockNegative: save, blockDupUtr, setBlockDupUtr: saveDup };
}
