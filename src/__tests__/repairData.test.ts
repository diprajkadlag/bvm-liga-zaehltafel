import { afterEach, describe, expect, it, vi } from 'vitest';
import { summarizeTie } from '../domain/aggregation';
import { buildLiveDateStrip, filterTiesForDate } from '../domain/liveDateStrip';
import {
  canIncrementScore,
  evaluateDiscipline,
  validateDisciplineSets,
  validateSetScore,
} from '../domain/scoring';
import { mergeEdit, reconcileTie } from '../domain/tieReconcile';
import {
  DEFAULT_SEASON_ID,
  LocalStorageAdapter,
  TIE_OVERRIDES_STORAGE_KEY,
  readLocalOverrides,
} from '../services/data/localAdapter';
import type { DisciplineCode, DisciplineMatch, Tie } from '../types/domain';
import type { SyncStatus } from '../types/sync';
import { computePlayerStats } from '../utils/playerStats';
import {
  disciplinesWith,
  emptyDisciplines,
  makeTie,
  readPublicData,
  sets,
  stubLeagueFetch,
} from './helpers/leagueFixtures';

const BEFORE = '2027-01-16T16:00:00.000Z';
const OFFICIAL_TIME = '2027-01-16T21:00:00.000Z';
const AFTER = '2027-01-17T10:00:00.000Z';

/** The first `played` disciplines have a result, the home team won `won` of them. */
function card(
  played: number,
  won: number,
  name = 'Turnier De',
  updatedAt?: string,
): DisciplineMatch[] {
  return emptyDisciplines().map((d, i) =>
    i >= played
      ? d
      : {
          ...d,
          homePlayers: d.homePlayers.map(() => name),
          sets: i < won ? sets('21:9', '21:9') : sets('9:21', '9:21'),
          outcome: 'completed',
          ...(updatedAt ? { updatedAt } : {}),
        },
  );
}

/** A scorecard in which one discipline has other content. */
const withDiscipline = (
  disciplines: DisciplineMatch[],
  code: DisciplineCode,
  changes: Partial<DisciplineMatch>,
) => disciplines.map((d) => (d.code === code ? { ...d, ...changes } : d));

const scoreOf = (tie: Tie) => {
  const { homeMatches, awayMatches, winner } = summarizeTie(tie);
  return `${tie.status} ${homeMatches}:${awayMatches} ${winner}`;
};

const discipline = (tie: Tie | undefined, code: DisciplineCode) =>
  tie?.disciplines.find((d) => d.code === code);

const LINEUP = card(8, 0, 'Lukas Weber').map((d) => ({
  ...d,
  sets: [],
  outcome: 'pending' as const,
}));

const OFFICIAL_MATCHES: Record<string, Partial<Tie>> = {
  'no result yet': {},
  'a cancellation': { status: 'cancelled' },
  'the scorecard 3:5': { status: 'completed', disciplines: card(8, 3) },
  'only the total 3:5': {
    status: 'completed',
    officialHeadlineScore: { home: 3, away: 5 },
  },
  'the walkover 0:8': {
    status: 'completed',
    tieWalkover: 'away_walkover_win',
    officialHeadlineScore: { home: 0, away: 8 },
  },
};

const ENTRIES: Record<string, Partial<Tie>> = {
  nothing: {},
  'a lineup': { disciplines: LINEUP },
  '3 results, live': { status: 'live', disciplines: card(3, 2, 'Lukas Weber') },
  '8 results, live': { status: 'live', disciplines: card(8, 5, 'Lukas Weber') },
  '3 results, finished': {
    status: 'completed',
    disciplines: card(3, 2, 'Lukas Weber'),
  },
  '8 results, finished': {
    status: 'completed',
    disciplines: card(8, 5, 'Lukas Weber'),
  },
  'the walkover 8:0': {
    status: 'completed',
    tieWalkover: 'home_walkover_win',
  },
};

