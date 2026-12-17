// Device-only backend for trying the app without Firebase (web: add ?demo=1 to the address).
// It mimics the Firestore calls the app uses; security rules are NOT enforced here.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppError, AuthInfo, Backend, cleanUsername, Doc, DocData, Op, QueryOpts, SERVER_TIME, Where } from './types';

const KEY = 'demo-backend-v1';
type Store = {
  cols: Record<string, Record<string, DocData>>;
  accounts: Record<string, { uid: string; pin: string }>;
  current: AuthInfo | null;
};

let store: Store = { cols: {}, accounts: {}, current: null };
let loaded: Promise<void> | null = null;
const load = () =>
  (loaded ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      if (raw) store = JSON.parse(raw);
    })
    .catch(() => {}));
const save = () => AsyncStorage.setItem(KEY, JSON.stringify(store)).catch(() => {});

type Listener = () => void;
const listeners = new Set<Listener>();
const authListeners = new Set<(a: AuthInfo | null) => void>();
const notify = () => listeners.forEach((l) => l());

const colOf = (c: string) => (store.cols[c] ??= {});
const match = (d: DocData, w: Where[]) =>
  w.every((c) => {
    const v = d[c.field] as string | number;
    if (v === undefined) return false;
    const val = c.value instanceof Date ? c.value.toISOString() : c.value;
    switch (c.op) {
      case '==': return v === val;
      case '>=': return v >= val;
      case '>': return v > val;
      case '<=': return v <= val;
      default: return v < val;
    }
  });
const list = (c: string, w: Where[], o?: QueryOpts): Doc[] => {
  let out: Doc[] = Object.entries(colOf(c))
    .filter(([, d]) => match(d, w))
    .map(([id, d]) => ({ ...JSON.parse(JSON.stringify(d)), id }));
  if (o?.orderBy) {
    const k = o.orderBy;
    out = out.filter((x) => x[k] !== undefined).sort((a, b) => ((a[k] as string | number) < (b[k] as string | number) ? -1 : (a[k] as string | number) > (b[k] as string | number) ? 1 : 0) * (o.desc ? -1 : 1));
  }
  return o?.limit ? out.slice(0, o.limit) : out;
};
const fill = (data: DocData): DocData => {
  const out: DocData = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined) out[k] = v === SERVER_TIME ? new Date().toISOString() : v;
  return out;
};
const deepMerge = (a: DocData, b: DocData): DocData => {
  const out: DocData = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object'
      ? deepMerge(a[k] as DocData, v as DocData)
      : v;
  }
  return out;
};
const setAuth = (a: AuthInfo | null) => {
  store.current = a;
  save();
  authListeners.forEach((l) => l(a));
};

async function demoCall(name: string, _data: DocData = {}): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 500)); // feel like a network call
  if (name === 'countVisit') {
    const v = (colOf('stats').visits ?? { total: 0, today: 0, day: '' }) as DocData;
    const day = new Date().toISOString().slice(0, 10);
    colOf('stats').visits = { total: Number(v.total ?? 0) + 1, today: v.day === day ? Number(v.today ?? 0) + 1 : 1, day };
    return { ok: true };
  }
  throw new AppError('not-found', `Unknown function ${name}`);
}

export function createDemoBackend(): Backend {
  const signUp = (u: string, pin: string, switchTo: boolean) => {
    const name = cleanUsername(u);
    if (name.length < 3) throw new AppError('auth/invalid-email', 'यूज़रनेम सही नहीं · Invalid username');
    if (store.accounts[name]) throw new AppError('auth/email-already-in-use', 'यह यूज़रनेम पहले से है · That username is taken');
    const uid = `pin-${name}`;
    store.accounts[name] = { uid, pin };
    if (switchTo) setAuth({ uid, email: '', displayName: name, provider: 'pin' });
    else save();
    return uid;
  };
  return {
    kind: 'demo',
    googleOnThisPlatform: true,
    onAuth: (cb) => {
      authListeners.add(cb);
      load().then(() => cb(store.current));
      return () => authListeners.delete(cb);
    },
    signInGoogle: async () => {
      await load();
      setAuth({ uid: 'google-demo', email: 'demo.user@gmail.com', displayName: 'Demo Google User', provider: 'google' });
    },
    signInGoogleIdToken: async () => {},
    signInPin: async (u, pin) => {
      await load();
      const a = store.accounts[cleanUsername(u)];
      if (!a || a.pin !== pin) throw new AppError('auth/invalid-credential', 'यूज़रनेम या PIN गलत · Wrong username or PIN');
      setAuth({ uid: a.uid, email: '', displayName: cleanUsername(u), provider: 'pin' });
    },
    signUpPin: async (u, pin) => {
      await load();
      signUp(u, pin, true);
    },
    createPinLogin: async (u, pin) => {
      await load();
      return signUp(u, pin, false);
    },
    changeOwnPin: async (oldPin, newPin) => {
      const entry = Object.values(store.accounts).find((a) => a.uid === store.current?.uid);
      if (!entry || entry.pin !== oldPin) throw new AppError('auth/invalid-credential', 'पुराना PIN गलत · Old PIN is wrong');
      entry.pin = newPin;
      save();
    },
    signOut: async () => setAuth(null),
    watch: (col, w, cb, _onErr, o) => {
      const run = () => cb(list(col, w, o));
      listeners.add(run);
      load().then(run);
      return () => listeners.delete(run);
    },
    watchDoc: (col, id, cb) => {
      const run = () => {
        const d = colOf(col)[id];
        cb(d ? { ...JSON.parse(JSON.stringify(d)), id } : null);
      };
      listeners.add(run);
      load().then(run);
      return () => listeners.delete(run);
    },
    query: async (col, w, o) => {
      await load();
      return list(col, w, o);
    },
    getDoc: async (col, id) => {
      await load();
      const d = colOf(col)[id];
      return d ? { ...d, id } : null;
    },
    commit: async (ops: Op[]) => {
      await load();
      for (const op of ops) {
        const c = colOf(op.col);
        if (op.kind === 'set') c[op.id] = op.merge ? deepMerge(c[op.id] ?? {}, fill(op.data)) : fill(op.data);
        else if (op.kind === 'update') {
          if (!c[op.id]) throw new AppError('not-found', 'नहीं मिला · Not found');
          c[op.id] = { ...c[op.id], ...fill(op.data) };
        } else if (op.kind === 'delete') {
          delete c[op.id];
        } else {
          const d = (c[op.id] ??= {});
          let cur = d;
          op.path.forEach((key, i) => {
            if (i === op.path.length - 1) cur[key] = ((cur[key] as number) ?? 0) + op.by;
            else cur = (cur[key] ??= {}) as DocData;
          });
        }
      }
      await save();
      notify();
    },
    call: async <T,>(name: string, data?: DocData): Promise<T> => {
      await load();
      const out = await demoCall(name, data);
      await save();
      notify();
      return out as T;
    },
  };
}
