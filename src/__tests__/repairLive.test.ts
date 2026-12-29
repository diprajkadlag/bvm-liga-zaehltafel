import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { summarizeTie } from '../domain/aggregation';
import { mergeGuestLineupIntoDisciplines } from '../domain/guestLineup';
import { setCaptainSessionUnlocked } from '../services/auth/pinAuth';
import { FirebaseFirestoreAdapter } from '../services/data/firebaseAdapter';
import {
  readCaptainGuestToken,
  writeCaptainGuestToken,
} from '../services/data/firestoreAuthProof';
import {
  clearGuestLineup,
  publishGuestLineupToken,
  submitGuestLineup,
} from '../services/data/guestLineupService';
import {
  readLocalGuestLineup,
  writeLocalGuestLineup,
} from '../services/data/guestLineupStorage';
import {
  parseLiveDoc,
  toDocument,
  withEntries,
} from '../services/data/liveDoc';
import { DEFAULT_SEASON_ID } from '../services/data/localAdapter';
import { addWaitingEntries } from '../services/data/offlineQueue';
import type {
  DisciplineCode,
  DisciplineMatch,
  GuestLineup,
  Tie,
} from '../types/domain';
import type { SyncStatus } from '../types/sync';
import { cloud, RIGHT_KEY, WRONG_KEY } from './helpers/fakeFirestore';
import { disciplinesWith, makeTie, sets } from './helpers/leagueFixtures';

vi.mock(
  'firebase/app',
  async () => (await import('./helpers/fakeFirestore')).fakeApp,
);
vi.mock(
  'firebase/firestore',
  async () => (await import('./helpers/fakeFirestore')).fakeFirestore,
);

const SEASON = DEFAULT_SEASON_ID;
const TIE = makeTie();
const PATH = `seasons/${SEASON}/ties/${TIE.id}`;
const GUEST_PATH = `seasons/${SEASON}/guestLineups/${TIE.id}`;
const LINK_PATH = `private_guest_tokens/${SEASON}__${TIE.id}`;
const LINK = 'gastlink1234';
const KEYS = { apiKey: 'x', projectId: 'x' };

const result = (outcome: DisciplineMatch['outcome'], ...scores: string[]) => ({
  sets: sets(...scores),
  outcome,
});
const FINAL = result('completed', '21:15', '21:18');

const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1000);

/** The app on one phone. `tie` is the match as the page shows it. */
class Phone {
  readonly adapter = new FirebaseFirestoreAdapter(KEYS);
  ties: Tie[] = [];
  status: SyncStatus = 'idle';
  close: () => void;

  constructor(official: Tie[]) {
    this.close = this.adapter.subscribeTies(official, (ties, status) => {
      this.ties = ties;
      this.status = status;
    });
  }

  get tie(): Tie {
    return this.ties.find((tie) => tie.id === TIE.id)!;
  }

  get waiting(): number {
    return this.adapter.getPendingCount();
  }

  discipline(code: DisciplineCode): DisciplineMatch {
    return this.tie.disciplines.find((d) => d.code === code)!;
  }

  save(changes: Partial<Tie>, tie = this.tie) {
    return this.adapter.saveTie({ ...tie, ...changes });
  }

  count(code: DisciplineCode, changes: Partial<DisciplineMatch>) {
    const discipline = { ...this.discipline(code), ...changes };
    return this.adapter.saveDiscipline(this.tie, code, discipline);
  }
}

const phones: Phone[] = [];
async function openApp(official: Tie[] = [TIE]): Promise<Phone> {
  const phone = new Phone(official);
  phones.push(phone);
  await seconds(0);
  return phone;
}

function setReception(isOnline: boolean): void {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(isOnline);
  if (isOnline) cloud.goOnline();
  else cloud.isOffline = true;
  window.dispatchEvent(new Event(isOnline ? 'online' : 'offline'));
}

const saved = (path = PATH) => parseLiveDoc(cloud.docs.get(path));
const savedDiscipline = (code: DisciplineCode) =>
  saved()?.disciplines.find((d) => d.code === code);

