import { Platform } from 'react-native';
import { createDemoBackend } from './demo';
import { getEnv } from '../env';
import { isOnline, OFFLINE_MSG } from '../online';
import { createFirebaseBackend } from './firebase';
import { firebaseReady } from '../../config/firebase';
import { AppError, Backend, Op } from './types';

/** Website: add ?demo=1 to try the app with data kept only in this browser. */
const wantDemo = (): boolean => {
  // no Firebase project filled in yet (config/firebase.ts): the app can only run on demo data
  if (!firebaseReady) return true;
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('demo') === '1') window.localStorage.setItem('ae-demo', '1');
    if (q.get('demo') === '0') window.localStorage.removeItem('ae-demo');
    return window.localStorage.getItem('ae-demo') === '1';
  } catch {
    return false;
  }
};

/**
 * No internet → refuse every save and every device command right away, instead of letting them
 * wait in a queue and land later when nobody expects it.
 */
const offline = () => Promise.reject(new AppError('unavailable', OFFLINE_MSG));
const guard = (b: Backend): Backend => ({
  ...b,
  commit: (ops) => (isOnline() ? b.commit(ops) : offline()),
  call: (name, data) => (isOnline() ? b.call(name, data) : offline()),
});

/** Talks to the real (live) data always: logins, migrations, backups. */
export const liveBackend: Backend = guard(wantDemo() ? createDemoBackend() : createFirebaseBackend());

// Shared by live and test: people, logins, product photos (immutable), backups.
// Firm settings (weather place) are always the real ones.
const SHARED = new Set(['users', 'profiles', 'productPhotos', 'backups', 'settings', 'stats', 'public']);
/** Path of a collection in the data copy this device is using. */
export const envCol = (col: string, id?: string): string =>
  getEnv() === 'test' && !SHARED.has(col) && !(col === 'meta' && id === 'app') ? `test/env/${col}` : col;

/** Everything else goes through this: in test mode business data lives under test/env/… */
export const backend: Backend = {
  ...liveBackend,
  watch: (col, w, cb, onErr, o) => liveBackend.watch(envCol(col), w, cb, onErr, o),
  watchDoc: (col, id, cb, onErr) => liveBackend.watchDoc(envCol(col, id), id, cb, onErr),
  query: (col, w, o) => liveBackend.query(envCol(col), w, o),
  getDoc: (col, id) => liveBackend.getDoc(envCol(col, id), id),
  commit: (ops: Op[]) => liveBackend.commit(ops.map((op) => ({ ...op, col: envCol(op.col, op.id) }))),
};

export function errorText(e: unknown): string {
  if (e instanceof AppError) return e.message;
  const code = (e as { code?: string })?.code;
  if (code === 'permission-denied') return 'आपको यह करने की अनुमति नहीं · You are not allowed to do this';
  return e instanceof Error && e.message ? e.message : 'कुछ गड़बड़ हुई · Something went wrong';
}

export * from './types';
