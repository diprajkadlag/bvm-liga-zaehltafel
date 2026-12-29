import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeagueDataProvider, useLeagueData } from '../context/LeagueDataContext';
import {
  LocalStorageAdapter,
  readLocalOverrides,
} from '../services/data/localAdapter';
import type { SeasonManifestEntry, TeamRoster, Tie } from '../types/domain';
import type { DataAdapter, SyncStatus } from '../types/sync';
import {
  DEMO_CLUB_CONFIG,
  HOME_HALL,
  disciplinesWith,
  makeTeam,
  makeTie,
  sets,
} from './helpers/leagueFixtures';

// Set by the tests of the live connection. All others use the local adapter.
let liveAdapter: DataAdapter | null = null;
vi.mock('../services/data/dataAdapter', () => ({
  createDataAdapter: () => liveAdapter ?? new LocalStorageAdapter(),
}));

const MINUTE = 60_000;

const OPEN_TIE = makeTie();
const OTHER_TIE = makeTie({ id: '2026-27-bvm-7-m101', matchday: 9 });
const RESULT = {
  status: 'completed',
  disciplines: disciplinesWith({
    '1HD': { sets: sets('21:15', '21:18'), outcome: 'completed' },
  }),
  revision: 2,
  updatedAt: '2027-01-16T21:30:00.000Z',
} satisfies Partial<Tie>;
const FINISHED_TIE = makeTie(RESULT);

const ROSTER: TeamRoster = {
  teamId: 'bvm-7',
  season: '2026/27',
  men: [],
  women: [],
};

/** The data files on the web server. A test can change them or cut the line. */
function startServer() {
  const files: Record<string, unknown> = {
    'seasons.json': [
      { id: '2026-27', label: 'Saison 2026/27', shortLabel: '2026/27', status: 'active' },
      { id: '2025-26', label: 'Saison 2025/26', shortLabel: '2025/26', status: 'archived' },
    ],
    'club-config.json': DEMO_CLUB_CONFIG,
    '2026-27/venues.json': [HOME_HALL],
    '2026-27/teams.json': [makeTeam()],
    '2026-27/rosters.json': [ROSTER],
    '2026-27/ties.json': [OPEN_TIE, OTHER_TIE],
    '2025-26/venues.json': [HOME_HALL],
    '2025-26/teams.json': [makeTeam({ season: '2025/26' })],
    '2025-26/ties.json': [makeTie({ id: '2025-26-bvm-7-m1', season: '2025/26' })],
  };
  const server = {
    files,
    isDown: false,
    requests: [] as string[],
    /** The files of a season wait for this promise, like in a slow network. */
    gate: null as Promise<void> | null,
  };
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const name = String(input).split('/data/')[1] ?? '';
    server.requests.push(name);
    const { isDown, gate } = server;
    const content = files[name];
    if (name.includes('/')) await gate;
    if (isDown) throw new TypeError('Failed to fetch');
    if (content === undefined) return { ok: false, status: 404 };
    return { ok: true, status: 200, json: async () => structuredClone(content) };
  });
  return server;
}

let server: ReturnType<typeof startServer>;

function holdAnswers(): () => Promise<void> {
  let release = () => {};
  server.gate = new Promise((resolve) => {
    release = resolve;
  });
  return async () => {
    release();
    await wait(0);
  };
}

/** Time goes by, and all answers of the server arrive. */
const wait = (ms: number, happens?: () => void) =>
  act(async () => {
    happens?.();
    await vi.advanceTimersByTimeAsync(ms);
  });

function setVisible(isVisible: boolean) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(
    isVisible ? 'visible' : 'hidden',
  );
  return wait(0, () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

function setOnline(isOnline: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(isOnline);
  return wait(0, () => {
    window.dispatchEvent(new Event(isOnline ? 'online' : 'offline'));
  });
}

/** Starts the app. `seen` has the data of each time the screen was drawn. */
async function startApp() {
  const seen: ReturnType<typeof useLeagueData>[] = [];
  const { result, unmount } = renderHook(
    () => {
      const data = useLeagueData();
      seen.push(data);
      return data;
    },
    { wrapper: LeagueDataProvider },
  );
  await wait(0);
  seen.length = 0;
  server.requests.length = 0;
  const statusOf = (id: string) =>
    result.current.ties.find((t) => t.id === id)?.status;
  return { result, seen, statusOf, unmount };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-16T21:00:00+01:00') });
  server = startServer();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  liveAdapter = null;
  window.location.hash = '';
});

