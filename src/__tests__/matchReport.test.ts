import { describe, expect, it } from 'vitest';
import { summarizeTie } from '../domain/aggregation';
import {
  EMPTY_REPORT_DETAILS,
  buildIncidentText,
  buildReportContent,
  buildReportFilename,
  fingerprintReport,
  toReportName,
} from '../domain/matchReport';
import type { Hall, Team, TeamRoster, Tie } from '../types/domain';
import {
  HOME_HALL,
  disciplinesWith,
  makeTeam,
  makeTie,
  readPublicData,
  sets,
} from './helpers/leagueFixtures';

const PLAYED = makeTie({
  status: 'completed',
  scheduledAt: '2026-12-19T18:00:00+01:00',
  disciplines: disciplinesWith({
    '1HD': {
      homePlayers: ['Max Muster', 'Jan van den Berg'],
      awayPlayers: ['Ole Test', 'Tim Probe'],
      sets: sets('21:8', '21:19'),
      outcome: 'completed',
    },
    '1HE': {
      homePlayers: ['Max Muster'],
      awayPlayers: ['Ole Test'],
      sets: sets('21:18', '15:21', '19:21'),
      outcome: 'completed',
    },
    DE: {
      homePlayers: ['Eva Beispiel'],
      awayPlayers: ['Lena Muster'],
      sets: sets('21:11', '9:4'),
      outcome: 'away_retired',
    },
  }),
});

describe('Content of the match report', () => {
  const content = buildReportContent({
    tie: PLAYED,
    team: makeTeam({ groupCode: 'O19-N1-KL', groupNumber: '065' }),
    venue: HOME_HALL,
  });
  const row = (code: string) => content.rows.find((r) => r.code === code)!;

  it('has the head of the official form', () => {
    expect(content).toMatchObject({
      mini: false,
      groupCode: 'O19-N1-KL',
      groupNumber: '065',
      division: 'Kreisliga Nord 1',
      homeTeam: '1. BV Mülheim 7',
      awayTeam: 'Tbd. Osterfeld 2',
      venue: '45468 Mülheim an der Ruhr, Sporthalle, Ludwig-Wolker-Str. 35',
    });
    expect(content.date).toBe('Sa 19.12.2026 18:00');
  });

  it('lists all eight matches in the order of the form', () => {
    expect(content.rows.map((r) => r.label)).toEqual([
      'HD1', 'HD2', 'DD', 'HE1', 'HE2', 'HE3', 'DE', 'GD',
    ]);
  });

  it('writes "Name, Vorname" and knows particles of a last name', () => {
    expect(row('1HD').home).toEqual(['Muster, Max', 'van den Berg, Jan']);
  });

  it('counts points, sets and matches of each row', () => {
    expect(row('1HD')).toMatchObject({
      points: [42, 27], setsWon: [2, 0], matches: [1, 0], winner: 'home',
    });
    expect(row('1HE')).toMatchObject({
      points: [55, 60], setsWon: [1, 2], matches: [0, 1], winner: 'away',
    });
  });

  it('fills up a retirement and marks the added points with a star', () => {
    expect(row('DE').sets).toEqual([
      expect.objectContaining({ home: 21, away: 11, credited: false }),
      expect.objectContaining({ home: 21, away: 4, credited: true }),
    ]);
    expect(row('DE').winner).toBe('home');
    expect(content.incidents).toBe(
      '* DE: Aufgabe durch Lena Muster (Gast) beim Stand von 9:4 im 2. Satz',
    );
  });

  it('leaves the cells of an open match empty', () => {
    expect(row('GD')).toMatchObject({
      home: ['', ''], sets: [], points: null, setsWon: null, matches: null,
    });
  });

  it('gives the totals of the decided matches and the winner', () => {
    expect(content.totals).toEqual({
      points: [139, 102], sets: [5, 2], matches: [2, 1],
    });
    expect(content.winner).toBe('home');
  });

  it('names no winner while the match is still running', () => {
    const running = buildReportContent({ tie: { ...PLAYED, status: 'live' } });
    expect(running.totals.matches).toEqual([2, 1]);
    expect(running.winner).toBeNull();
  });

  it('takes the text of the captain instead of its own text', () => {
    const own = buildReportContent({
      tie: PLAYED,
      details: {
        ...EMPTY_REPORT_DETAILS,
        incidents: ' Licht defekt ',
        knownIncidents: content.incidents,
        substitutes: 'Mia Ersatz',
        playOrder: { '1HD': '3' },
      },
    });
    expect(own.incidents).toBe('Licht defekt');
    expect(own.substitutes).toBe('Mia Ersatz');
    expect(own.rows[0]!.playOrder).toBe('3');
  });
});

