/**
 * The Firestore database in memory. It takes a write only with the right key, as
 * `firestore.rules` does. (`scripts/test-firestore-rules.mjs` checks the rules.)
 *
 *   vi.mock('firebase/app', async () => (await import('./helpers/fakeFirestore')).fakeApp);
 *   vi.mock('firebase/firestore', async () => (await import('./helpers/fakeFirestore')).fakeFirestore);
 */
type Doc = Record<string, unknown>;
interface Ref {
  path: string;
  id: string;
}
interface Source {
  path: string;
  isDoc?: boolean;
  field?: string;
  from?: Timestamp;
}
interface Listener {
  source: Source;
  next: (snapshot: unknown) => void;
  fail: (err: Error) => void;
}

class Timestamp {
  constructor(
    readonly seconds: number,
    readonly nanoseconds: number,
  ) {}
}

const SERVER_TIME = Symbol('server time');
const failure = (code: string) =>
  Object.assign(new Error(`Firestore: ${code}`), { code });

export const RIGHT_KEY = 'a'.repeat(64);
export const WRONG_KEY = 'b'.repeat(64);

export const cloud = {
  docs: new Map<string, Doc>(),
  /** As the value of a field: the database replaces it by its own time. */
  serverTime: SERVER_TIME,
  listeners: new Set<Listener>(),
  /** The phone has no reception. */
  isOffline: false,
  /** The next write arrives, but the phone hears nothing about it. */
  losesNextAnswer: false,
  /** The database never takes a match with one of these ids. */
  invalidIds: new Set<string>(),
  /** Runs one time directly before the next write, e.g. for another phone. */
  beforeCommit: undefined as (() => void | Promise<void>) | undefined,
  /** What the free plan counts. */
  reads: 0,
  writes: 0,
  seconds: 1_800_000_000,

  reset(): void {
    this.docs.clear();
    this.listeners.clear();
    this.isOffline = false;
    this.losesNextAnswer = false;
    this.invalidIds.clear();
    this.beforeCommit = undefined;
    this.reads = 0;
    this.writes = 0;
  },

  /** Changes the database without a check, e.g. from another phone. */
  write(path: string, data: Doc): void {
    this.seconds += 1;
    const isNew = !this.docs.has(path);
    this.docs.set(
      path,
      Object.fromEntries(
        Object.entries(data).map(([key, value]) => [
          key,
          value === SERVER_TIME ? new Timestamp(this.seconds, 0) : value,
        ]),
      ),
    );
    for (const { source, next } of this.isOffline ? [] : this.listeners) {
      if (!matches(source, path)) continue;
      this.reads += 1;
      next(toSnapshot(source, [{ path, type: isNew ? 'added' : 'modified' }]));
    }
  },

  delete(path: string): void {
    const change = { path, type: 'removed', data: this.docs.get(path) };
    this.docs.delete(path);
    for (const { source, next } of this.listeners) {
      if (path.startsWith(`${source.path}/`)) next(toSnapshot(source, [change]));
    }
  },

  /** After a time without reception, the database sends what changed since then. */
  goOnline(): void {
    this.isOffline = false;
    for (const { source, next } of this.listeners) {
      const paths = [...this.docs.keys()].filter((path) => matches(source, path));
      next(
        toSnapshot(
          source,
          paths.map((path) => ({ path, type: 'modified' })),
        ),
      );
    }
  },

  /** The database ends all connections, e.g. at the daily limit. */
  endConnections(code = 'resource-exhausted'): void {
    const listeners = [...this.listeners];
    this.listeners.clear();
    for (const { fail } of listeners) fail(failure(code));
  },
};

function matches({ path, isDoc, field, from }: Source, docPath: string): boolean {
  if (isDoc) return docPath === path;
  const parent = docPath.split('/').slice(0, -1).join('/');
  if (parent !== path) return false;
  if (!field || !from) return true;
  const value = cloud.docs.get(docPath)?.[field] as Timestamp | undefined;
  return (
    value !== undefined &&
    value.seconds + value.nanoseconds / 1e9 >=
      from.seconds + from.nanoseconds / 1e9
  );
}

function toDocSnapshot(path: string, data = cloud.docs.get(path)) {
  return {
    id: path.split('/').at(-1)!,
    exists: () => data !== undefined,
    data: () => (data === undefined ? undefined : { ...data }),
    get: (field: string) => data?.[field],
    metadata: { fromCache: false },
  };
}

