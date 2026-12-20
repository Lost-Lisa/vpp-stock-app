// Machines on the shop floor (admin keeps the list). Production entries record which machine made them,
// so Reports can show output per machine. Firestore: settings/machines {list: Machine[]}.
import { useCallback, useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../lib/backend';
import { bumpMaterials, useBump } from './materials';

export interface Machine {
  id: string;
  name: string;
  /** retired machines stay for old reports but are not offered */
  active: boolean;
  /** clamp force, for matching moulds */
  tonnage?: number;
  /** ₹ per hour charged for a trial on this machine */
  ratePerHour?: number;
}

export function useMachines() {
  const bump = useBump();
  const [list, setList] = useState<Machine[] | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    backend
      .getDoc('settings', 'machines')
      .then((d) => alive && setList(((d?.list as Machine[]) ?? []).slice()))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [bump]);
  const save = useCallback(async (next: Machine[]) => {
    await backend.commit([{ kind: 'set', col: 'settings', id: 'machines', data: { list: next.slice(0, 40), updatedAt: SERVER_TIME } }]);
    bumpMaterials();
  }, []);
  return { machines: list, active: (list ?? []).filter((m) => m.active), save };
}
