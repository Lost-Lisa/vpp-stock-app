import { useCallback, useRef, useState } from 'react';
import { errorText } from './backend';

/** Runs an async save, tracks busy/error so forms can show server messages and block double-taps. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);

  const run = useCallback(async (fn: () => Promise<void>): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  return { run, busy, error, clearError: () => setError('') };
}