/** Another phone with the newest state enters something. */
function enterOnOtherPhone(
  changes: Record<string, unknown>,
  changedAt = new Date().toISOString(),
): void {
  const entries = Object.entries(changes).map(([field, value]) => ({
    field,
    value,
    changedAt,
    match: TIE,
  }));
  cloud.write(PATH, {
    ...toDocument(withEntries(saved(), entries)),
    savedAt: cloud.serverTime,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-16T18:00:00Z') });
  vi.stubEnv('VITE_FIREBASE_API_KEY', KEYS.apiKey);
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', KEYS.projectId);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  cloud.reset();
  setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
});

afterEach(() => {
  for (const phone of phones.splice(0)) phone.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('entries that wait on the phone', () => {
  it('an old entry never replaces a newer result (live-adapter 1)', async () => {
    const phone = await openApp();
    setReception(false);
    await phone.count('1HD', result('live', '21:15', '5:3'));
    expect(phone.status).toBe('offline_queued');
    expect(phone.waiting).toBe(1);

    await seconds(600);
    enterOnOtherPhone({ '1HD.result': FINAL, status: 'completed' });
    setReception(true);
    await seconds(10);

    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(saved()?.status).toBe('completed');
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
    expect(phone.tie.status).toBe('completed');
    expect(phone.waiting).toBe(0);
    expect(phone.status).toBe('synced_live');
  });

  it('goes out after the right PIN, but not over a newer result (race R4)', async () => {
    setCaptainSessionUnlocked(true, { pinToken: WRONG_KEY });
    const phone = await openApp();
    await phone.count('1HD', result('live', '21:15', '5:3'));
    await phone.count('DD', result('live', '7:7'));
    await seconds(10);
    expect(phone.status).toBe('sync_error');

    await seconds(7 * 86_400);
    enterOnOtherPhone({ '1HD.result': FINAL, status: 'completed' });
    setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
    await seconds(0);

    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(savedDiscipline('DD')).toMatchObject(result('live', '7:7'));
    expect(saved()?.status).toBe('completed');
    expect(phone.waiting).toBe(0);
  });

  it('a save during the sending is not lost (race R3)', async () => {
    const other = makeTie({ id: '2026-27-bvm-7-m101' });
    const phone = await openApp([TIE, other]);
    setReception(false);
    await phone.adapter.saveTie({ ...other, status: 'live' });
    await phone.count('1HD', result('live', '21:15', '5:3'));

    // The captain counts on, exactly when the list goes out
    cloud.beforeCommit = () => {
      void phone.count('1HD', FINAL);
    };
    setReception(true);
    await seconds(10);
    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(saved()?.revision).toBe(1); // The old score never went out
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
    expect(phone.waiting).toBe(0);
  });

  it('an older entry does not show over a newer result', async () => {
    const changedAt = new Date().toISOString();
    await seconds(60);
    enterOnOtherPhone({ '1HD.result': FINAL });
    (await openApp()).close();
    const old = { field: '1HD.result', value: result('live', '5:3') };
    addWaitingEntries(SEASON, [{ ...old, changedAt, match: TIE }]);
    setReception(false);
    expect((await openApp()).discipline('1HD')).toMatchObject(FINAL);
  });

  it('one more attempt works when the answer got lost (live-adapter 6)', async () => {
    const phone = await openApp();
    cloud.losesNextAnswer = true;
    const answer = await phone.count('1HD', FINAL);
    expect(answer.status).toBe('offline_queued');
    expect(savedDiscipline('1HD')).toMatchObject(FINAL);

    await seconds(6);
    expect(phone.status).toBe('synced_live');
    expect(phone.waiting).toBe(0);
    expect(saved()?.revision).toBe(1);
  });

  it('stays on the phone when the app closes before the database answers (live-adapter 12)', async () => {
    const phone = await openApp();
    cloud.isOffline = true;
    const save = phone.count('1HD', result('live', '20:18'));
    phone.close();
    await save;

    cloud.isOffline = false;
    const next = await openApp();
    expect(next.discipline('1HD')).toMatchObject(result('live', '20:18'));
    expect(savedDiscipline('1HD')).toMatchObject(result('live', '20:18'));
  });

  it('tries again on its own when the internet works only sometimes', async () => {
    const phone = await openApp();
    cloud.isOffline = true; // The phone itself still says "online"
    await phone.count('1HD', FINAL);
    expect(phone.status).toBe('offline_queued');
    await seconds(30);
    expect(phone.waiting).toBe(1);
    cloud.isOffline = false;
    await seconds(60);
    expect(phone.waiting).toBe(0);
    expect(phone.status).toBe('synced_live');
  });

  it('entries of the first version of the app still go out', async () => {
    const disciplines = disciplinesWith({
      '1HD': { ...FINAL, updatedAt: '2027-01-16T17:00:00.000Z' },
      DD: { ...result('live', '3:2'), updatedAt: '2027-01-16T17:30:00.000Z' },
    });
    const tieSnapshot = {
      ...TIE,
      status: 'live',
      disciplines,
      updatedAt: '2027-01-16T17:30:00.000Z',
    };
    localStorage.setItem(
      `bvm_zaehl_pending_queue_${SEASON}`,
      JSON.stringify([
        { id: 'q1', tieId: TIE.id, disciplineCode: 'DD', tieSnapshot, createdAt: 'x' },
      ]),
    );
    const newer = result('live', '11:9');
    enterOnOtherPhone({ '1HD.result': newer }, '2027-01-16T16:00:00.000Z');
    const phone = await openApp();
    expect(phone.waiting).toBe(0);
    expect(savedDiscipline('DD')).toMatchObject(result('live', '3:2'));
    // The waiting entry was only for the mixed doubles
    expect(savedDiscipline('1HD')).toMatchObject(newer);
    expect(saved()?.status).toBe('scheduled');
  });

  it('the open link of the first version does not hold back the entry', async () => {
    // The first version sent the code of the link on its own, not with the match
    const tieSnapshot = {
      ...TIE,
      status: 'live',
      guestLineupEnabled: true,
      updatedAt: '2027-01-16T17:30:00.000Z',
    };
    localStorage.setItem(
      `bvm_zaehl_pending_queue_${SEASON}`,
      JSON.stringify([
        { id: 'q1', tieId: TIE.id, tieSnapshot, createdAt: 'x' },
      ]),
    );
    const phone = await openApp();
    expect([phone.waiting, phone.status]).toEqual([0, 'synced_live']);
    expect(saved()?.status).toBe('live');
    expect(cloud.docs.has(LINK_PATH)).toBe(false);
  });

  it('works without storage, for example in a private window', async () => {
    const store = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
    const phone = await openApp();
    setReception(false);
    await phone.count('1HD', FINAL);
    expect(phone.waiting).toBe(1);
    setReception(true);
    await seconds(0);
    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(phone.waiting).toBe(0);
    store.mockRestore();
  });
});

describe('two phones in the same match', () => {
  it('a save writes only what the captain changed (live-adapter 2)', async () => {
    const phone = await openApp();
    setReception(false);
    await phone.count('1HD', FINAL);
    enterOnOtherPhone({ 'DD.result': FINAL, 'DD.note': 'Netzroller' });
    await phone.save({ status: 'live' });
    setReception(true);
    await seconds(10);

    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(savedDiscipline('DD')).toMatchObject({ ...FINAL, note: 'Netzroller' });
    expect(phone.discipline('DD')).toMatchObject(FINAL);
    expect(phone.tie.status).toBe('live');
  });

  it('a page with an old state does not bring old values back (race R2)', async () => {
    const phone = await openApp();
    await phone.count('1HD', result('live', '6:0'));
    const oldTie = phone.tie;
    await seconds(1);
    enterOnOtherPhone({ '1HD.result': FINAL, '2HD.result': FINAL });
    expect(phone.discipline('1HD')).toMatchObject(FINAL);

    await phone.save({ status: 'completed' }, oldTie);
    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(savedDiscipline('2HD')).toMatchObject(FINAL);
    expect(saved()?.status).toBe('completed');

    // The same tap once more costs nothing
    const { writes } = cloud;
    await phone.save({ status: 'completed' }, oldTie);
    expect(cloud.writes).toBe(writes);
  });

  it('a point does not undo the court that another phone entered during the save', async () => {
    const phone = await openApp();
    const draft = { ...phone.discipline('1HD'), ...result('live', '1:0') };
    cloud.beforeCommit = () => {
      enterOnOtherPhone({ '1HD.court': 4 });
      expect(phone.discipline('1HD').court).toBe(4);
      // The scorer still has its own state, without the court
      const next = { ...draft, ...result('live', '2:0') };
      void phone.adapter.saveDiscipline(phone.tie, '1HD', next);
    };
    await phone.adapter.saveDiscipline(phone.tie, '1HD', draft);
    await seconds(10);
    expect(savedDiscipline('1HD')).toMatchObject({
      ...result('live', '2:0'),
      court: 4,
    });
  });

  it('a phone with a fast clock does not keep its old score (race R1)', async () => {
    enterOnOtherPhone(
      { '1HD.result': result('live', '21:15', '5:3') },
      new Date(Date.now() + 600_000).toISOString(),
    );
    const phone = await openApp();
    await phone.count('1HD', FINAL);
    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
  });

  it('a new phone does not delete what it has not seen yet (live-adapter 2)', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL, '2HD.result': FINAL });
    const phone = new Phone([TIE]);
    phones.push(phone);
    await phone.save({ status: 'live' }); // Before the first answer of the database
    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(savedDiscipline('2HD')).toMatchObject(FINAL);
    expect(saved()?.status).toBe('live');
  });

  it('a late point does not open a finished match again (live-adapter 3)', async () => {
    const phone = await openApp();
    await phone.save({ status: 'live' });
    setReception(false);
    await phone.count('DD', FINAL);
    await seconds(60);
    enterOnOtherPhone({ status: 'completed' });
    const { revision } = saved()!;
    setReception(true);
    await seconds(10);
    expect(savedDiscipline('DD')).toMatchObject(FINAL);
    expect(saved()?.status).toBe('completed');
    expect(saved()!.revision).toBeGreaterThan(revision);
    expect(phone.tie.status).toBe('completed');
  });

  it('a removed note and a removed court stay removed (live-adapter 4)', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL, '1HD.note': 'Falsch', '1HD.court': 3 });
    const phone = await openApp();
    await phone.count('1HD', { note: undefined, court: undefined });
    await phone.save({ status: 'completed' });
    expect(savedDiscipline('1HD')).toEqual({
      code: '1HD',
      homePlayers: ['', ''],
      awayPlayers: ['', ''],
      ...FINAL,
    });
    expect(phone.discipline('1HD').note).toBeUndefined();
  });

  it('home and guest changed places after the entry', async () => {
    const turned = makeTie({
      isHome: false,
      homeTeamName: TIE.awayTeamName,
      awayTeamName: TIE.homeTeamName,
    });
    enterOnOtherPhone({
      '1HD.homePlayers': ['Anna', 'Berta'],
      '1HD.result': result('home_retired', '21:15', '3:9'),
      tieWalkover: 'home_walkover_win',
    });
    const phone = await openApp([turned]);
    expect(phone.tie.tieWalkover).toBe('away_walkover_win');
    expect(phone.discipline('1HD')).toMatchObject({
      awayPlayers: ['Anna', 'Berta'],
      ...result('away_retired', '15:21', '9:3'),
    });
    await phone.count('1HD', { awayPlayers: ['Anna', 'Clara'] });
    expect(phone.discipline('1HD').awayPlayers).toEqual(['Anna', 'Clara']);
    expect(phone.discipline('1HD')).toMatchObject(
      result('away_retired', '15:21', '9:3'),
    );
  });
});

