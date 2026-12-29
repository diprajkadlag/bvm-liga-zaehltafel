import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCaptainSessionUnlocked } from '../services/auth/pinAuth';
import { FirebaseFirestoreAdapter } from '../services/data/firebaseAdapter';
import { DEFAULT_SEASON_ID } from '../services/data/localAdapter';
import type { Tie } from '../types/domain';
import type { SyncStatus } from '../types/sync';
import { cloud, RIGHT_KEY, WRONG_KEY } from './helpers/fakeFirestore';
import { makeTie } from './helpers/leagueFixtures';

vi.mock(
  'firebase/app',
  async () => (await import('./helpers/fakeFirestore')).fakeApp,
);
vi.mock(
  'firebase/firestore',
  async () => (await import('./helpers/fakeFirestore')).fakeFirestore,
);

const OTHER_WRONG_KEY = 'c'.repeat(64);

const TIE = makeTie();
const CLOUD_TIES = `seasons/${DEFAULT_SEASON_ID}/ties`;
const CLOUD_PATH = `${CLOUD_TIES}/${TIE.id}`;
const live: Tie = { ...TIE, status: 'live' };

let stop: () => void;
let adapter: FirebaseFirestoreAdapter;
let shown: { ties: Tie[]; status: SyncStatus };

/** Opens the app: the page always shows the last update of the adapter. */
async function openApp(seedTies: Tie[] = [TIE]) {
  adapter = new FirebaseFirestoreAdapter({ apiKey: 'x', projectId: 'x' });
  const onUpdate = vi.fn((ties: Tie[], status: SyncStatus) => {
    shown = { ties, status };
  });
  stop = adapter.subscribeTies(seedTies, onUpdate);
  await vi.waitFor(() => expect(onUpdate.mock.calls.length).toBeGreaterThan(1));
}

beforeEach(() => {
  cloud.reset();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

describe('an entry that the database refuses because of an old PIN', () => {
  beforeEach(async () => {
    setCaptainSessionUnlocked(true, { pinToken: WRONG_KEY });
    await openApp();
    const result = await adapter.saveTie(live);
    expect(result.status).toBe('sync_error');
    expect(cloud.docs.size).toBe(0);
  });

  it('stays on the phone and goes out after the right PIN', async () => {
    expect(adapter.getPendingCount()).toBe(1);
    expect(shown.ties[0]?.status).toBe('live');

    setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
    await vi.waitFor(() => expect(shown.status).toBe('synced_live'));
    expect(cloud.docs.get(CLOUD_PATH)?.status).toBe('live');
    expect(adapter.getPendingCount()).toBe(0);
    expect(shown.ties[0]?.status).toBe('live');
  });

  it('keeps waiting, with the warning, after one more wrong PIN', async () => {
    shown = { ties: [], status: 'idle' };
    setCaptainSessionUnlocked(true, { pinToken: OTHER_WRONG_KEY });
    await vi.waitFor(() => expect(shown.status).toBe('sync_error'));
    expect(adapter.getPendingCount()).toBe(1);
    expect(shown.ties[0]?.status).toBe('live');
  });

  it('stays visible when another phone changes a different match', async () => {
    cloud.write(`${CLOUD_TIES}/other`, { ...TIE, id: 'other' });
    expect(shown.status).toBe('sync_error');
    expect(shown.ties.find((t) => t.id === TIE.id)?.status).toBe('live');
  });

  it('is still there after a restart of the app and goes out then', async () => {
    stop();
    setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
    expect(cloud.docs.size).toBe(0); // The closed page does not send any more

    await openApp();
    await vi.waitFor(() => expect(adapter.getPendingCount()).toBe(0));
    expect(cloud.docs.get(CLOUD_PATH)?.status).toBe('live');
  });
});

it('one broken entry in the queue does not hold back the others', async () => {
  const other = makeTie({ id: 'other' });
  setCaptainSessionUnlocked(true, { pinToken: WRONG_KEY });
  await openApp([TIE, other]);
  await adapter.saveTie(live);
  await adapter.saveTie({ ...other, status: 'live' });
  expect(adapter.getPendingCount()).toBe(2);

  cloud.invalidIds.add(TIE.id);
  setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
  await vi.waitFor(() => expect(adapter.getPendingCount()).toBe(0));
  const matches = [...cloud.docs.keys()].filter((p) => p.includes('/ties/'));
  expect(matches).toEqual([`${CLOUD_TIES}/other`]);
});