describe('An app that stays open shows new results', () => {
  it('when a person comes back to it', async () => {
    const { statusOf } = await startApp();
    await setVisible(false);
    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    await wait(11 * MINUTE);
    expect(statusOf(OPEN_TIE.id)).toBe('scheduled');

    await setVisible(true);
    expect(statusOf(OPEN_TIE.id)).toBe('completed');
  });

  it('when the phone is online again', async () => {
    const { statusOf } = await startApp();
    await setOnline(false);
    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    await wait(11 * MINUTE);
    expect(statusOf(OPEN_TIE.id)).toBe('scheduled');

    await setOnline(true);
    expect(statusOf(OPEN_TIE.id)).toBe('completed');
  });

  it('after 10 minutes when nobody touches the phone', async () => {
    const { statusOf } = await startApp();
    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    await wait(10 * MINUTE - 1000);
    expect(server.requests).toEqual([]);

    await wait(1000);
    expect(statusOf(OPEN_TIE.id)).toBe('completed');
  });
});

describe('The app asks the server only when it is useful', () => {
  it('not again within 10 minutes', async () => {
    await startApp();
    await setVisible(false);
    await wait(10 * MINUTE - 1000);
    await setVisible(true);
    await setOnline(true);
    expect(server.requests).toEqual([]);

    await wait(1000);
    await setOnline(true);
    expect(server.requests).toContain('2026-27/ties.json');
  });

  it('not while the app is in the background or offline', async () => {
    await startApp();
    await setVisible(false);
    await wait(60 * MINUTE);
    await setOnline(true);
    expect(server.requests).toEqual([]);

    await setOnline(false);
    await setVisible(true);
    await wait(60 * MINUTE);
    expect(server.requests).toEqual([]);
  });

  it('not twice at the same time', async () => {
    await startApp();
    await setVisible(false);
    await wait(11 * MINUTE);
    const answer = holdAnswers();
    await setVisible(true);
    await setOnline(true);
    await answer();
    expect(
      server.requests.filter((name) => name === '2026-27/ties.json'),
    ).toHaveLength(1);
  });

  it('not after the app was closed', async () => {
    const { unmount } = await startApp();
    unmount();
    await wait(60 * MINUTE);
    await setVisible(true);
    await setOnline(true);
    expect(server.requests).toEqual([]);
  });

  it('but soon when the service worker gave it stored data', async () => {
    const serviceWorker = new EventTarget();
    Object.defineProperty(navigator, 'serviceWorker', {
      value: serviceWorker,
      configurable: true,
    });
    try {
      const { statusOf } = await startApp();
      serviceWorker.dispatchEvent(
        new MessageEvent('message', { data: { type: 'STORED_DATA' } }),
      );
      server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
      await wait(MINUTE);
      await setOnline(true);
      expect(statusOf(OPEN_TIE.id)).toBe('completed');

      // This answer was new, so the limit of 10 minutes counts again
      server.requests.length = 0;
      await wait(MINUTE);
      await setOnline(true);
      expect(server.requests).toEqual([]);
    } finally {
      Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  });
});

describe('Nobody notices the refresh', () => {
  it('draws nothing again when the data is the same', async () => {
    const { result, seen } = await startApp();
    // The own entry of a captain is not new data either
    await act(async () => {
      await result.current.saveTie({ ...OPEN_TIE, status: 'live' });
    });
    seen.length = 0;
    await wait(10 * MINUTE);
    expect(server.requests).toContain('2026-27/ties.json');
    expect(seen).toEqual([]);
  });

  it('shows no loading state, only the new result', async () => {
    const { seen } = await startApp();
    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    const answer = holdAnswers();
    await wait(10 * MINUTE);
    expect(server.requests).not.toEqual([]);
    expect(seen).toEqual([]);

    await answer();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ loading: false, error: null });
  });

  it('keeps the old data when the server fails, and tries again soon', async () => {
    const { result, seen, statusOf } = await startApp();
    server.isDown = true;
    await wait(10 * MINUTE);
    expect(server.requests).not.toEqual([]);
    expect(seen).toEqual([]);
    expect(result.current.error).toBeNull();
    expect(result.current.ties).toHaveLength(2);

    server.isDown = false;
    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    await wait(1000);
    await setVisible(true);
    expect(statusOf(OPEN_TIE.id)).toBe('completed');
  });

  it('keeps a half-made lineup when only the results are new', async () => {
    const { result } = await startApp();
    const { rosters, teams } = result.current;
    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    await wait(10 * MINUTE);
    // The lineup planner starts again for a new roster object
    expect(result.current.rosters[0]).toBe(rosters[0]);
    // The comments of the matches load again for a new team list
    expect(result.current.teams).not.toBe(teams);
  });

  it('shows a changed roster', async () => {
    const { result } = await startApp();
    server.files['2026-27/rosters.json'] = [{ ...ROSTER, season: 'neu' }];
    await wait(10 * MINUTE);
    expect(result.current.rosters[0]?.season).toBe('neu');
  });
});