describe('the official result', () => {
  const card = (won: number) =>
    disciplinesWith({}).map((d, index) => ({
      ...d,
      homePlayers: d.homePlayers.map(() => 'Offiziell'),
      ...(index < won ? FINAL : result('completed', '15:21', '18:21')),
    }));
  const official = makeTie({
    status: 'completed',
    disciplines: card(3),
    updatedAt: '2027-01-16T20:00:00.000Z',
    revision: 3,
    syncSource: 'github-sync',
  });
  const score = ({ tie }: Phone) => {
    const { homeMatches, awayMatches } = summarizeTie(tie);
    return `${homeMatches}:${awayMatches}`;
  };

  it('stays on the screen over older entries', async () => {
    enterOnOtherPhone({ 'GD.result': result('live', '5:3'), status: 'live' });
    const phone = await openApp([official]);
    expect(score(phone)).toBe('3:5');
    expect(phone.tie.status).toBe('completed');
    expect(phone.discipline('GD')).toMatchObject(
      result('completed', '15:21', '18:21'),
    );
  });

  it('a later correction of one discipline counts', async () => {
    vi.setSystemTime(new Date('2027-01-17T10:00:00Z'));
    const phone = await openApp([official]);
    await phone.count('GD', FINAL);
    expect(score(phone)).toBe('4:4');
    expect(phone.tie.lockedByCaptain).toBe(true);
    expect(phone.discipline('GD').homePlayers).toEqual([
      'Offiziell',
      'Offiziell',
    ]);
  });
});

