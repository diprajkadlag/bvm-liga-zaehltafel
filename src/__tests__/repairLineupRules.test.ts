import { describe, expect, it } from 'vitest';
import { createEmptyDisciplines } from '../domain/scoring';
import type {
  DisciplineCode,
  DisciplineMatch,
  RankedRosterEntry,
  Team,
  TeamRoster,
} from '../types/domain';
import {
  applyAssignmentToDisciplines,
  applyAutoSortToDisciplines,
  createEmptyLineupAssignment,
  describeLineupCheck,
  formatLineupForWhatsApp,
  lookupRosterPlayerByName,
  lowerTeamsOf,
  validateDisciplineLineupFromNames,
  validateLineup,
} from '../utils/lineupRules';
import { disciplinesWith, makeTeam, sets } from './helpers/leagueFixtures';

/** "6-49 Tim Kurz" → a man of team 6 with rank 49. "w" at the end makes a woman. */
function player(text: string): RankedRosterEntry {
  const [rangCode = '', firstName = '', lastName = '', woman] = text.split(' ');
  const [team = '', rank = ''] = rangCode.split('-');
  return {
    id: rangCode + (woman ?? ''),
    teamNumber: Number(team.replace(/\D/g, '')),
    vrlRank: Number(rank),
    rangCode,
    teamLocalRank: 1,
    rank: 1,
    gender: woman ? 'F' : 'M',
    name: `${firstName} ${lastName}`,
    firstName,
    lastName,
    aktiv: true,
    bemerkungen: '',
  };
}

const senior = (number: number, division = 'Bezirksliga Nord 1'): Team =>
  makeTeam({
    id: `bvm-${number}`,
    number,
    badgeCode: String(number),
    category: 'senioren',
    division,
  });
const youth = (
  badgeCode: string,
  number: number,
  ageGroup: string,
  scoringFormat: Team['scoringFormat'] = 'nrw-6-21',
): Team =>
  makeTeam({
    id: `bvm-${badgeCode.toLowerCase()}`,
    number,
    badgeCode,
    ageGroup,
    category: 'jugend',
    scoringFormat,
  });

// The numbers of the youth teams are the ones from the data of the season 2026/27
const TEAMS = [
  senior(3, 'NRW-Oberliga Nord'),
  senior(5),
  senior(6),
  youth('J1', 1, 'U19', 'nrw-8-21'),
  youth('J2', 2, 'U19', 'nrw-8-21'),
  youth('S1', 3, 'U15', 'nrw-8-21'),
  youth('M1', 4, 'U19'),
  youth('M2', 5, 'U17'),
  youth('M3', 6, 'U15'),
];

const ROSTERS = new Map<string, TeamRoster>(
  Object.entries({
    // The youth teams stand first: the order of the map must not decide
    'bvm-j2': ['J2-12 Tim Kurz', 'J2-3 Lea Lang w'],
    'bvm-m1': ['M1-13 Ole Mai', 'M1-14 Ina Mai w'],
    'bvm-m2': ['M2-15 Ben Rau', 'M2-20 Pia Rau w'],
    'bvm-s1': ['S1-32 Max Alt', 'S1-33 Jan Alt', 'S1-8 Eva Alt w'],
    'bvm-m3': ['M3-38 Leo Neu', 'M3-39 Nils Neu'],
    'bvm-5': ['5-31 Ute1 Eins', '5-32 Udo Zwei', '5-33 Uwe Drei', '5-9 Ida Vier w', '5-10 Ada Acht w'],
    'bvm-6': ['6-49 Tim Kurz', '6-50 Kai Sechs'],
  }).map(([teamId, list]) => {
    const players = list.map(player);
    return [
      teamId,
      {
        teamId,
        season: '2026/27',
        men: players.filter((p) => p.gender === 'M'),
        women: players.filter((p) => p.gender === 'F'),
      },
    ];
  }),
);

type Names = Partial<Record<DisciplineCode, string[]>>;

function match(names: Names, changes: Partial<DisciplineMatch> = {}): DisciplineMatch[] {
  const isMini = Object.keys(names).some((code) => /^\d[DE]$/.test(code));
  return createEmptyDisciplines(isMini ? 'nrw-6-21' : 'nrw-8-21').map((d) => ({
    ...d,
    ...(names[d.code] ? { homePlayers: names[d.code]!, ...changes } : {}),
  }));
}