const PAIRS = Object.keys(OFFICIAL_MATCHES).flatMap((official) =>
  Object.keys(ENTRIES).map((entry) => [official, entry] as const),
);

describe('Official match and entry of a captain, all 210 combinations', () => {
  it.each(PAIRS)('turnier.de has %s, the captain entered %s', (o, e) => {
    for (const isEntryNewer of [false, true]) {
      for (const revision of [4, 5, 6]) {
        const official = makeTie({
          ...OFFICIAL_MATCHES[o],
          revision: 5,
          updatedAt: OFFICIAL_TIME,
        });
        const entry = makeTie({
          ...ENTRIES[e],
          revision,
          updatedAt: isEntryNewer ? AFTER : BEFORE,
          syncSource: 'local',
        });
        const shown = reconcileTie(official, entry);

        // An official result is never hidden, an entry never gets lost
        expect(scoreOf(shown)).toBe(
          scoreOf(o === 'no result yet' ? entry : official),
        );
        const showsEntry = o === 'no result yet' || o === 'only the total 3:5';
        expect(shown.disciplines).toEqual(
          (showsEntry ? entry : official).disciplines,
        );
        expect(reconcileTie(official, shown)).toEqual(shown);
      }
    }
  });
});

describe('Official total of a match', () => {
  const score = (played: number, won: number, home: number, away: number) =>
    summarizeTie(
      makeTie({
        status: 'completed',
        disciplines: card(played, won),
        officialHeadlineScore: { home, away },
      }),
    );

  it('counts when single results are missing', () => {
    expect(score(6, 4, 4, 4)).toMatchObject({
      homeMatches: 4,
      awayMatches: 4,
      winner: 'draw',
      leaguePoints: { home: 1, away: 1 },
      decidedDisciplines: 6,
      usesHeadlineFallback: true,
    });
  });

  it('counts when the association changed the rating afterwards', () => {
    expect(score(8, 6, 7, 1)).toMatchObject({
      homeMatches: 7,
      awayMatches: 1,
      winner: 'home',
    });
  });

  it('is the sum of the scorecard in all other matches', () => {
    expect(score(8, 5, 5, 3)).toMatchObject({
      homeMatches: 5,
      awayMatches: 3,
      usesHeadlineFallback: false,
    });
  });

  it('does not count before the end of the match', () => {
    const live = makeTie({
      status: 'live',
      disciplines: card(3, 2),
      officialHeadlineScore: { home: 5, away: 3 },
    });
    expect(scoreOf(live)).toBe('live 2:1 pending');
  });
});

describe('Correction of an official result', () => {
  const official = makeTie({
    status: 'completed',
    disciplines: card(8, 3),
    revision: 5,
    updatedAt: OFFICIAL_TIME,
  });
  /** The home team lost the 1. HD, turnier.de has a win. */
  const correctedAt = (updatedAt: string) =>
    makeTie({
      ...official,
      disciplines: withDiscipline(official.disciplines, '1HD', {
        sets: sets('9:21', '9:21'),
        updatedAt,
      }),
      revision: 6,
      updatedAt,
      syncSource: 'local',
    });

  it('shows a discipline that the captain changed after it', () => {
    const shown = reconcileTie(official, correctedAt(AFTER));
    expect(scoreOf(shown)).toBe('completed 2:6 away');
    expect(shown.lockedByCaptain).toBe(true);
  });

  it('does not show a discipline that the captain entered before it', () => {
    expect(reconcileTie(official, correctedAt(BEFORE))).toBe(official);
  });

  it('ends when turnier.de has a newer version of the result', () => {
    const newer = { ...official, revision: 6, updatedAt: AFTER };
    expect(reconcileTie(newer, correctedAt(OFFICIAL_TIME))).toBe(newer);
  });

  it('keeps the official total until the scorecard is complete', () => {
    const totalOnly = makeTie({
      status: 'completed',
      officialHeadlineScore: { home: 3, away: 5 },
      updatedAt: OFFICIAL_TIME,
    });
    const enter = (played: number) =>
      reconcileTie(
        totalOnly,
        makeTie({
          disciplines: card(played, 4, 'Lukas Weber', AFTER),
          revision: 2,
          updatedAt: AFTER,
        }),
      );
    expect(scoreOf(enter(7))).toBe('completed 3:5 away');
    expect(discipline(enter(7), '1HD')?.homePlayers[0]).toBe('Lukas Weber');
    expect(scoreOf(enter(8))).toBe('completed 4:4 draw');
  });
});

