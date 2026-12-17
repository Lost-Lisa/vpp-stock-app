import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  onAuthStateChanged,
  reauthenticateWithCredential,
  setPersistence,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  DocumentData,
  Firestore,
  getDoc,
  getDocs,
  increment,
  limit as qLimit,
  onSnapshot,
  orderBy as qOrderBy,
  query,
  QueryConstraint,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { firebaseConfig, googleClientIds, PIN_EMAIL_DOMAIN } from '../../config/firebase';
import { GOOGLE_POPUP, platformAuth, platformDb } from './firebaseAuth';
import { AppError, AuthInfo, Backend, cleanUsername, Doc, DocData, Op, pinPassword, QueryOpts, SERVER_TIME, Where } from './types';

const pinEmail = (u: string) => `${cleanUsername(u)}@${PIN_EMAIL_DOMAIN}`;

function toAuthInfo(u: User): AuthInfo {
  const pin = (u.email ?? '').endsWith(`@${PIN_EMAIL_DOMAIN}`);
  return {
    uid: u.uid,
    email: pin ? '' : (u.email ?? ''),
    displayName: u.displayName ?? (pin ? (u.email ?? '').split('@')[0] : ''),
    provider: pin ? 'pin' : 'google',
  };
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'यूज़रनेम या PIN गलत · Wrong username or PIN',
  'auth/wrong-password': 'यूज़रनेम या PIN गलत · Wrong username or PIN',
  'auth/user-not-found': 'यूज़रनेम या PIN गलत · Wrong username or PIN',
  'auth/invalid-email': 'यूज़रनेम सही नहीं · Invalid username',
  'auth/email-already-in-use': 'यह यूज़रनेम पहले से है · That username is taken',
  'auth/too-many-requests': 'बहुत बार गलत · Too many tries, wait a few minutes',
  'auth/popup-closed-by-user': 'Google लॉगिन बंद हुआ · Google sign-in was closed',
  'auth/network-request-failed': 'इंटरनेट नहीं · No internet connection',
  'auth/operation-not-allowed': 'Firebase में यह लॉगिन चालू नहीं · This sign-in method is off in Firebase',
  'permission-denied': 'आपको यह करने की अनुमति नहीं · You are not allowed to do this',
  unavailable: 'इंटरनेट नहीं · No internet connection',
};

export function friendly(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const code = (e as { code?: string })?.code ?? 'unknown';
  return new AppError(code, MESSAGES[code] ?? `कुछ गड़बड़ हुई · Something went wrong (${code})`);
}

/** Cloud Function errors carry a message written for people (Hindi · English). */
function callError(e: unknown): AppError {
  const code = String((e as { code?: string })?.code ?? 'unknown').replace(/^functions\//, '');
  const msg = (e as { message?: string })?.message;
  if (code === 'unavailable' && !msg) return new AppError(code, MESSAGES.unavailable);
  return new AppError(code, msg && code !== 'internal' ? msg : `कुछ गड़बड़ हुई · Something went wrong (${code})`);
}

const wrap = async <T>(p: Promise<T>): Promise<T> => {
  try {
    return await p;
  } catch (e) {
    throw friendly(e);
  }
};

function fill(data: DocData): DocData {
  const out: DocData = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    out[k] = v === SERVER_TIME ? serverTimestamp() : v;
  }
  return out;
}

const constraints = (w: Where[], o?: QueryOpts): QueryConstraint[] => {
  const out: QueryConstraint[] = w.map((c) => where(c.field, c.op, c.value));
  if (o?.orderBy) out.push(qOrderBy(o.orderBy, o.desc ? 'desc' : 'asc'));
  if (o?.limit) out.push(qLimit(o.limit));
  return out;
};
const toDoc = (id: string, d: DocumentData): Doc => {
  const out: Doc = { id };
  for (const [k, v] of Object.entries(d)) {
    // Firestore Timestamps → ISO strings so app code only sees plain values.
    out[k] = v && typeof v === 'object' && typeof (v as { toDate?: unknown }).toDate === 'function'
      ? (v as { toDate: () => Date }).toDate().toISOString()
      : v;
  }
  return out;
};

