// Sign-in state + the signed-in person's member record and permissions.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { APP_SCHEMA, HALF_CUTOFF_HOUR } from '../config/firebase';
import { AppError, AuthInfo, liveBackend as backend, cleanUsername, errorText, SERVER_TIME } from '../lib/backend';
import { BUILTIN_GROUPS, BUILTIN_PRODUCTS, DEFAULT_PARTNERS, GROUPS, PERM_FALLBACK } from './catalog';
import { runMigrations, topUpCatalog } from './migrations';
import { AppMeta, Member, PermKey } from './types';

export type Phase = 'booting' | 'signedOut' | 'setup' | 'pending' | 'disabled' | 'tooOld' | 'dbError' | 'in';

interface AuthApi {
  phase: Phase;
  info: AuthInfo | null;
  member: Member | null;
  meta: AppMeta | null;
  /** why the database could not be read (rules not published, database not created…) */
  dbError: string;
  /** name typed during PIN sign-up (prefills first-time setup) */
  signupName: string;
  isAdmin: boolean;
  demo: boolean;
  can: (p: PermKey) => boolean;
  /** true when the person may add at least one kind of entry */
  canWrite: boolean;
  signInGoogle: () => Promise<void>;
  signInPin: (username: string, pin: string) => Promise<void>;
  signUpPin: (name: string, username: string, pin: string) => Promise<void>;
  createFirm: (firmName: string, yourName: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthApi | null>(null);

export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [info, setInfo] = useState<AuthInfo | null | undefined>(undefined);
  const [member, setMember] = useState<Member | null | undefined>(undefined);
  const [meta, setMeta] = useState<AppMeta | null | undefined>(undefined);
  const [dbError, setDbError] = useState('');
  const signupName = useRef('');
  const creating = useRef(false);
  const migrating = useRef(false);

  useEffect(() => backend.onAuth((a) => {
    setInfo(a);
    if (!a) {
      setMember(undefined);
      setMeta(undefined);
    }
  }), []);

  useEffect(() => {
    if (!info) return;
    setDbError('');
    // A failed read is NOT an empty database: show the real reason instead of first-time setup.
    const fail = (e: unknown) => {
      const code = (e as { code?: string })?.code ?? '';
      setDbError(`${errorText(e)}${code ? ` [${code}]` : ''}`);
    };
    const offMeta = backend.watchDoc('meta', 'app', (d) => setMeta(d as unknown as AppMeta | null), (e) => { setMeta(null); fail(e); });
    const offMe = backend.watchDoc('users', info.uid, (d) => setMember(d as unknown as Member | null), (e) => { setMember(null); fail(e); });
    return () => {
      offMeta();
      offMe();
    };
  }, [info]);

  // A signed-in person with no member record asks to join (an admin must approve).
  useEffect(() => {
    if (!info || member !== null || !meta || creating.current) return;
    creating.current = true;
    backend
      .commit([
        {
          kind: 'set',
          col: 'users',
          id: info.uid,
          data: {
            name: signupName.current || info.displayName || 'New user',
            role: 'member',
            group: 'custom',
            perms: {},
            status: 'pending',
            provider: info.provider,
            email: info.email || undefined,
            username: info.provider === 'pin' ? info.displayName : undefined,
            createdAt: SERVER_TIME,
          },
        },
      ])
      .catch(() => {})
      .finally(() => (creating.current = false));
  }, [info, member, meta]);

  const phase: Phase = useMemo(() => {
    if (info === undefined) return 'booting';
    if (info === null) return 'signedOut';
    if (dbError) return 'dbError';
    if (meta === undefined || member === undefined) return 'booting';
    if (meta === null) return member ? 'pending' : 'setup';
    if (meta.schemaVersion > APP_SCHEMA) return 'tooOld';
    if (!member) return 'pending';
    if (member.status === 'disabled') return 'disabled';
    if (member.status !== 'active') return 'pending';
    return 'in';
  }, [info, meta, member, dbError]);

  const isAdmin = phase === 'in' && member?.role === 'admin';

  // Admin adds new built-in products to the stored list once (a product hidden later stays hidden).
  useEffect(() => {
    if (isAdmin) topUpCatalog().catch(() => {});
  }, [isAdmin]);

  // Admin upgrades an older database once (additive changes only).
  useEffect(() => {
    if (!isAdmin || !meta || meta.schemaVersion >= APP_SCHEMA || migrating.current) return;
    migrating.current = true;
    runMigrations(meta.schemaVersion, meta.dataStartDate).finally(() => (migrating.current = false));
  }, [isAdmin, meta]);

  const can = useCallback(
    (p: PermKey) => {
      if (phase !== 'in' || !member) return false;
      if (member.role === 'admin') return true;
      const v = member.perms?.[p];
      if (v !== undefined) return v === true;
      return PERM_FALLBACK[p]?.(member.perms ?? {}) ?? false;
    },
    [phase, member],
  );

  const signInPin = useCallback((u: string, pin: string) => backend.signInPin(u, pin), []);
  const signUpPin = useCallback(async (name: string, u: string, pin: string) => {
    signupName.current = name.trim();
    await backend.signUpPin(cleanUsername(u), pin);
  }, []);

  const createFirm = useCallback(
    async (firmName: string, yourName: string) => {
      if (!info) return;
      const today = todayKey();
      const owner = GROUPS[0];
      const write = backend.commit([
        {
          kind: 'set',
          col: 'users',
          id: info.uid,
          data: {
            name: yourName.trim(),
            role: 'admin',
            group: owner.id,
            perms: owner.perms,
            status: 'active',
            provider: info.provider,
            email: info.email || undefined,
            username: info.provider === 'pin' ? info.displayName : undefined,
            createdAt: SERVER_TIME,
          },
        },
        {
          kind: 'set',
          col: 'meta',
          id: 'app',
          data: { schemaVersion: APP_SCHEMA, firmName: firmName.trim(), dataStartDate: today, halfCutoffHour: HALF_CUTOFF_HOUR },
        },
        { kind: 'set', col: 'meta', id: 'stock', data: { stock: {}, since: today } },
        { kind: 'set', col: 'meta', id: 'partnerTotals', data: { partners: {}, since: today } },
        { kind: 'set', col: 'meta', id: 'money', data: { sold: 0, paid: 0, since: today } },
        { kind: 'set', col: 'meta', id: 'prices', data: { prices: Object.fromEntries(BUILTIN_PRODUCTS.filter((p) => p.defaultRate).map((p) => [p.id, p.defaultRate])), deliveryFee: 0 } },
        { kind: 'set', col: 'meta', id: 'catalog', data: { products: JSON.parse(JSON.stringify(BUILTIN_PRODUCTS)), groups: JSON.parse(JSON.stringify(BUILTIN_GROUPS)), updatedAt: SERVER_TIME } },
        ...DEFAULT_PARTNERS.map((p) => ({ kind: 'set' as const, col: 'partners', id: p.id, data: { nameHi: p.nameHi, roleHi: p.roleHi, roleEn: p.roleEn } })),
      ]);
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new AppError('timeout', 'Firestore से जवाब नहीं आया · No reply from Firestore. Check that the Firestore database is created (Firebase console → Firestore Database).')), 20000),
      );
      await Promise.race([write, timeout]);
    },
    [info],
  );

  const api = useMemo<AuthApi>(
    () => ({
      phase,
      info: info ?? null,
      member: member ?? null,
      meta: meta ?? null,
      dbError,
      signupName: signupName.current,
      isAdmin,
      demo: backend.kind === 'demo',
      can,
      canWrite: (['production', 'stockAdd', 'sales', 'payments', 'expenses'] as PermKey[]).some(can),
      signInGoogle: () => backend.signInGoogle(),
      signInPin,
      signUpPin,
      createFirm,
      logout: () => backend.signOut(),
    }),
    [phase, info, member, meta, dbError, isAdmin, can, signInPin, signUpPin, createFirm],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