describe('Entry of a captain when the official schedule changes', () => {
  const entry = makeTie({
    status: 'live',
    tieWalkover: 'home_walkover_win',
    disciplines: disciplinesWith({
      '1HD': {
        homePlayers: ['Lukas Weber', 'Jonas Alt'],
        awayPlayers: ['Paul Gast', ''],
        sets: sets('21:15', '11:3'),
        outcome: 'away_retired',
        note: 'Aufgabe wegen Verletzung',
      },
    }),
    revision: 2,
    updatedAt: BEFORE,
    syncSource: 'local',
  });
  const nowGuest = makeTie({
    isHome: false,
    homeTeamName: 'Tbd. Osterfeld 2',
    awayTeamName: '1. BV Mülheim 7',
    revision: 2,
    updatedAt: OFFICIAL_TIME,
  });

  it('changes sides when the team is guest now', () => {
    const shown = reconcileTie(nowGuest, entry);
    expect(shown).toMatchObject({
      isHome: false,
      homeTeamName: 'Tbd. Osterfeld 2',
      tieWalkover: 'away_walkover_win',
    });
    expect(discipline(shown, '1HD')).toMatchObject({
      homePlayers: ['Paul Gast', ''],
      awayPlayers: ['Lukas Weber', 'Jonas Alt'],
      sets: sets('15:21', '3:11'),
      outcome: 'home_retired',
      note: 'Aufgabe wegen Verletzung',
    });
    expect(summarizeTie(shown).bvmOutcome).toBe('win');
  });

  it('stays on the new side after the next save', () => {
    const shown = reconcileTie(nowGuest, entry);
    const stored = mergeEdit({
      official: nowGuest,
      stored: entry,
      before: shown,
      after: { ...shown, status: 'completed' },
    });
    expect(stored).toMatchObject({ isHome: false, status: 'completed' });
    expect(discipline(stored, '1HD')?.awayPlayers).toEqual([
      'Lukas Weber',
      'Jonas Alt',
    ]);
  });

  it('is not cancelled any more when the match takes place after all', () => {
    const savedWhileCancelled = makeTie({
      status: 'cancelled',
      disciplines: LINEUP,
      revision: 3,
      updatedAt: AFTER,
    });
    const shown = reconcileTie(makeTie({ revision: 3 }), savedWhileCancelled);
    expect(shown.status).toBe('scheduled');
    expect(shown.disciplines).toEqual(LINEUP);
  });
});