export function createFirebaseBackend(): Backend {
  const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
  const auth: Auth = platformAuth(app);
  const db: Firestore = platformDb(app);
  const fns = getFunctions(app, 'asia-south1');
  let secondary: Auth | null = null;
  const secondaryAuth = async () => {
    if (!secondary) {
      const sApp = initializeApp(firebaseConfig, 'secondary');
      secondary = getAuth(sApp);
      await setPersistence(secondary, inMemoryPersistence);
    }
    return secondary;
  };

  return {
    kind: 'firebase',
    googleOnThisPlatform: GOOGLE_POPUP || !!googleClientIds.web,
    onAuth: (cb) => onAuthStateChanged(auth, (u) => cb(u ? toAuthInfo(u) : null)),
    signInGoogle: async () => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await wrap(signInWithPopup(auth, provider));
    },
    signInGoogleIdToken: async (idToken) => {
      await wrap(signInWithCredential(auth, GoogleAuthProvider.credential(idToken)));
    },
    signInPin: async (u, pin) => {
      await wrap(signInWithEmailAndPassword(auth, pinEmail(u), pinPassword(pin)));
    },
    signUpPin: async (u, pin) => {
      await wrap(createUserWithEmailAndPassword(auth, pinEmail(u), pinPassword(pin)));
    },
    createPinLogin: async (u, pin) => {
      const s = await secondaryAuth();
      const cred = await wrap(createUserWithEmailAndPassword(s, pinEmail(u), pinPassword(pin)));
      await signOut(s);
      return cred.user.uid;
    },
    changeOwnPin: async (oldPin, newPin) => {
      const u = auth.currentUser;
      if (!u?.email) throw new AppError('no-user', 'लॉगिन नहीं · Not signed in');
      await wrap(reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, pinPassword(oldPin))));
      await wrap(updatePassword(u, pinPassword(newPin)));
    },
    signOut: () => signOut(auth),
    watch: (col, w, cb, onErr, o) =>
      onSnapshot(
        query(collection(db, col), ...constraints(w, o)),
        (snap) => cb(snap.docs.map((d) => toDoc(d.id, d.data()))),
        (e) => onErr(friendly(e)),
      ),
    watchDoc: (col, id, cb, onErr) =>
      onSnapshot(
        doc(db, col, id),
        (snap) => cb(snap.exists() ? toDoc(snap.id, snap.data()) : null),
        (e) => onErr(friendly(e)),
      ),
    query: async (col, w, o) => {
      const snap = await wrap(getDocs(query(collection(db, col), ...constraints(w, o))));
      return snap.docs.map((d) => toDoc(d.id, d.data()));
    },
    getDoc: async (col, id) => {
      const snap = await wrap(getDoc(doc(db, col, id)));
      return snap.exists() ? toDoc(snap.id, snap.data()) : null;
    },
    commit: async (ops: Op[]) => {
      const batch = writeBatch(db);
      for (const op of ops) {
        const ref = doc(db, op.col, op.id);
        if (op.kind === 'set') batch.set(ref, fill(op.data), { merge: !!op.merge });
        else if (op.kind === 'update') batch.update(ref, fill(op.data));
        else if (op.kind === 'delete') batch.delete(ref);
        else {
          // set+merge with a nested object so missing parents are created.
          const nested: DocData = {};
          let cur = nested;
          op.path.forEach((key, i) => {
            if (i === op.path.length - 1) cur[key] = increment(op.by);
            else cur = (cur[key] = {}) as DocData;
          });
          batch.set(ref, nested, { merge: true });
        }
      }
      await wrap(batch.commit());
    },
    call: async <T,>(name: string, data?: DocData): Promise<T> => {
      try {
        return (await httpsCallable(fns, name)(data ?? {})).data as T;
      } catch (e) {
        throw callError(e);
      }
    },
  };
}