describe('Changes while the files are loading', () => {
  it('keeps the entry of a captain and shows the new result', async () => {
    const { result, statusOf } = await startApp();
    server.files['2026-27/ties.json'] = [
      OPEN_TIE,
      makeTie({ ...RESULT, id: OTHER_TIE.id }),
    ];
    const answer = holdAnswers();
    await wait(10 * MINUTE);

    const entry = disciplinesWith({
      '1HD': { sets: sets('21:9', '8:3'), homePlayers: ['Anna Muster'] },
    })[0]!;
    await act(async () => {
      await result.current.saveDiscipline(OPEN_TIE, '1HD', entry);
    });
    await answer();

    const savedTie = result.current.ties.find((t) => t.id === OPEN_TIE.id);
    expect(savedTie?.disciplines[0]).toMatchObject(entry);
    expect(statusOf(OTHER_TIE.id)).toBe('completed');
    expect(
      readLocalOverrides('2026-27')[OPEN_TIE.id]?.disciplines[0],
    ).toMatchObject(entry);
  });

  it('stays in the season that the person chose in the meantime', async () => {
    const { result } = await startApp();
    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    const answer = holdAnswers();
    await wait(10 * MINUTE);

    server.gate = null;
    await wait(0, () => result.current.selectSeason('2025-26'));
    await answer();
    expect(result.current.seasonId).toBe('2025-26');
    expect(result.current.ties.map((t) => t.id)).toEqual(['2025-26-bvm-7-m1']);
  });

  it('does not replace newer data with a late answer', async () => {
    const { result, statusOf } = await startApp();
    const answer = holdAnswers();
    await wait(10 * MINUTE);

    server.gate = null;
    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    await act(() => result.current.reload());
    await answer();
    expect(statusOf(OPEN_TIE.id)).toBe('completed');
  });
});

describe('The page shows a load error', () => {
  const startBrokenApp = async () => {
    server.isDown = true;
    const app = await startApp();
    expect(app.result.current.error).not.toBeNull();
    server.isDown = false;
    return app;
  };

  it.each([
    ['a person comes back to the app', () => setVisible(true)],
    ['the phone is online again', () => setOnline(true)],
    ['5 minutes went by', () => wait(5 * MINUTE)],
  ])('loads the data when %s', async (_name, happens) => {
    const { result } = await startBrokenApp();
    const answer = holdAnswers();
    await happens();
    // This is a normal load, so the person sees that something happens
    expect(result.current.loading).toBe(true);

    await answer();
    expect(result.current.error).toBeNull();
    expect(result.current.ties).toHaveLength(2);
  });

  it('keeps the message while the phone is offline', async () => {
    const { result, seen } = await startBrokenApp();
    await setOnline(false);
    await wait(30 * MINUTE);
    expect(result.current.error).not.toBeNull();
    expect(seen).toEqual([]);
  });

  it('opens the season of the link and not the current one', async () => {
    window.location.hash = '#/spielplan?season=2025-26';
    const { '2025-26/ties.json': ties, ...others } = server.files;
    delete server.files['2025-26/ties.json'];
    const { result } = await startApp();
    expect(result.current.error).toContain('2025-26/ties.json');

    Object.assign(server.files, others, { '2025-26/ties.json': ties });
    await act(() => result.current.reload());
    expect(result.current.seasonId).toBe('2025-26');
    expect(result.current.ties.map((t) => t.id)).toEqual(['2025-26-bvm-7-m1']);
  });
});