describe('A save writes only what changed', () => {
  const opened = makeTie();
  const RESULT = { sets: sets('21:15', '21:18'), outcome: 'completed' } as const;

  it('keeps the results that another tab stored', () => {
    const merged = mergeEdit({
      official: opened,
      stored: makeTie({
        status: 'live',
        disciplines: disciplinesWith({ '1HD': RESULT }),
        revision: 2,
      }),
      before: opened,
      after: { ...opened, disciplines: disciplinesWith({ DD: RESULT }) },
    });
    expect(merged.status).toBe('live');
    expect(discipline(merged, '1HD')).toMatchObject(RESULT);
    expect(discipline(merged, 'DD')).toMatchObject(RESULT);
  });

  it('keeps both when one enters the names and one the result of a discipline', () => {
    const merged = mergeEdit({
      stored: makeTie({ disciplines: disciplinesWith({ '1HD': RESULT }) }),
      before: opened,
      after: {
        ...opened,
        disciplines: disciplinesWith({
          '1HD': { homePlayers: ['Lukas Weber', 'Jonas Alt'] },
        }),
      },
    });
    expect(discipline(merged, '1HD')).toMatchObject({
      ...RESULT,
      homePlayers: ['Lukas Weber', 'Jonas Alt'],
    });
  });

  it('keeps the own lineup that is hidden behind the official scorecard', () => {
    const official = makeTie({
      status: 'completed',
      disciplines: card(8, 3),
      updatedAt: OFFICIAL_TIME,
    });
    const merged = mergeEdit({
      official,
      stored: makeTie({ disciplines: LINEUP, updatedAt: BEFORE }),
      before: official,
      after: {
        ...official,
        disciplines: withDiscipline(official.disciplines, '1HD', {
          note: 'Protest',
          updatedAt: AFTER,
        }),
      },
    });
    expect(discipline(merged, '1HD')).toMatchObject({
      homePlayers: ['Turnier De', 'Turnier De'],
      note: 'Protest',
    });
    expect(discipline(merged, 'DD')?.homePlayers[0]).toBe('Lukas Weber');
  });

  it('keeps the own lineup when turnier.de cancels the match and has no scorecard', () => {
    const official = makeTie({ status: 'cancelled', disciplines: [] });
    const merged = mergeEdit({
      official,
      stored: makeTie({ disciplines: LINEUP }),
      before: official,
      after: { ...official, guestLineupEnabled: false },
    });
    expect(merged.disciplines).toEqual(LINEUP);
  });

  it('does not make an own entry from the official result', () => {
    const finals = [
      { disciplines: card(8, 3) },
      {
        tieWalkover: 'home_walkover_win' as const,
        officialHeadlineScore: { home: 8, away: 0 },
      },
    ];
    for (const final of finals) {
      const official = makeTie({ ...final, status: 'completed' });
      const stored = mergeEdit({
        official,
        before: official,
        after: {
          ...official,
          disciplines: withDiscipline(official.disciplines, 'DD', {
            note: 'Protest',
            updatedAt: AFTER,
          }),
        },
      });
      // Later turnier.de takes the result back, and the match is played again
      const shown = reconcileTie(makeTie({ revision: 9 }), stored);
      expect(shown.status).toBe('scheduled');
      expect(shown.tieWalkover).toBeNull();
      expect(discipline(shown, '1HD')).toEqual(emptyDisciplines()[0]);
      expect(discipline(shown, 'DD')?.note).toBe('Protest');
    }
  });

  it('keeps a note for a discipline without names and sets', () => {
    const merged = mergeEdit({
      official: makeTie({ disciplines: [] }),
      after: makeTie({ disciplines: disciplinesWith({ GD: { note: 'Feld 3' } }) }),
    });
    expect(merged.disciplines).toHaveLength(8);
    expect(discipline(merged, 'GD')?.note).toBe('Feld 3');
  });

  it('can empty a field again', () => {
    const stored = makeTie({
      disciplines: disciplinesWith({ '1HD': { ...RESULT, note: 'Protest' } }),
    });
    const merged = mergeEdit({
      stored,
      before: stored,
      after: { ...stored, disciplines: disciplinesWith({}) },
    });
    expect(discipline(merged, '1HD')).toMatchObject({
      sets: [],
      outcome: 'pending',
    });
    expect(discipline(merged, '1HD')?.note).toBeUndefined();
  });
});