describe('"Zurücksetzen"', () => {
  it('shows the official state on all phones', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL, status: 'live', '1HD.note': 'x' });
    const phone = await openApp();
    expect(await phone.adapter.resetTie(TIE.id)).toBe('synced_live');
    expect(phone.tie).toBe(TIE);
    expect(saved()).toMatchObject({ status: 'scheduled', disciplines: [] });

    localStorage.clear();
    setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
    expect((await openApp()).tie).toBe(TIE);
  });

  it('old entries of another phone do not come back, new ones count (live-adapter 4)', async () => {
    const phone = await openApp();
    setReception(false);
    await phone.count('1HD', FINAL);
    await seconds(60);
    enterOnOtherPhone({ reset: null });
    await seconds(60);
    await phone.count('DD', result('live', '1:0'));
    setReception(true);
    await seconds(10);
    expect(savedDiscipline('1HD')).toBeUndefined();
    expect(savedDiscipline('DD')).toMatchObject(result('live', '1:0'));
    expect(phone.waiting).toBe(0);
  });

  it('does not touch the link of the opponent', async () => {
    const phone = await openApp();
    await publishGuestLineupToken(SEASON, TIE.id, LINK);
    await phone.count('1HD', FINAL);
    await phone.adapter.resetTie(TIE.id);
    expect(phone.discipline('1HD').sets).toEqual([]);
    expect(phone.tie.guestLineupEnabled).toBe(true);
  });

  it('without reception it waits, and entries after it count', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL, status: 'live' });
    const phone = await openApp();
    setReception(false);
    await phone.count('DD', FINAL); // This entry waits on the phone, too
    await seconds(60);
    expect(await phone.adapter.resetTie(TIE.id)).toBe('offline_queued');
    expect(phone.tie).toBe(TIE);
    await phone.count('2HD', result('live', '4:2'));
    setReception(true);
    await seconds(10);
    expect(saved()?.disciplines.map((d) => d.code)).toEqual(['2HD']);
    expect(saved()?.status).toBe('scheduled');
  });

  it('keeps the entries when the database refuses the PIN', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL });
    const phone = await openApp();
    setCaptainSessionUnlocked(true, { pinToken: WRONG_KEY });
    expect(await phone.adapter.resetTie(TIE.id)).toBe('sync_error');
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
    expect(savedDiscipline('1HD')).toMatchObject(FINAL);
    expect(phone.waiting).toBe(0);
  });
});