describe('After a season change', () => {
  // The code still has 2026-27 as the first season
  beforeEach(() => {
    const [last, next] = server.files['seasons.json'] as SeasonManifestEntry[];
    server.files['seasons.json'] = [
      { ...last, status: 'archived' },
      { ...next, status: 'active' },
    ];
  });

  it('starts with the active season of seasons.json', async () => {
    const load = vi.spyOn(LocalStorageAdapter.prototype, 'loadDataset');
    const { result } = await startApp();
    expect(result.current.seasonId).toBe('2025-26');
    expect(result.current.isArchivedSeason).toBe(false);
    expect(result.current.ties.map((t) => t.id)).toEqual(['2025-26-bvm-7-m1']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('opens the active season, too, when the first try failed', async () => {
    server.isDown = true;
    const { result } = await startApp();
    server.isDown = false;
    await act(() => result.current.reload());
    expect(result.current.seasonId).toBe('2025-26');
  });

  it('opens the archive with a link', async () => {
    window.location.hash = '#/spielplan?season=2026-27';
    const { result } = await startApp();
    expect(result.current.seasonId).toBe('2026-27');
    expect(result.current.isArchivedSeason).toBe(true);
  });
});

describe('The live connection', () => {
  /** Live mode without the real database: the test sends the messages itself. */
  function useLiveConnection() {
    const files = new LocalStorageAdapter();
    const connections: {
      isOpen: boolean;
      send: (ties: Tie[], status: SyncStatus) => void;
    }[] = [];
    liveAdapter = Object.assign(Object.create(files), {
      mode: 'firebase',
      subscribeTies: (
        seedTies: Tie[],
        onUpdate: (ties: Tie[], status: SyncStatus) => void,
      ) => {
        const connection = { isOpen: true, send: onUpdate };
        connections.push(connection);
        onUpdate(seedTies, 'idle');
        return () => {
          connection.isOpen = false;
        };
      },
    });
    return connections;
  }

  it('stays the same when the server has no new data', async () => {
    const connections = useLiveConnection();
    await startApp();
    await wait(30 * MINUTE);
    expect(server.requests).not.toEqual([]);
    expect(connections).toHaveLength(1);
    expect(connections[0]!.isOpen).toBe(true);
  });

  it('runs until the new data is there, and then changes without a gap', async () => {
    const connections = useLiveConnection();
    const { result, seen, statusOf } = await startApp();
    act(() => connections[0]!.send([OPEN_TIE, OTHER_TIE], 'synced_live'));
    seen.length = 0;

    server.files['2026-27/ties.json'] = [FINISHED_TIE, OTHER_TIE];
    const answer = holdAnswers();
    await wait(10 * MINUTE);
    const live = makeTie({ status: 'live', id: OTHER_TIE.id });
    act(() => connections[0]!.send([OPEN_TIE, live], 'synced_live'));
    expect(statusOf(OTHER_TIE.id)).toBe('live');

    await answer();
    expect(connections.map((c) => c.isOpen)).toEqual([false, true]);
    expect(statusOf(OPEN_TIE.id)).toBe('completed');
    // The new connection starts with "idle", but the badge must not flicker
    expect(new Set(seen.map((data) => data.syncStatus))).toEqual(
      new Set(['synced_live']),
    );

    act(() => connections[0]!.send([], 'sync_error'));
    expect(result.current.ties).toHaveLength(2);
    act(() => connections[1]!.send([FINISHED_TIE, live], 'offline_queued'));
    expect(statusOf(OTHER_TIE.id)).toBe('live');
    expect(result.current.syncStatus).toBe('offline_queued');
    act(() => connections[1]!.send([FINISHED_TIE, live], 'idle'));
    expect(result.current.syncStatus).toBe('idle');
  });
});