describe('Sets', () => {
  it('cannot be 30:30', () => {
    const [draw] = sets('30:30');
    expect(validateSetScore(draw!, 'live')).toMatchObject({
      valid: false,
      error: expect.stringContaining('30:28 oder 30:29'),
    });
    expect(validateSetScore(sets('30:29')[0]!, 'live').valid).toBe(true);
    expect(canIncrementScore(sets('29:29')[0]!, 'home')).toBe(true);
  });

  it('of all official disciplines can be stored again', () => {
    for (const season of ['2026-27', '2025-26']) {
      const ties = readPublicData(`${season}/ties.json`) as Tie[];
      for (const { id, disciplines } of ties) {
        for (const d of disciplines) {
          const { errors } = validateDisciplineSets(d.sets, d.outcome);
          expect(errors, `${id} ${d.code}`).toEqual([]);
        }
      }
    }
  });

  it('do not allow that the winner of two sets gives up', () => {
    const won = sets('21:15', '18:21', '21:19');
    expect(validateDisciplineSets(won, 'home_retired').valid).toBe(false);
    expect(validateDisciplineSets(won, 'away_retired').valid).toBe(true);
  });

  it('have the star of a retirement only when they were filled up', () => {
    const starsOf = (...scores: string[]) =>
      evaluateDiscipline({
        code: '1HE',
        homePlayers: ['Lukas Weber'],
        awayPlayers: ['Paul Gast'],
        sets: sets(...scores),
        outcome: 'away_retired',
      }).officialSets.map((s) => `${s.home}:${s.away}${s.credited ? '*' : ''}`);
    // The guest gave up between two sets
    expect(starsOf('21:14')).toEqual(['21:14', '21:0*']);
    expect(starsOf('15:21', '21:3')).toEqual(['15:21', '21:3', '21:0*']);
    // turnier.de fills the last set up
    expect(starsOf('21:14', '21:3')).toEqual(['21:14', '21:3*']);
    expect(starsOf('21:0', '21:0')).toEqual(['21:0*', '21:0*']);
    expect(starsOf('21:14', '11:3')).toEqual(['21:14', '21:3*']);
  });
});

describe('Points in the player statistics', () => {
  const pointsOf = (outcome: DisciplineMatch['outcome'], ...scores: string[]) => {
    const [row] = computePlayerStats([
      makeTie({
        status: 'completed',
        disciplines: disciplinesWith({
          '1HE': {
            homePlayers: ['Lukas Weber'],
            awayPlayers: ['Paul Gast'],
            sets: sets(...scores),
            outcome,
          },
        }),
      }),
    ]);
    return `${row?.wins}:${row?.losses} ${row?.pointsFor}:${row?.pointsAgainst}`;
  };

  it('do not count when the opponent gave up before the first point', () => {
    expect(pointsOf('away_retired', '21:0', '21:0')).toBe('1:0 0:0');
    expect(pointsOf('home_retired')).toBe('0:1 0:0');
  });

  it('count in all matches that were played', () => {
    expect(pointsOf('away_retired', '21:4', '21:0')).toBe('1:0 42:4');
    expect(pointsOf('completed', '21:0', '21:0')).toBe('1:0 42:0');
  });
});

describe('Dates on the live page', () => {
  it('have the red point and the number of the list below them', () => {
    const today = '2027-01-16';
    const ties = [
      makeTie({ id: 'today' }),
      makeTie({
        id: 'moved',
        status: 'live',
        scheduledAt: '2027-01-23T17:00:00+01:00',
      }),
    ];
    for (const entry of buildLiveDateStrip(ties, today)) {
      const list = filterTiesForDate(ties, entry.dateKey, today);
      expect(entry.tieCount).toBe(list.length);
      expect(entry.hasLive).toBe(list.some((t) => t.status === 'live'));
    }
  });
});

const M100 = makeTie();
const M101 = makeTie({ id: '2026-27-bvm-7-m101', matchday: 9 });

/** One browser tab with the app. `seen` has everything that the page got. */
function openTab(official: Tie[] = [M100, M101]) {
  const adapter = new LocalStorageAdapter();
  const seen: { ties: Tie[]; status: SyncStatus }[] = [];
  const close = adapter.subscribeTies(official, (ties, status) => {
    seen.push({ ties, status });
  });
  const shown = (id = M100.id) => seen.at(-1)!.ties.find((t) => t.id === id)!;
  return {
    adapter,
    seen,
    shown,
    close,
    enter: (code: DisciplineCode, changes: Partial<DisciplineMatch>, id = M100.id) =>
      adapter.saveDiscipline(shown(id), code, {
        ...discipline(shown(id), code)!,
        ...changes,
      }),
  };
}