describe('Special results', () => {
  it('a walkover has a team result but no single results', () => {
    const content = buildReportContent({
      tie: makeTie({ status: 'completed', tieWalkover: 'away_walkover_win' }),
    });
    expect(content.rows.every((r) => r.matches === null)).toBe(true);
    expect(content.totals).toEqual({
      points: [0, 336], sets: [0, 16], matches: [0, 8],
    });
    expect(content.winner).toBe('away');
    expect(content.incidents).toBe(
      'Mannschaftsspiel ohne Kampf (o.K.): 1. BV Mülheim 7 ist nicht angetreten.',
    );
  });

  it('a cancelled match has no result', () => {
    const content = buildReportContent({ tie: makeTie({ status: 'cancelled' }) });
    expect(content.totals.matches).toBeNull();
    expect(content.winner).toBeNull();
    expect(content.incidents).toBe('Die Begegnung ist abgesagt.');
  });

  it('a Mini team has six matches', () => {
    const content = buildReportContent({
      tie: makeTie({ disciplines: disciplinesWith({}, 'nrw-6-21') }),
      team: makeTeam({ scoringFormat: 'nrw-6-21' }),
    });
    expect(content.mini).toBe(true);
    expect(content.rows.map((r) => r.label)).toEqual([
      'D1', 'D2', 'E1', 'E2', 'E3', 'E4',
    ]);
  });

  it('an official total without single results stays visible', () => {
    const content = buildReportContent({
      tie: makeTie({
        status: 'completed',
        officialHeadlineScore: { home: 4, away: 4 },
      }),
    });
    expect(content.totals).toEqual({ points: null, sets: null, matches: [4, 4] });
    expect(content.winner).toBe('draw');
  });

  it('names one remark for several matches only once', () => {
    const note = 'Aufgabe von Paul Muster vor dem 2. HE und dem GD';
    const tie = makeTie({
      disciplines: disciplinesWith({
        '2HE': { outcome: 'home_retired', note },
        GD: { outcome: 'home_retired', note },
      }),
    });
    expect(buildIncidentText(tie)).toBe(`* HE2, * GD: ${note}`);
  });
});

describe('Names on the form', () => {
  it.each([
    ['Anna Muster-Beispiel', 'Muster-Beispiel, Anna'],
    ['Jan van den Muster', 'van den Muster, Jan'],
    ['  Eva   Lena  Muster ', 'Muster, Eva Lena'],
    ['Muster, Eva', 'Muster, Eva'],
    ['Pelé', 'Pelé'],
    ['', ''],
  ])('%j becomes %j', (name, expected) => {
    expect(toReportName(name)).toBe(expected);
  });

  it('uses the roster when the last name has two words', () => {
    const known = new Map([
      ['anna garcia lopez', { firstName: 'Anna', lastName: 'Garcia Lopez' }],
    ]);
    expect(toReportName('Anna Garcia Lopez', known)).toBe('Garcia Lopez, Anna');
    expect(toReportName('Anna Garcia Lopez', known, 'firstNameInitial')).toBe(
      'Garcia Lopez, A.',
    );
  });
});

describe('Fingerprint and file name', () => {
  it('the fingerprint changes with each number', async () => {
    const before = buildReportContent({ tie: PLAYED });
    const after = structuredClone(before);
    after.rows[0]!.sets[0]!.away = 9;
    expect(await fingerprintReport(before)).toMatch(/^[0-9a-f]{12}$/);
    expect(await fingerprintReport(before)).toBe(
      await fingerprintReport(structuredClone(before)),
    );
    expect(await fingerprintReport(after)).not.toBe(
      await fingerprintReport(before),
    );
  });

  it('the file name has the German date and both teams', () => {
    expect(buildReportFilename(PLAYED)).toBe(
      'Spielbericht_2026-12-19_1-BV-Mülheim-7_Tbd-Osterfeld-2.pdf',
    );
  });
});

describe.each(['2026-27', '2025-26'])('Every match of season %s', (season) => {
  const ties = readPublicData(`${season}/ties.json`) as Tie[];
  const teams = new Map(
    (readPublicData(`${season}/teams.json`) as Team[]).map((t) => [t.id, t]),
  );
  const halls = new Map(
    (readPublicData(`${season}/halls.json`) as Hall[]).map((h) => [h.id, h]),
  );
  const rosters = readPublicData(`${season}/rosters.json`) as TeamRoster[];
  const reports = ties.map((tie) => ({
    tie,
    summary: summarizeTie(tie),
    content: buildReportContent({
      tie,
      team: teams.get(tie.teamId),
      venue: halls.get(tie.venueId),
      rosters,
    }),
  }));

  it('has the same totals as the app', () => {
    for (const { tie, summary, content } of reports) {
      const { points, sets: setTotals, matches } = content.totals;
      if (matches) {
        expect(matches, tie.id).toEqual([
          summary.homeMatches,
          summary.awayMatches,
        ]);
      }
      if (setTotals) {
        expect(setTotals, tie.id).toEqual([summary.homeSets, summary.awaySets]);
        expect(points, tie.id).toEqual([summary.homePoints, summary.awayPoints]);
      }
    }
  });

  it('shows a result, both teams, a hall and a date for each finished match', () => {
    const finished = reports.filter(({ tie }) => tie.status === 'completed');
    expect(finished.length).toBeGreaterThan(0);
    for (const { tie, content } of finished) {
      expect(content.totals.matches, tie.id).not.toBeNull();
      expect(content.winner, tie.id).not.toBeNull();
      expect(content.homeTeam && content.awayTeam, tie.id).toBeTruthy();
      expect(content.venue, tie.id).not.toBe('');
      expect(content.date, tie.id).toMatch(/^\w{2} \d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/);
      expect(content.rows, tie.id).toHaveLength(content.mini ? 6 : 8);
    }
  });

  it('has an own file name for each match', () => {
    expect(new Set(ties.map(buildReportFilename)).size).toBe(ties.length);
  });
});