function check(teamId: string, names: Names) {
  const team = TEAMS.find((t) => t.id === teamId)!;
  return validateDisciplineLineupFromNames(match(names), true, team.number, team.id, ROSTERS, TEAMS);
}
const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe('A person who is in a senior team and in a youth team', () => {
  const LEGAL: Names = {
    '1HD': ['Ute1 Eins', 'Udo Zwei'], // 31 + 32
    '2HD': ['Uwe Drei', 'Tim Kurz'], // 33 + 49
    DD: ['Ida Vier', 'Ada Acht'],
    '1HE': ['Ute1 Eins'],
    '2HE': ['Udo Zwei'],
    '3HE': ['Tim Kurz'],
    DE: ['Ida Vier'],
    GD: ['Uwe Drei', 'Ada Acht'],
  };

  it('counts with the rank of the seniors in a senior team', () => {
    const result = check('bvm-5', LEGAL);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.hdComparison).toMatchObject({ hd1Sum: 63, hd2Sum: 82, status: 'valid' });
    expect(codes(result.infos)).toEqual(['lower_team_substitute']);
  });

  it('does not make a legal lineup illegal with "Auto-Sortieren"', () => {
    const before = match(LEGAL);
    expect(applyAutoSortToDisciplines(before, true, 'bvm-5', ROSTERS, TEAMS)).toBe(before);
  });

  it('is not taken from the other age group', () => {
    expect(lookupRosterPlayerByName('Lea Lang', 'bvm-5', ROSTERS, TEAMS)).toBeNull();
    expect(lookupRosterPlayerByName('Tim Kurz', 'bvm-j1', ROSTERS, TEAMS)?.rangCode).toBe('J2-12');
  });
});

describe('Order of the youth teams', () => {
  const codesBelow = (id: string) =>
    lowerTeamsOf(TEAMS.find((t) => t.id === id)!, TEAMS).map((t) => t.badgeCode);

  it('puts the U15 team S1 below the mini teams U19 and U17', () => {
    expect(codesBelow('bvm-j1')).toEqual(['J2', 'M1', 'M2', 'S1', 'M3']);
    expect(codesBelow('bvm-m1')).toEqual(['M2', 'S1', 'M3']);
    expect(codesBelow('bvm-s1')).toEqual(['M3']);
    expect(codesBelow('bvm-5')).toEqual(['6']);
  });

  it('refuses a player of M1 in S1 and names both teams', () => {
    const { errors } = check('bvm-s1', { '1HE': ['Ole Mai'], '2HE': ['Max Alt'] });
    expect(codes(errors)).toEqual(['higher_team_player']);
    expect(errors[0]!.message).toContain('Mannschaft M1');
    expect(errors[0]!.message).toContain('Mannschaft S1');
  });

  it('allows a player of S1 in M2', () => {
    const result = check('bvm-m2', { '1E': ['Ben Rau'], '2E': ['Max Alt'] });
    expect(result.errors).toEqual([]);
    expect(codes(result.infos)).toContain('lower_team_substitute');
  });
});

describe('Mini teams (4 singles, 2 doubles)', () => {
  it('finds a wrong order and one child in too many games', () => {
    const { errors } = check('bvm-m1', {
      '1D': ['Ole Mai', 'Leo Neu'], // 13 + 38
      '2D': ['Ina Mai', 'Ben Rau'], // 14 + 15
      '1E': ['Ben Rau'],
      '2E': ['Ole Mai'],
      '3E': ['Leo Neu'],
      '4E': ['Leo Neu'],
    });
    expect(codes(errors).sort()).toEqual([
      'duplicate_discipline_group',
      'hd_order',
      'he_order',
      'max_matches_exceeded',
    ]);
    expect(errors.find((e) => e.code === 'hd_order')!.message).toContain('2. D (Ina Mai');
  });

  it('does not judge the order of a girl whose number it does not know', () => {
    // Eva Alt has rank 8 in the list of the girls. Here she plays behind the boys of S1.
    const result = check('bvm-m1', {
      '1E': ['Ole Mai'],
      '2E': ['Max Alt'],
      '3E': ['Eva Alt'],
      '4E': ['Leo Neu'],
    });
    expect(result.errors).toEqual([]);
    expect(codes(result.infos)).toContain('order_not_checked');
  });

  it('sorts the singles', () => {
    const sorted = applyAutoSortToDisciplines(
      match({ '1E': ['Leo Neu'], '2E': ['Ole Mai'] }),
      true,
      'bvm-m1',
      ROSTERS,
      TEAMS,
    );
    expect(sorted.flatMap((d) => d.homePlayers).filter(Boolean)).toEqual(['Ole Mai', 'Leo Neu']);
  });
});