/** The browser tells the other tabs what one tab stored. */
const tellOtherTabs = (key: string | null = TIE_OVERRIDES_STORAGE_KEY) =>
  window.dispatchEvent(new StorageEvent('storage', { key }));

const WIN = { sets: sets('21:15', '21:18'), outcome: 'completed' } as const;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Entries on this device', () => {
  const store = (ties: unknown[]) =>
    localStorage.setItem(
      TIE_OVERRIDES_STORAGE_KEY,
      JSON.stringify(
        Object.fromEntries(ties.map((t) => [(t as Tie).id, t])),
      ),
    );

  it('keeps all matches when a part of one match is not valid', () => {
    const played = disciplinesWith({ '1HD': WIN });
    store([
      { ...M100, disciplines: played },
      {
        ...M101,
        status: 'pausiert',
        disciplines: [
          { ...played[0], note: 'x'.repeat(340) },
          { ...played[1], ...WIN, sets: sets('21:15', '25:20') },
          { ...played[2], code: '9XX' },
        ],
      },
    ]);
    const stored = readLocalOverrides();
    expect(discipline(stored[M100.id], '1HD')).toMatchObject(WIN);
    expect(stored[M101.id]).toMatchObject({ status: 'scheduled' });
    expect(discipline(stored[M101.id], '1HD')).toMatchObject({
      ...WIN,
      note: 'x'.repeat(300),
    });
    expect(discipline(stored[M101.id], played[1]!.code)?.sets).toEqual(
      sets('21:15'),
    );
    expect(localStorage.getItem(TIE_OVERRIDES_STORAGE_KEY)).toContain('9XX');
  });

  it('keeps the entries of two tabs', async () => {
    const first = openTab();
    const second = openTab();
    await first.enter('1HD', WIN);
    await first.enter('2HD', WIN);
    // The second tab did not hear about it yet
    await second.enter('DD', WIN);
    const stored = readLocalOverrides()[M100.id];
    for (const code of ['1HD', '2HD', 'DD'] as const) {
      expect(discipline(stored, code)).toMatchObject(WIN);
    }
  });

  it('shows in the second tab what the first tab stored', async () => {
    const first = openTab();
    const second = openTab();
    await first.enter('1HD', WIN);
    expect(discipline(second.shown(), '1HD')?.sets).toEqual([]);
    tellOtherTabs('another_key');
    expect(second.seen).toHaveLength(1);
    tellOtherTabs();
    expect(discipline(second.shown(), '1HD')).toMatchObject(WIN);

    second.close();
    tellOtherTabs();
    expect(second.seen).toHaveLength(2);
  });

  it('keeps the lineup when turnier.de moves the match, also after the next save', async () => {
    const before = openTab();
    await before.adapter.saveTie({ ...before.shown(), disciplines: LINEUP });
    before.close();

    const moved = makeTie({
      scheduledAt: '2027-01-30T19:00:00+01:00',
      revision: 2,
      updatedAt: '2099-01-01T00:00:00.000Z',
    });
    const after = openTab([moved, M101]);
    expect(after.shown()).toMatchObject({
      scheduledAt: moved.scheduledAt,
      disciplines: LINEUP,
    });
    await after.adapter.saveTie({ ...after.shown(), status: 'live' });
    expect(readLocalOverrides()[M100.id]?.disciplines).toEqual(LINEUP);
  });

  it('gives the official result back on a reset, and keeps the other matches', async () => {
    const official = makeTie({
      status: 'completed',
      disciplines: card(8, 5),
      updatedAt: '2026-10-10T20:00:00.000Z',
    });
    const tab = openTab([official, M101]);
    await tab.enter('1HD', { sets: sets('9:21', '9:21') });
    await tab.enter('DD', WIN, M101.id);
    expect(scoreOf(tab.shown())).toBe('completed 4:4 draw');

    expect(await tab.adapter.resetTie(official.id)).toBe('saved_local');
    expect(tab.shown()).toBe(official);
    expect(discipline(tab.shown(M101.id), 'DD')).toMatchObject(WIN);
    expect(Object.keys(readLocalOverrides())).toEqual([M101.id]);
  });

  it('says when the browser cannot store, and stores all later', async () => {
    const tab = openTab();
    const full = vi.spyOn(Storage.prototype, 'setItem');
    full.mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect((await tab.enter('1HD', WIN)).status).toBe('sync_error');
    expect(tab.seen.at(-1)?.status).toBe('sync_error');
    expect(discipline(tab.shown(), '1HD')).toMatchObject(WIN);
    const backup = tab.adapter.exportTiesJson([M100]);
    const { result } = await tab.adapter.importTiesJson(backup, [M100]);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining('voll oder gesperrt'),
    });

    full.mockRestore();
    await tab.enter('1HD', WIN);
    expect((await tab.enter('DD', WIN)).status).toBe('saved_local');
    const stored = readLocalOverrides()[M100.id];
    expect(discipline(stored, '1HD')).toMatchObject(WIN);
    expect(discipline(stored, 'DD')).toMatchObject(WIN);
  });
});