describe('the connection to the database', () => {
  it('reads only the changes at the next start (live-adapter 7)', async () => {
    for (let i = 0; i < 40; i += 1) {
      const id = `m${i}`;
      cloud.write(`seasons/${SEASON}/ties/${id}`, {
        ...toDocument(
          withEntries(undefined, [
            {
              field: 'status',
              value: 'live',
              changedAt: '2027-01-16T17:00:00.000Z',
              match: { ...TIE, id },
            },
          ]),
        ),
        savedAt: cloud.serverTime,
      });
      cloud.seconds += 60;
    }
    (await openApp()).close();
    expect(cloud.reads).toBe(40);

    cloud.reads = 0;
    enterOnOtherPhone({ '1HD.result': FINAL });
    const phone = await openApp();
    expect(cloud.reads).toBeLessThan(5);
    expect(phone.ties).toHaveLength(41);
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
  });

  it('reads everything again when somebody emptied the database', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL });
    (await openApp()).close();
    cloud.docs.clear();
    const phone = await openApp();
    expect(phone.tie).toBe(TIE);
  });

  it('a match that somebody deleted in the database shows the official state', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL });
    const phone = await openApp();
    cloud.delete(PATH);
    expect(phone.tie).toBe(TIE);
    phone.close();
    cloud.isOffline = true;
    expect((await openApp()).tie).toBe(TIE);
  });

  it('an older message that comes late does not replace the newer state', async () => {
    const phone = await openApp();
    enterOnOtherPhone({ '1HD.court': 4 });
    const older = cloud.docs.get(PATH)!;
    await phone.count('1HD', FINAL);
    cloud.write(PATH, older);
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
  });

  it('sends points together, at most every 5 seconds (live-adapter 7)', async () => {
    const phone = await openApp();
    cloud.writes = 0;
    for (let point = 1; point <= 20; point += 1) {
      await phone.count('1HD', result('live', `${point}:0`));
      await seconds(0.5);
    }
    expect(phone.status).toBe('synced_live');
    await seconds(5);
    expect(savedDiscipline('1HD')).toMatchObject(result('live', '20:0'));
    expect(cloud.writes / 2).toBeLessThanOrEqual(4); // Each save also writes a proof
  });

  it('sends the last points at once when the app goes into the background', async () => {
    const phone = await openApp();
    await phone.count('1HD', result('live', '1:0'));
    await phone.count('1HD', result('live', '2:0'));
    expect(savedDiscipline('1HD')).toMatchObject(result('live', '1:0'));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await seconds(0);
    expect(savedDiscipline('1HD')).toMatchObject(result('live', '2:0'));
    // No reads for an app that nobody looks at
    await seconds(31);
    expect(cloud.listeners.size).toBe(0);

    enterOnOtherPhone({ '1HD.result': FINAL });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await seconds(0);
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
  });

  it('sends the last points at once when the captain opens another season', async () => {
    const phone = await openApp();
    await phone.count('1HD', result('live', '1:0'));
    await phone.count('1HD', result('live', '2:0'));
    phone.close();
    await seconds(0);
    expect(savedDiscipline('1HD')).toMatchObject(result('live', '2:0'));
  });

  it('comes back after an error, and the badge is not green before (live-adapter 8)', async () => {
    const phone = await openApp();
    expect(phone.status).toBe('synced_live');
    cloud.endConnections();
    expect(phone.status).toBe('offline_queued');
    enterOnOtherPhone({ '1HD.result': FINAL });
    await phone.save({ status: 'live' });
    expect(phone.status).toBe('offline_queued');

    await seconds(31);
    expect(phone.status).toBe('synced_live');
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
  });

  it('one part that is not valid does not hide the match (live-adapter 10)', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL, '2HD.result': FINAL });
    const data = structuredClone(cloud.docs.get(PATH)!) as {
      disciplines: Record<string, Record<string, unknown>>;
      changedAt: Record<string, string>;
    };
    data.disciplines['1HD']!.note = 'x'.repeat(400);
    data.disciplines['2HD']!.court = 'drei';
    Object.assign(data.changedAt, { '1HD.note': 'a', '2HD.court': 'a' });
    cloud.docs.set(PATH, data);
    const phone = await openApp();
    expect(phone.discipline('1HD').note).toBe('x'.repeat(300));
    expect(phone.discipline('2HD')).toMatchObject(FINAL);
    expect(phone.discipline('2HD').court).toBeUndefined();
  });

  it('shows the last known results without reception', async () => {
    enterOnOtherPhone({ '1HD.result': FINAL });
    (await openApp()).close();
    cloud.isOffline = true;
    const phone = await openApp();
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
    expect(phone.status).toBe('idle'); // Not green without an answer
  });

  it('the copy of the first version counts only until the first answer', async () => {
    const disciplines = disciplinesWith({ '1HD': FINAL });
    const copy = { ...TIE, disciplines, syncSource: 'firebase' };
    localStorage.setItem(
      `bvm_zaehl_data_${SEASON}`,
      JSON.stringify({ [TIE.id]: copy }),
    );
    cloud.isOffline = true;
    const phone = await openApp();
    expect(phone.discipline('1HD')).toMatchObject(FINAL);
    phone.close();

    cloud.isOffline = false; // The database does not have this match
    (await openApp()).close();
    cloud.isOffline = true;
    expect((await openApp()).tie).toBe(TIE);
  });
});