describe('Hints for a lineup that is not complete', () => {
  it('says when an upper game is empty', () => {
    const { errors, warnings } = check('bvm-5', {
      '2HD': ['Ute1 Eins', 'Udo Zwei'],
      '2HE': ['Uwe Drei'],
    });
    expect(errors).toEqual([]);
    expect(warnings.map((w) => w.message)).toEqual([
      '1. HD ist leer. Wird nur eines der beiden Doppel gespielt, muss es das 1. HD sein.',
      '1. HE ist leer. Fehlt jemand im Einzel, rücken die Spieler darunter auf.',
    ]);
  });

  it('gives no hint about an empty game at the end', () => {
    const { warnings } = check('bvm-5', { '1HD': ['Ute1 Eins', 'Udo Zwei'], '1HE': ['Uwe Drei'] });
    expect(warnings).toEqual([]);
  });

  it('names the missing games and the missing woman', () => {
    const { infos } = check('bvm-5', { '1HE': ['Uwe Drei'] });
    expect(infos.map((i) => i.message)).toEqual([
      'Mindestens 5 Spiele müssen besetzt sein. Bisher: 1.',
      'Mindestens eine Dame muss mitspielen.',
    ]);
  });

  it('asks for all 8 games from the Verbandsliga on', () => {
    const lineup = createEmptyLineupAssignment();
    lineup['1HE'] = [player('3-20 Jan Neun')];
    const { infos } = validateLineup(lineup, 3, TEAMS[0], TEAMS);
    expect(infos.map((i) => i.message)).toContain(
      'Ab der Verbandsliga müssen alle 8 Spiele besetzt sein. Offen: 1. HD, 2. HD, DD, 2. HE, 3. HE, DE, GD.',
    );
  });

  it('says nothing about an empty lineup', () => {
    expect(check('bvm-5', {}).issues).toEqual([]);
  });
});

describe('Names that are not in the ranking list', () => {
  const result = check('bvm-5', {
    '1HE': ['Gast Spieler'],
    '2HE': ['Udo Zwei'],
    DD: ['Gast Spieler', 'Ida Vier'],
    GD: ['gast  spieler', 'Ada Acht'],
  });

  it('are named in one hint and count as filled places', () => {
    expect(result.warnings.map((w) => w.message)).toEqual([
      'Nicht in der Meldeliste der App: Gast Spieler. Schreibweise, Rang und Spielberechtigung bitte selbst prüfen.',
    ]);
    expect(result.filledSlots).toBe(6);
  });

  it('may play only two games, too', () => {
    expect(codes(result.errors)).toEqual(['max_matches_exceeded']);
  });
});

describe('"Auto-Sortieren" in a match that has started', () => {
  const WRONG: Names = {
    '1HD': ['Uwe Drei', 'Tim Kurz'],
    '2HD': ['Ute1 Eins', 'Udo Zwei'],
    '1HE': ['Udo Zwei'],
    '2HE': ['Ute1 Eins'],
  };
  const sort = (list: DisciplineMatch[]) =>
    applyAutoSortToDisciplines(list, true, 'bvm-5', ROSTERS, TEAMS);

  it('moves no player away from the points of a game', () => {
    const finished = match(WRONG, { sets: sets('21:9', '21:14'), outcome: 'completed' });
    expect(sort(finished)).toBe(finished);
    const walkover = match(WRONG, { outcome: 'home_walkover_win' });
    expect(sort(walkover)).toBe(walkover);
  });

  it('still sorts the singles while only the doubles have started', () => {
    const doublesRunning = match(WRONG).map((d) =>
      d.code === '1HD' ? { ...d, sets: sets('5:3'), outcome: 'live' as const } : d,
    );
    const sorted = sort(doublesRunning);
    expect(sorted.map((d) => d.homePlayers).slice(0, 5)).toEqual([
      WRONG['1HD'],
      WRONG['2HD'],
      ['', ''],
      ['Ute1 Eins'],
      ['Udo Zwei'],
    ]);
  });
});

describe('A half-made plan on top of the lineup of a match', () => {
  it('never puts one player on both places of a double', () => {
    const next = applyAssignmentToDisciplines(
      disciplinesWith({ '1HD': { homePlayers: ['Anton Alt', 'Ben Beck'] } }),
      { ...createEmptyLineupAssignment(), '1HD': [player('7-60 Ben Beck'), null] },
      true,
    );
    expect(next[0]!.homePlayers).toEqual(['Ben Beck', 'Anton Alt']);
  });
});

describe('Text about the result of the check', () => {
  it('never says that a lineup follows all rules', () => {
    const team = TEAMS.find((t) => t.id === 'bvm-5')!;
    const lineup = createEmptyLineupAssignment();
    const textFor = () => {
      const validation = validateLineup(lineup, 5, team, TEAMS);
      const whatsApp = formatLineupForWhatsApp({
        teamName: 'BVM 5',
        assignment: lineup,
        validation,
      });
      return [describeLineupCheck(validation).title, whatsApp.split('\n').at(-1)];
    };
    expect(textFor()[1]).toBe('Noch keine Spieler eingetragen');
    lineup['1HE'] = [player('5-31 Ute1 Eins')];
    expect(textFor()).toEqual([
      'Bisher keine Regelfehler gefunden',
      '✓ Bisher keine Regelfehler gefunden · 1/12 Plätze besetzt',
    ]);
    lineup['3HE'] = [player('5-32 Udo Zwei')];
    expect(textFor()).toEqual(['1 Hinweis', '⚠ 1 Hinweis, bitte prüfen']);
  });
});
