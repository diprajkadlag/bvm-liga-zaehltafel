import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeagueDataProvider, useLeagueData } from '../context/LeagueDataContext';
import { setCaptainSessionUnlocked } from '../services/auth/pinAuth';
import { FirebaseFirestoreAdapter } from '../services/data/firebaseAdapter';
import type { DisciplineCode } from '../types/domain';
import { RIGHT_KEY, cloud } from './helpers/fakeFirestore';
import {
  disciplinesWith,
  makeTie,
  sets,
  stubLeagueFetch,
} from './helpers/leagueFixtures';

vi.mock(
  'firebase/app',
  async () => (await import('./helpers/fakeFirestore')).fakeApp,
);
vi.mock(
  'firebase/firestore',
  async () => (await import('./helpers/fakeFirestore')).fakeFirestore,
);
const CONFIG = { apiKey: 'x', projectId: 'x' };
vi.mock('../services/data/dataAdapter', () => ({
  createDataAdapter: () => new FirebaseFirestoreAdapter(CONFIG),
}));

const WIN = { sets: sets('21:15', '21:18'), outcome: 'completed' } as const;
const OPEN_TIE = makeTie();
const FINISHED_TIE = makeTie({
  id: '2026-27-bvm-7-m101',
  status: 'completed',
  disciplines: disciplinesWith({ '1HD': WIN, DD: WIN }),
  updatedAt: '2026-10-10T20:00:00.000Z',
});

async function startApp() {
  const { result, unmount } = renderHook(() => useLeagueData(), {
    wrapper: LeagueDataProvider,
  });
  await waitFor(() => expect(result.current.syncStatus).toBe('synced_live'));
  const shown = (id = OPEN_TIE.id) =>
    result.current.ties.find((t) => t.id === id)!;
  return {
    app: result,
    close: unmount,
    shown,
    discipline: (code: DisciplineCode, id = OPEN_TIE.id) =>
      shown(id).disciplines.find((d) => d.code === code)!,
  };
}

beforeEach(() => {
  cloud.reset();
  setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
  stubLeagueFetch({ ties: [OPEN_TIE, FINISHED_TIE] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('The page with the database', () => {
  it('keeps all entries when a button saves an old state of the match', async () => {
    const { app, close, shown, discipline } = await startApp();
    // "Beendet" waits for the network and keeps the match of this moment
    const waiting = shown();
    await act(async () => {
      await app.current.saveDiscipline(waiting, '1HD', {
        ...discipline('1HD'),
        ...WIN,
      });
      await app.current.saveTie({ ...waiting, status: 'completed' });
    });
    expect(shown().status).toBe('completed');
    expect(discipline('1HD')).toMatchObject(WIN);
    close();

    // Another phone sees the same
    localStorage.clear();
    const phone = await startApp();
    expect(phone.shown().status).toBe('completed');
    expect(phone.discipline('1HD')).toMatchObject(WIN);
    phone.close();
  });

  it('shows the last of two quick taps, before and after the answer', async () => {
    const { app, close, shown } = await startApp();
    let done: Promise<unknown>[] = [];
    act(() => {
      done = [app.current.saveTie({ ...shown(), status: 'live' })];
    });
    expect(shown().status).toBe('live');
    act(() => {
      done.push(app.current.saveTie({ ...shown(), status: 'scheduled' }));
    });
    expect(shown().status).toBe('scheduled');
    await act(async () => void (await Promise.all(done)));
    expect(shown().status).toBe('scheduled');
    close();
  });

  it('shows the official result again after a reset', async () => {
    const { id } = FINISHED_TIE;
    const { app, close, shown, discipline } = await startApp();
    await act(async () => {
      await app.current.saveDiscipline(shown(id), '1HD', {
        ...discipline('1HD', id),
        sets: sets('15:21', '18:21'),
      });
    });
    expect(discipline('1HD', id).sets).toEqual(sets('15:21', '18:21'));
    await act(async () => {
      await app.current.resetTie(id);
    });
    expect(shown(id)).toEqual(FINISHED_TIE);
    close();
  });
});