describe('the line-up of the opponent', () => {
  const guest = (updatedAt: string): GuestLineup => ({
    tieId: TIE.id,
    season: TIE.season,
    lineup: { '1HD': ['Gast Eins', 'Gast Zwei'] },
    updatedAt,
  });
  const shownNames = (phone: Phone) =>
    mergeGuestLineupIntoDisciplines(
      phone.tie.disciplines,
      readLocalGuestLineup(SEASON, TIE.id),
      true,
      phone.tie.status,
    ).disciplines.find((d) => d.code === '1HD')?.awayPlayers;

  it('stays visible after an own entry (live-adapter 11)', async () => {
    const phone = await openApp();
    writeLocalGuestLineup(SEASON, guest(new Date().toISOString()));
    await seconds(60);
    await phone.count('1HD', { homePlayers: ['Anna', 'Berta'], ...FINAL });
    expect(shownNames(phone)).toEqual(['Gast Eins', 'Gast Zwei']);
  });

  it('the captain can correct it, also when the clock of the opponent is fast (security F3)', async () => {
    const phone = await openApp();
    const inOneHour = new Date(Date.now() + 3_600_000).toISOString();
    writeLocalGuestLineup(SEASON, guest(inOneHour));
    await phone.count('1HD', { awayPlayers: ['Neu Eins', 'Neu Zwei'] });
    expect(shownNames(phone)).toEqual(['Neu Eins', 'Neu Zwei']);
  });

  it('a link that was opened without reception works later (live-adapter 9)', async () => {
    const phone = await openApp();
    setReception(false);
    expect(await publishGuestLineupToken(SEASON, TIE.id, LINK)).toBe(false);
    await phone.save({ guestLineupEnabled: true });
    expect(phone.tie.guestLineupEnabled).toBe(true);
    expect(readCaptainGuestToken(SEASON, TIE.id)).toBe(LINK);
    setReception(true);
    await seconds(0);
    expect(cloud.docs.get(LINK_PATH)).toMatchObject({ token: LINK, active: true });
    expect(saved()?.guestLineupEnabled).toBe(true);
    expect(JSON.stringify(cloud.docs.get(PATH))).not.toContain(LINK);
  });

  it('the captain keeps the link until it is really closed (security F4)', async () => {
    writeCaptainGuestToken(SEASON, TIE.id, LINK);
    const phone = await openApp();
    await publishGuestLineupToken(SEASON, TIE.id, LINK);
    setReception(false);
    expect(await publishGuestLineupToken(SEASON, TIE.id, null)).toBe(false);
    expect(readCaptainGuestToken(SEASON, TIE.id)).toBe(LINK);
    setReception(true);
    await seconds(0);
    expect(cloud.docs.get(LINK_PATH)).toMatchObject({ token: null, active: false });
    expect(readCaptainGuestToken(SEASON, TIE.id)).toBeNull();
    expect(phone.tie.guestLineupEnabled).toBe(false);
  });

  it('the opponent hears the truth when nothing was sent (security F5, live-adapter 5)', async () => {
    const phone = await openApp();
    await publishGuestLineupToken(SEASON, TIE.id, LINK);
    const payload = { ...guest(new Date().toISOString()), guestToken: LINK };
    cloud.isOffline = true;
    const offline = await submitGuestLineup(SEASON, payload);
    expect(offline).toMatchObject({ ok: false });
    expect(offline.error).toContain('Noch nicht gesendet');
    expect(readLocalGuestLineup(SEASON, TIE.id)).toBeNull();

    cloud.isOffline = false;
    expect(await submitGuestLineup(SEASON, payload)).toEqual({
      ok: true,
      source: 'live',
    });
    expect(cloud.docs.get(GUEST_PATH)).not.toHaveProperty('guestToken');

    await publishGuestLineupToken(SEASON, TIE.id, null);
    const closed = await submitGuestLineup(SEASON, payload);
    expect(closed.error).toContain('nicht mehr aktiv');
    expect(phone.status).toBe('synced_live');
  });

  it('what the opponent heard is "not sent" does not arrive later', async () => {
    await openApp();
    await publishGuestLineupToken(SEASON, TIE.id, LINK);
    cloud.beforeCommit = async () => {
      await new Promise((resolve) => setTimeout(resolve, 6000));
      // The match changed in the meantime, so Firebase starts again
      enterOnOtherPhone({ '1HD.result': FINAL });
    };
    const payload = { ...guest(new Date().toISOString()), guestToken: LINK };
    const answer = submitGuestLineup(SEASON, payload);
    await seconds(10);
    expect((await answer).error).toContain('Noch nicht gesendet');
    expect(cloud.docs.has(GUEST_PATH)).toBe(false);
  });

  it('the newest names count, also when the clock of the opponent is slow', async () => {
    const phone = await openApp();
    await publishGuestLineupToken(SEASON, TIE.id, LINK);
    await phone.count('1HD', { awayPlayers: ['Alt Eins', 'Alt Zwei'] });
    await seconds(10);
    vi.setSystemTime(Date.now() - 3_600_000);
    await submitGuestLineup(SEASON, { ...guest('x'), guestToken: LINK });
    expect(shownNames(phone)).toEqual(['Gast Eins', 'Gast Zwei']);
  });

  it('the captain empties it on all phones, a later one stays', async () => {
    await openApp();
    await publishGuestLineupToken(SEASON, TIE.id, LINK);
    const payload = { ...guest('x'), guestToken: LINK };
    await submitGuestLineup(SEASON, payload);
    await clearGuestLineup(SEASON, TIE);
    expect(cloud.docs.get(GUEST_PATH)).toMatchObject({ lineup: {} });
    expect(readLocalGuestLineup(SEASON, TIE.id)).toBeNull();

    setReception(false);
    await clearGuestLineup(SEASON, TIE);
    setReception(true);
    cloud.docs.set(GUEST_PATH, guest('2027-01-16T19:00:00.000Z') as never);
    await seconds(0);
    expect(cloud.docs.get(GUEST_PATH)?.lineup).toHaveProperty('1HD');
  });
});