describe('Data files of the season', () => {
  const load = (seasonId?: string) =>
    new LocalStorageAdapter().loadDataset(seasonId);

  it('asks for all of them at the same time', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (input: string | URL) => {
      asked.push(String(input).split('/').at(-1)!);
      return new Promise(() => {});
    });
    void load();
    await Promise.resolve();
    expect(asked.sort()).toEqual([
      'club-config.json',
      'halls.json',
      'rosters.json',
      'seasons.json',
      'standings.json',
      'teams.json',
      'ties.json',
      'venues.json',
    ]);
  });

  it('shows all matches when one official set or note is not valid', async () => {
    stubLeagueFetch({
      ties: [
        M100,
        {
          ...M101,
          disciplines: disciplinesWith({
            '1HD': { ...WIN, sets: sets('21:15', '25:20') },
            DD: { ...WIN, note: 'x'.repeat(340) },
          }),
        },
      ],
    });
    const { ties } = await load();
    expect(ties.map((t) => t.id)).toEqual([M100.id, M101.id]);
    expect(discipline(ties[1], '1HD')?.sets).toEqual(sets('21:15'));
    expect(discipline(ties[1], 'DD')).toMatchObject({
      ...WIN,
      note: 'x'.repeat(300),
    });
  });

  it('gives an error after 20 seconds without an answer', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      (_: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => {
          signal!.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const failed = expect(load()).rejects.toThrow('der Server antwortet nicht');
    await vi.advanceTimersByTimeAsync(20_000);
    await failed;
  });

  it('does not show the technical text of a damaged file', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubLeagueFetch({ ties: [{ id: 'x' } as Tie] });
    await expect(load()).rejects.toThrow(
      `Konnte data/${DEFAULT_SEASON_ID}/ties.json nicht laden (die Datei ist unvollständig oder fehlerhaft).`,
    );
  });

  it('asks again for the list of seasons after a failed try', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { failing } = stubLeagueFetch();
    const adapter = new LocalStorageAdapter();
    failing.add('seasons.json');
    // The active season is known, an older one is not
    const { seasonId } = await adapter.loadDataset(DEFAULT_SEASON_ID);
    expect(seasonId).toBe(DEFAULT_SEASON_ID);
    await expect(adapter.loadDataset('2025-26')).rejects.toThrow(
      'Konnte data/seasons.json nicht laden.',
    );

    failing.clear();
    const { seasons } = await adapter.loadDataset(DEFAULT_SEASON_ID);
    expect(seasons).toHaveLength(1);
  });
});
