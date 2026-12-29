/**
 * The connection to the Firestore database. All parts of the app use the same
 * one: the settings of the first call count for the whole page.
 */
import type { Firestore } from 'firebase/firestore';

export interface FirebaseConfigEnv {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

export function getFirebaseEnvConfig(): FirebaseConfigEnv | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (!apiKey || !projectId) {
    return null;
  }
  return {
    apiKey,
    projectId,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || undefined,
    storageBucket:
      import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId:
      import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || undefined,
  };
}

export interface FirestoreClient {
  db: Firestore;
  fs: typeof import('firebase/firestore');
}

let clientPromise: Promise<FirestoreClient> | null = null;

/** Loads the Firebase code only when the app needs the database. */
export function getFirestoreClient(
  config: FirebaseConfigEnv,
): Promise<FirestoreClient> {
  clientPromise ??= Promise.all([
    import('firebase/app'),
    import('firebase/firestore'),
  ])
    .then(([{ getApps, initializeApp }, fs]) => ({
      db: fs.getFirestore(getApps()[0] ?? initializeApp(config)),
      fs,
    }))
    .catch((err: unknown) => {
      // Without reception the code does not load. The next call tries again.
      clientPromise = null;
      throw err;
    });
  return clientPromise;
}

/**
 * Recursively strips keys with `undefined` values because Firestore rejects
 * `undefined` field values (`Unsupported field value: undefined`).
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        cleaned[k] = stripUndefined(v);
      }
    }
    return cleaned as T;
  }
  return value;
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(
      () => reject(new Error(`Firestore timeout after ${ms}ms`)),
      ms,
    );
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Firebase gives the reason only in `code`, not in the text of the error. */
function hasErrorCode(err: unknown, code: string): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    String(err.code).includes(code)
  );
}

/** The database can never store this entry, whoever sends it. */
export const isInvalidEntry = (err: unknown) =>
  hasErrorCode(err, 'invalid-argument');

/** The rules refuse the PIN of this device or the link of the opponent. */
export const isRefusedByRules = (err: unknown) =>
  hasErrorCode(err, 'permission-denied');