function toSnapshot(
  source: Source,
  changes: { path: string; type: string; data?: Doc }[],
) {
  if (source.isDoc) return toDocSnapshot(source.path);
  return {
    docs: [...cloud.docs.keys()]
      .filter((path) => matches(source, path))
      .map((path) => toDocSnapshot(path)),
    docChanges: () =>
      changes.map(({ path, type, data }) => ({
        type,
        doc: toDocSnapshot(path, data ?? cloud.docs.get(path)),
      })),
    metadata: { fromCache: false },
  };
}

function hasUndefined(value: unknown): boolean {
  if (value === undefined) return true;
  if (value === null || typeof value !== 'object') return false;
  return Object.values(value).some(hasUndefined);
}

function checkRules(writes: [Ref, Doc][]): void {
  const byPath = new Map(writes.map(([ref, data]) => [ref.path, data]));
  for (const [{ path, id }, data] of writes) {
    if (hasUndefined(data) || cloud.invalidIds.has(String(data.id))) {
      throw failure('invalid-argument');
    }
    if (path.startsWith('private_auth/')) continue;
    if (path.startsWith('private_guest_proofs/')) continue;
    const proof = byPath.get(`private_auth/${String(data.authNonce)}`);
    const isCaptain =
      proof?.pinToken === RIGHT_KEY && proof.targetPath === path;
    const guestProof = byPath.get(
      `private_guest_proofs/${String(data.guestNonce)}`,
    );
    const link = cloud.docs.get(
      `private_guest_tokens/${String(guestProof?.tokenKey)}`,
    );
    const isGuest =
      path.includes('/guestLineups/') &&
      String(guestProof?.tokenKey).endsWith(`__${id}`) &&
      link?.active === true &&
      link.token === guestProof?.guestToken;
    if (!isCaptain && !isGuest) throw failure('permission-denied');
  }
}

export const fakeApp = {
  getApps: () => [],
  initializeApp: () => ({}),
};

export const fakeFirestore = {
  Timestamp,
  getFirestore: () => ({}),
  serverTimestamp: () => SERVER_TIME,
  collection: (_db: unknown, ...parts: string[]): Source => ({
    path: parts.join('/'),
  }),
  doc: (_db: unknown, ...parts: string[]) => ({
    path: parts.join('/'),
    id: parts.at(-1)!,
    isDoc: true,
  }),
  where: (field: string, _operator: '>=', from: Timestamp) => ({ field, from }),
  query: (source: Source, filter: Partial<Source>) => ({ ...source, ...filter }),

  onSnapshot(
    source: Source,
    _options: unknown,
    next: Listener['next'],
    fail: Listener['fail'],
  ) {
    const listener = { source, next, fail };
    cloud.listeners.add(listener);
    void Promise.resolve().then(() => {
      if (!cloud.listeners.has(listener)) return;
      const paths = [...cloud.docs.keys()].filter((path) => matches(source, path));
      if (!cloud.isOffline) cloud.reads += Math.max(1, paths.length);
      const snapshot = toSnapshot(
        source,
        paths.map((path) => ({ path, type: 'added' })),
      );
      const isEmpty = { docs: [], docChanges: () => [], exists: () => false };
      next(
        cloud.isOffline
          ? { ...snapshot, ...isEmpty, metadata: { fromCache: true } }
          : snapshot,
      );
    });
    return () => void cloud.listeners.delete(listener);
  },

  async runTransaction(
    _db: unknown,
    update: (transaction: unknown) => Promise<unknown>,
  ): Promise<unknown> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const seen = new Map<string, Doc | undefined>();
      const writes: [Ref, Doc][] = [];
      if (cloud.isOffline) throw failure('unavailable');
      const result = await update({
        get: async ({ path }: Ref) => {
          cloud.reads += 1;
          seen.set(path, cloud.docs.get(path));
          return toDocSnapshot(path);
        },
        set: (ref: Ref, data: Doc) => void writes.push([ref, data]),
      });
      const { beforeCommit } = cloud;
      cloud.beforeCommit = undefined;
      await beforeCommit?.();
      if (cloud.isOffline) throw failure('unavailable');
      // Another phone was faster: the real database also starts again
      if ([...seen].some(([path, doc]) => doc !== cloud.docs.get(path))) continue;
      checkRules(writes);
      const isLost = cloud.losesNextAnswer;
      cloud.losesNextAnswer = false;
      cloud.isOffline = isLost;
      for (const [{ path }, data] of writes) {
        cloud.writes += 1;
        cloud.write(path, data);
      }
      cloud.isOffline = false;
      if (isLost) throw failure('unavailable');
      return result;
    }
    throw failure('aborted');
  },
};