describe('the import of an exported file', () => {
  it('adds what is missing, but what is newer here stays', async () => {
    const phone = await openApp();
    await phone.count('1HD', result('live', '11:9'));
    await phone.count('2HD', FINAL);
    await seconds(6);
    const file = phone.adapter.exportTiesJson(phone.ties);
    await phone.count('1HD', FINAL);
    await seconds(6);
    cloud.docs.clear();
    phone.close();
    localStorage.clear();
    setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
    enterOnOtherPhone({ '1HD.result': FINAL });

    const next = await openApp();
    const answer = await next.adapter.importTiesJson(file, next.ties);
    expect(answer.result).toEqual({ ok: true, importedCount: 1, skippedCount: 0 });
    expect(savedDiscipline('2HD')).toMatchObject(FINAL);
    expect(savedDiscipline('1HD')).toMatchObject(FINAL);

    const again = await next.adapter.importTiesJson(file, next.ties);
    expect(again.result).toMatchObject({ importedCount: 0, skippedCount: 1 });
    expect((await next.adapter.importTiesJson('{', [])).result.ok).toBe(false);
  });
});

it('the archive stays closed', async () => {
  const adapter = new FirebaseFirestoreAdapter(KEYS);
  await expect(adapter.saveTie(TIE, '2025-26', 'archived')).rejects.toThrow(
    'schreibgeschützt',
  );
  const { result: answer } = await adapter.importTiesJson('[]', [], '2025-26', 'archived');
  expect(answer.ok).toBe(false);

  // An entry that did not go out before the end of the season stays where it is
  const entry = { field: 'status', value: 'live', changedAt: new Date().toISOString() };
  addWaitingEntries('2025-26', [{ ...entry, match: TIE }]);
  const onUpdate = vi.fn();
  adapter.subscribeTies([TIE], onUpdate, undefined, '2025-26', 'archived')();
  await seconds(1);
  expect(onUpdate).toHaveBeenLastCalledWith([TIE], 'idle');
  expect(cloud.docs.size).toBe(0);
});
