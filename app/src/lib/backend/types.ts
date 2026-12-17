/** value may be a Date for server-timestamp fields (createdAt / updatedAt). */
export type Where = { field: string; op: '>=' | '<' | '<=' | '>' | '=='; value: string | number | Date };
/** Sort + cap a query so lists never download a whole collection. */
export interface QueryOpts {
  orderBy?: string;
  desc?: boolean;
  limit?: number;
}
export type DocData = Record<string, unknown>;
export interface Doc extends DocData {
  id: string;
}

/** Replaced by the backend with the server's clock (rules check createdAt == request.time). */
export const SERVER_TIME = '__server_time__';

export type Op =
  | { kind: 'set'; col: string; id: string; data: DocData; merge?: boolean }
  | { kind: 'update'; col: string; id: string; data: DocData }
  /** Atomic counter: adds `by` at a nested path, creating the doc/field if missing. */
  | { kind: 'inc'; col: string; id: string; path: string[]; by: number }
  /** admin only (reset); rules refuse it for everyone else */
  | { kind: 'delete'; col: string; id: string };

export interface AuthInfo {
  uid: string;
  email: string;
  displayName: string;
  provider: 'google' | 'pin';
}

export interface Backend {
  kind: 'firebase' | 'demo';
  onAuth(cb: (a: AuthInfo | null) => void): () => void;
  googleOnThisPlatform: boolean;
  signInGoogle(): Promise<void>;
  signInGoogleIdToken(idToken: string): Promise<void>;
  signInPin(username: string, pin: string): Promise<void>;
  /** Self sign-up with username + PIN (account starts as "waiting for approval"). */
  signUpPin(username: string, pin: string): Promise<void>;
  /** Admin creates a login for someone else without leaving their own session. Returns uid. */
  createPinLogin(username: string, pin: string): Promise<string>;
  changeOwnPin(oldPin: string, newPin: string): Promise<void>;
  signOut(): Promise<void>;
  watch(col: string, where: Where[], cb: (docs: Doc[]) => void, onErr: (e: unknown) => void, opts?: QueryOpts): () => void;
  watchDoc(col: string, id: string, cb: (d: Doc | null) => void, onErr: (e: unknown) => void): () => void;
  query(col: string, where: Where[], opts?: QueryOpts): Promise<Doc[]>;
  getDoc(col: string, id: string): Promise<Doc | null>;
  commit(ops: Op[]): Promise<void>;
  /** Runs a Cloud Function (visit counter). Demo mode answers with made-up data. */
  call<T = unknown>(name: string, data?: DocData): Promise<T>;
}

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const pinPassword = (pin: string) => `AE#${pin}#pin`;
export const cleanUsername = (u: string) => u.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
