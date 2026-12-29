import {
  DISCIPLINE_META,
  DISCIPLINE_ORDER,
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type RankedRosterEntry,
  type StandardDisciplineCode,
  type Team,
  type TeamRoster,
} from '../types/domain';

export type LineupRuleSeverity = 'error' | 'warning' | 'info';

export type LineupIssueCode =
  | 'hd_order'
  | 'hd_equal_sum'
  | 'he_order'
  | 'empty_game_above'
  | 'too_few_games'
  | 'no_woman'
  | 'gender_mismatch'
  | 'max_matches_exceeded'
  | 'duplicate_in_pair'
  | 'duplicate_discipline_group'
  | 'inactive_player'
  | 'unlisted_player'
  | 'order_not_checked'
  | 'higher_team_player'
  | 'lower_team_substitute';

export interface LineupIssue {
  code: LineupIssueCode;
  severity: LineupRuleSeverity;
  message: string;
  disciplines: DisciplineCode[];
  playerName?: string;
}

export type LineupAssignment = Record<
  StandardDisciplineCode,
  (RankedRosterEntry | null)[]
>;

export interface HdComparison {
  hd1Players: (RankedRosterEntry | null)[];
  hd2Players: (RankedRosterEntry | null)[];
  hd1Sum: number | null;
  hd2Sum: number | null;
  status: 'incomplete' | 'valid' | 'equal' | 'swapped_error';
}

export interface LineupValidationResult {
  isValid: boolean;
  errors: LineupIssue[];
  warnings: LineupIssue[];
  infos: LineupIssue[];
  issues: LineupIssue[];
  hdComparison: HdComparison;
  usageCounts: Map<string, number>;
  filledSlots: number;
  totalSlots: number;
}

const HE_ORDER: readonly StandardDisciplineCode[] = ['1HE', '2HE', '3HE'] as const;

/** Games of which each person may play only one, and the order inside them. */
interface LineupFormat {
  doubles: readonly [DisciplineCode, DisciplineCode];
  singles: readonly DisciplineCode[];
  doublesName: string;
  singlesName: string;
  minGames: number;
}

const FULL_FORMAT: LineupFormat = {
  doubles: ['1HD', '2HD'],
  singles: HE_ORDER,
  doublesName: 'HD',
  singlesName: 'HE',
  minGames: 5,
};

/** Mini teams: 4 singles and 2 doubles, boys and girls in one list (JSpO § 9, § 10). */
const MINI_FORMAT: LineupFormat = {
  doubles: ['1D', '2D'],
  singles: ['1E', '2E', '3E', '4E'],
  doublesName: 'Doppel',
  singlesName: 'Einzel',
  minGames: 4,
};

/** From this league on all 8 games must be played (SpO § 50). */
const ALL_GAMES_LEAGUES = /bundesliga|regionalliga|oberliga|verbandsliga/i;

/** What the rules leave to the captain. The app must say so and not promise more. */
export const UNCHECKED_RULES_NOTE =
  'Die App prüft nicht: Einsätze in anderen Mannschaften und die Spielberechtigung.';

export function createEmptyLineupAssignment(): LineupAssignment {
  return {
    '1HD': [null, null],
    '2HD': [null, null],
    DD: [null, null],
    '1HE': [null],
    '2HE': [null],
    '3HE': [null],
    DE: [null],
    GD: [null, null],
  };
}

function normalizePlayerName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Place of the age group in the youth ranking list (JSpO § 9.2): J teams, mini
 * teams U19 and U17, S teams, mini teams U15 and younger.
 */
function ageGroupLevel(team: Team): number {
  if (team.category !== 'jugend') return 0;
  const age = Number(team.ageGroup?.replace(/\D/g, '')) || 19;
  return (19 - age) * 10 + (team.scoringFormat === 'nrw-6-21' ? 5 : 0);
}

/** Below 0: `a` is the higher team. The team numbers alone are wrong for youth teams. */
function compareTeams(a: Team, b: Team): number {
  return ageGroupLevel(a) - ageGroupLevel(b) || a.number - b.number;
}

/** Teams whose players may help out in `team`, the next team first. */
export function lowerTeamsOf(team: Team, allTeams: Team[]): Team[] {
  return allTeams
    .filter((t) => t.category === team.category && compareTeams(t, team) > 0)
    .sort(compareTeams);
}

/** "6-49" → "6", "J2-12" → "J2" */
export function teamCodeOf(player: RankedRosterEntry): string {
  return player.rangCode.split('-')[0] || String(player.teamNumber);
}

const YOUTH_TEAM_ID = /-[jsm]\d+$/i;

/**
 * Teams in which the name of a player can stand, the best match first: the own
 * team, then the lower teams (their players may help out), then the higher ones.
 * Never the other age group: a rank counts only in the list of its age group.
 */
function rosterOrderFor(
  teamId: string,
  rostersByTeamId: Map<string, TeamRoster>,
  allTeams: Team[],
): string[] {
  const sorted = [...allTeams].sort(compareTeams).map((t) => t.id);
  const placeOf = (id: string) =>
    sorted.includes(id)
      ? sorted.indexOf(id)
      : Number(/\d+$/.exec(id)?.[0] ?? Infinity);
  const ownPlace = placeOf(teamId);
  const others = [...rostersByTeamId.keys()]
    .filter(
      (id) =>
        id !== teamId && YOUTH_TEAM_ID.test(id) === YOUTH_TEAM_ID.test(teamId),
    )
    .sort(
      (a, b) =>
        Number(placeOf(a) < ownPlace) - Number(placeOf(b) < ownPlace) ||
        placeOf(a) - placeOf(b),
    );
  return [teamId, ...others];
}

export function lookupRosterPlayerByName(
  rawName: string,
  currentTeamId: string,
  rostersByTeamId: Map<string, TeamRoster>,
  allTeams: Team[] = [],
): RankedRosterEntry | null {
  const target = normalizePlayerName(rawName);
  if (!target) return null;

  for (const id of rosterOrderFor(currentTeamId, rostersByTeamId, allTeams)) {
    const roster = rostersByTeamId.get(id);
    if (!roster) continue;
    const helpers = id === currentTeamId ? roster.fromOtherTeams : undefined;
    const match = [
      ...roster.men,
      ...roster.women,
      ...(helpers?.men ?? []),
      ...(helpers?.women ?? []),
    ].find(
      (p) =>
        normalizePlayerName(p.name) === target ||
        normalizePlayerName(`${p.firstName} ${p.lastName}`) === target ||
        normalizePlayerName(`${p.lastName}, ${p.firstName}`) === target,
    );
    if (match) return match;
  }
  return null;
}

/** A club can have a separate doubles list. Without one, the singles rank counts. */
const doublesRankOf = (p: RankedRosterEntry): number =>
  p.doublesRank ?? p.vrlRank;

function pairRankSum(
  slots: (RankedRosterEntry | null)[],
): number | null {
  if (slots.length < 2 || !slots[0] || !slots[1]) return null;
  return doublesRankOf(slots[0]) + doublesRankOf(slots[1]);
}

function bestRankedPlayer(
  slots: (RankedRosterEntry | null)[],
): RankedRosterEntry | undefined {
  return slots
    .filter((p): p is RankedRosterEntry => p !== null)
    .sort((a, b) => doublesRankOf(a) - doublesRankOf(b))[0];
}

/**
 * Above 0: the two pairs must change places. The pair with the smaller sum
 * plays the 1. HD. With equal sums, the pair of the best-ranked man does
 * (SpO Anlage 3, Nr. 2.6). `null`: a pair is incomplete.
 */
function compareHdPairs(
  hd1: (RankedRosterEntry | null)[],
  hd2: (RankedRosterEntry | null)[],
): number | null {
  const sum1 = pairRankSum(hd1);
  const sum2 = pairRankSum(hd2);
  if (sum1 === null || sum2 === null) return null;
  return (
    sum1 - sum2 ||
    doublesRankOf(bestRankedPlayer(hd1)!) - doublesRankOf(bestRankedPlayer(hd2)!)
  );
}

function formatPairLabel(slots: (RankedRosterEntry | null)[]): string {
  return slots
    .map((p) => (p ? `${p.name} (${p.rangCode})` : 'offen'))
    .join(' + ');
}

function compareByVrl(a: RankedRosterEntry, b: RankedRosterEntry): number {
  if (a.vrlRank !== b.vrlRank) return a.vrlRank - b.vrlRank;
  if (a.teamNumber !== b.teamNumber) return a.teamNumber - b.teamNumber;
  return a.teamLocalRank - b.teamLocalRank;
}

/** A place in a game: a player of the ranking list, or a name that is not in it. */
interface LineupPlayer {
  /** The same for each entry of one person. */
  key: string;
  name: string;
  entry: RankedRosterEntry | null;
}

type LineupGames = Map<DisciplineCode, (LineupPlayer | null)[]>;

/** The team that plays, and all teams of the club for the order of the teams. */
interface LineupTeamInfo {
  number: number;
  team?: Team;
  allTeams: Team[];
}

const entriesOf = (slots: (LineupPlayer | null)[] | undefined) =>
  (slots ?? []).map((p) => p?.entry ?? null);

const isEmptyGame = (slots: (LineupPlayer | null)[] | undefined) =>
  !slots?.some(Boolean);

const labelsOf = (codes: readonly DisciplineCode[]) =>
  codes.map((c) => DISCIPLINE_META[c].shortLabel).join(', ');

/**
 * A girl of an S team who helps in a mini team gets a new number behind the boys
 * of her team (JSpO § 10.6). The app does not know this number.
 */
function hasNoCommonRank(player: RankedRosterEntry, isMini: boolean): boolean {
  return isMini && player.gender === 'F' && /^[JS]/i.test(player.rangCode);
}

function checkPairsAndGenders(games: LineupGames, isMini: boolean): LineupIssue[] {
  const issues: LineupIssue[] = [];
  for (const [code, slots] of games) {
    const { shortLabel } = DISCIPLINE_META[code];
    const [first, second] = slots;
    if (first && second && first.key === second.key) {
      issues.push({
        code: 'duplicate_in_pair',
        severity: 'error',
        message: `${first.name} darf im ${shortLabel} nicht doppelt aufgestellt werden.`,
        disciplines: [code],
        playerName: first.name,
      });
    }
    if (isMini) continue;

    const known = entriesOf(slots).filter((p) => p !== null);
    if (code === 'GD') {
      if (known.length === 2 && known[0]!.gender === known[1]!.gender) {
        issues.push({
          code: 'gender_mismatch',
          severity: 'error',
          message: `Gemischtes Doppel (GD) benötigt genau 1 Herr und 1 Dame.`,
          disciplines: ['GD'],
        });
      }
      continue;
    }
    const wanted = code === 'DD' || code === 'DE' ? 'F' : 'M';
    for (const player of known.filter((p) => p.gender !== wanted)) {
      issues.push({
        code: 'gender_mismatch',
        severity: 'error',
        message: `Falsches Geschlecht im ${shortLabel}: ${player.name} (${player.rangCode}) ist nicht als ${wanted === 'F' ? 'Dame' : 'Herr'} gemeldet.`,
        disciplines: [code],
        playerName: player.name,
      });
    }
  }
  return issues;
}

/** The two doubles in the order of their rank sums (SpO § 52.1). */
function checkDoublesOrder(
  games: LineupGames,
  format: LineupFormat,
  isMini: boolean,
): { issues: LineupIssue[]; hdComparison: HdComparison } {
  const issues: LineupIssue[] = [];
  const [firstCode, secondCode] = format.doubles;
  const hd1Players = entriesOf(games.get(firstCode));
  const hd2Players = entriesOf(games.get(secondCode));
  const hd1Sum = pairRankSum(hd1Players);
  const hd2Sum = pairRankSum(hd2Players);
  let status: HdComparison['status'] = 'incomplete';

  const isComparable = ![...hd1Players, ...hd2Players].some(
    (p) => p && hasNoCommonRank(p, isMini),
  );
  const order = isComparable ? compareHdPairs(hd1Players, hd2Players) : null;
  if (order !== null) {
    const isEqualSum = hd1Sum === hd2Sum;
    const upper = DISCIPLINE_META[firstCode].shortLabel;
    const lower = DISCIPLINE_META[secondCode].shortLabel;
    if (isEqualSum && isMini) {
      status = 'equal';
      issues.push({
        code: 'hd_equal_sum',
        severity: 'info',
        message: `Gleiche Platzziffernsumme (${hd1Sum}): Bitte die Reihenfolge der beiden Doppel selbst prüfen.`,
        disciplines: [firstCode, secondCode],
      });
    } else if (order > 0) {
      status = 'swapped_error';
      const best = bestRankedPlayer(hd2Players);
      issues.push({
        code: 'hd_order',
        severity: 'error',
        message: isEqualSum
          ? `Aufstellungsfehler HD: Beide Paare haben die Platzziffernsumme ${hd1Sum}. Dann muss der bestplatzierte Herr im 1. HD spielen: ${best?.name} (${best?.rangCode}).`
          : `Aufstellungsfehler ${format.doublesName}: ${lower} (${formatPairLabel(hd2Players)} = Summe ${hd2Sum}) hat eine niedrigere Platzziffernsumme als ${upper} (${formatPairLabel(hd1Players)} = Summe ${hd1Sum}) und muss als ${upper} spielen.`,
        disciplines: [firstCode, secondCode],
      });
    } else if (isEqualSum) {
      status = 'equal';
      issues.push({
        code: 'hd_equal_sum',
        severity: 'info',
        message: `Gleiche Platzziffernsumme (${hd1Sum}): Der bestplatzierte Herr spielt im 1. HD. Die Reihenfolge stimmt.`,
        disciplines: [firstCode, secondCode],
      });
    } else {
      status = 'valid';
    }
  }
  return {
    issues,
    hdComparison: { hd1Players, hd2Players, hd1Sum, hd2Sum, status },
  };
}

/** The singles in the order of the ranking list (SpO § 52.3). */
function checkSinglesOrder(
  games: LineupGames,
  format: LineupFormat,
  isMini: boolean,
): LineupIssue[] {
  const issues: LineupIssue[] = [];
  const ranked = format.singles.flatMap((code) => {
    const player = games.get(code)?.[0]?.entry;
    return player && !hasNoCommonRank(player, isMini) ? [{ code, player }] : [];
  });
  ranked.forEach((upper, i) => {
    for (const lower of ranked.slice(i + 1)) {
      if (upper.player.id === lower.player.id) continue;
      if (upper.player.vrlRank <= lower.player.vrlRank) continue;
      issues.push({
        code: 'he_order',
        severity: 'error',
        message: `Aufstellungsfehler ${format.singlesName}: ${DISCIPLINE_META[lower.code].shortLabel} (${lower.player.name}, ${lower.player.rangCode}) hat eine niedrigere Ranglisten-Platzziffer als ${DISCIPLINE_META[upper.code].shortLabel} (${upper.player.name}, ${upper.player.rangCode}).`,
        disciplines: [upper.code, lower.code],
        playerName: lower.player.name,
      });
    }
  });
  return issues;
}

/** Empty places must be at the end (SpO § 52.2 and § 52.3b). */
function checkEmptyGames(games: LineupGames, format: LineupFormat): LineupIssue[] {
  const issues: LineupIssue[] = [];
  const [firstDoubles, secondDoubles] = format.doubles;
  if (isEmptyGame(games.get(firstDoubles)) && !isEmptyGame(games.get(secondDoubles))) {
    const label = DISCIPLINE_META[firstDoubles].shortLabel;
    issues.push({
      code: 'empty_game_above',
      severity: 'warning',
      message: `${label} ist leer. Wird nur eines der beiden Doppel gespielt, muss es das ${label} sein.`,
      disciplines: [firstDoubles, secondDoubles],
    });
  }
  const lastFilled = format.singles
    .map((c) => !isEmptyGame(games.get(c)))
    .lastIndexOf(true);
  const emptyAbove = format.singles
    .slice(0, Math.max(0, lastFilled))
    .filter((c) => isEmptyGame(games.get(c)));
  if (emptyAbove.length > 0) {
    issues.push({
      code: 'empty_game_above',
      severity: 'warning',
      message: `${labelsOf(emptyAbove)} ${emptyAbove.length > 1 ? 'sind' : 'ist'} leer. Fehlt jemand im Einzel, rücken die Spieler darunter auf.`,
      disciplines: emptyAbove,
    });
  }
  return issues;
}

/** Number of games, same discipline twice, ranking list and team of each person. */
function checkPlayers(
  games: LineupGames,
  format: LineupFormat,
  isMini: boolean,
  own: LineupTeamInfo,
): LineupIssue[] {
  const issues: LineupIssue[] = [];
  const codesByPlayer = new Map<string, { player: LineupPlayer; codes: DisciplineCode[] }>();
  for (const [code, slots] of games) {
    for (const player of slots) {
      if (!player) continue;
      const known = codesByPlayer.get(player.key) ?? { player, codes: [] };
      if (!known.codes.includes(code)) known.codes.push(code);
      codesByPlayer.set(player.key, known);
    }
  }

  const ownCode = own.team?.badgeCode ?? String(own.number);
  for (const { player, codes } of codesByPlayer.values()) {
    const doubles = codes.filter((c) => format.doubles.includes(c));
    if (doubles.length > 1) {
      issues.push({
        code: 'duplicate_discipline_group',
        severity: 'error',
        message: `${player.name} darf nicht gleichzeitig im ${DISCIPLINE_META[doubles[0]!].shortLabel} und ${DISCIPLINE_META[doubles[1]!].shortLabel} aufgestellt werden.`,
        disciplines: doubles,
        playerName: player.name,
      });
    }
    const singles = codes.filter((c) => format.singles.includes(c));
    if (singles.length > 1) {
      issues.push({
        code: 'duplicate_discipline_group',
        severity: 'error',
        message: `${player.name} darf nicht in mehreren ${isMini ? 'Einzeln' : 'Herreneinzeln'} gleichzeitig spielen (${labelsOf(singles)}).`,
        disciplines: singles,
        playerName: player.name,
      });
    }
    if (codes.length > 2) {
      issues.push({
        code: 'max_matches_exceeded',
        severity: 'error',
        message: `${player.name} ist für ${codes.length} Spiele eingetragen — maximal 2 Spiele pro Begegnung erlaubt.`,
        disciplines: codes,
        playerName: player.name,
      });
    }

    const { entry } = player;
    if (!entry) continue;
    if (!entry.aktiv) {
      const noteSuffix = entry.bemerkungen.trim()
        ? ` (${entry.bemerkungen.trim()})`
        : '';
      issues.push({
        code: 'inactive_player',
        severity: 'warning',
        message: `${entry.name} (${entry.rangCode}) ist in der Meldeliste als inaktiv markiert${noteSuffix}.`,
        disciplines: codes,
        playerName: entry.name,
      });
    }
    if (hasNoCommonRank(entry, isMini)) {
      issues.push({
        code: 'order_not_checked',
        severity: 'info',
        message: `${entry.name} (${entry.rangCode}) steht in der Rangliste der Mädchen. Die Reihenfolge mit ihr bitte selbst prüfen.`,
        disciplines: codes,
        playerName: entry.name,
      });
    }

    const code = teamCodeOf(entry);
    const playerTeam = own.allTeams.find(
      (t) => t.category === own.team?.category && t.badgeCode === code,
    );
    const place =
      own.team && playerTeam
        ? compareTeams(playerTeam, own.team)
        : entry.teamNumber - own.number;
    if (place < 0) {
      issues.push({
        code: 'higher_team_player',
        severity: 'error',
        message: `${entry.name} (${entry.rangCode}) ist für Mannschaft ${code} gemeldet und darf nicht in Mannschaft ${ownCode} eingesetzt werden.`,
        disciplines: codes,
        playerName: entry.name,
      });
    } else if (place > 0) {
      issues.push({
        code: 'lower_team_substitute',
        severity: 'info',
        message: `Ersatzspieler: ${entry.name} (${entry.rangCode}) aus Mannschaft ${code}.`,
        disciplines: codes,
        playerName: entry.name,
      });
    }
  }

  const unlisted = [...codesByPlayer.values()].filter(({ player }) => !player.entry);
  if (unlisted.length > 0) {
    issues.push({
      code: 'unlisted_player',
      severity: 'warning',
      message: `Nicht in der Meldeliste der App: ${unlisted.map(({ player }) => player.name).join(', ')}. Schreibweise, Rang und Spielberechtigung bitte selbst prüfen.`,
      disciplines: [...new Set(unlisted.flatMap(({ codes }) => codes))],
    });
  }
  return issues;
}

/** What is still missing for a lineup that may start (SpO § 49.4, § 49.5, § 50.1, JSpO § 10.4). */
function checkMissingGames(
  games: LineupGames,
  format: LineupFormat,
  isMini: boolean,
  own: LineupTeamInfo,
): LineupIssue[] {
  const issues: LineupIssue[] = [];
  const open = [...games].filter(([, slots]) => !slots.every(Boolean)).map(([code]) => code);
  const played = games.size - open.length;
  const mustPlayAll =
    own.team?.category === 'senioren' && ALL_GAMES_LEAGUES.test(own.team.division);
  if (mustPlayAll && open.length > 0) {
    issues.push({
      code: 'too_few_games',
      severity: 'info',
      message: `Ab der Verbandsliga müssen alle ${games.size} Spiele besetzt sein. Offen: ${labelsOf(open)}.`,
      disciplines: open,
    });
  } else if (played < format.minGames) {
    issues.push({
      code: 'too_few_games',
      severity: 'info',
      message: `Mindestens ${format.minGames} Spiele müssen besetzt sein. Bisher: ${played}.`,
      disciplines: open,
    });
  }

  const hasWoman = [...games.values()].flat().some((p) => p?.entry?.gender === 'F');
  // A name that the app does not know can be a woman
  const hasUnknownWoman = (['DD', 'DE', 'GD'] as const).some((code) =>
    games.get(code)?.some((p) => p && !p.entry),
  );
  if (!isMini && !hasWoman && !hasUnknownWoman) {
    issues.push({
      code: 'no_woman',
      severity: 'info',
      message: 'Mindestens eine Dame muss mitspielen.',
      disciplines: ['DD', 'DE', 'GD'],
    });
  }
  return issues;
}

function checkGames(games: LineupGames, own: LineupTeamInfo): LineupValidationResult {
  const isMini = games.has('1D');
  const format = isMini ? MINI_FORMAT : FULL_FORMAT;
  const places = [...games.values()].flat();
  const players = places.filter((p) => p !== null);

  const usageCounts = new Map<string, number>();
  for (const { key } of players) {
    usageCounts.set(key, (usageCounts.get(key) ?? 0) + 1);
  }

  const doubles = checkDoublesOrder(games, format, isMini);
  const issues =
    players.length === 0
      ? []
      : [
          ...checkPairsAndGenders(games, isMini),
          ...doubles.issues,
          ...checkSinglesOrder(games, format, isMini),
          ...checkEmptyGames(games, format),
          ...checkPlayers(games, format, isMini, own),
          ...checkMissingGames(games, format, isMini, own),
        ];
  const errors = issues.filter((i) => i.severity === 'error');

  return {
    isValid: errors.length === 0,
    errors,
    warnings: issues.filter((i) => i.severity === 'warning'),
    infos: issues.filter((i) => i.severity === 'info'),
    issues,
    hdComparison: doubles.hdComparison,
    usageCounts,
    filledSlots: players.length,
    totalSlots: places.length,
  };
}

/** Checks a planned lineup. The team is needed for the order of the youth teams and for the league. */
export function validateLineup(
  assignment: LineupAssignment,
  currentTeamNumber: number,
  team?: Team,
  allTeams: Team[] = [],
): LineupValidationResult {
  const games: LineupGames = new Map(
    DISCIPLINE_ORDER.map((code) => [
      code,
      Array.from({ length: DISCIPLINE_META[code].playerSlots }, (_, i) => {
        const entry = assignment[code]?.[i] ?? null;
        return entry && { key: entry.id, name: entry.name, entry };
      }),
    ]),
  );
  return checkGames(games, { number: currentTeamNumber, team, allTeams });
}

/** One title for the state of the check, the same in each place of the app. */
export function describeLineupCheck(validation: LineupValidationResult): {
  tone: 'empty' | 'error' | 'warning' | 'ok';
  title: string;
} {
  const { errors, warnings, filledSlots, totalSlots } = validation;
  if (filledSlots === 0) {
    return { tone: 'empty', title: 'Noch keine Spieler eingetragen' };
  }
  if (errors.length > 0) {
    return { tone: 'error', title: `${errors.length} Aufstellungsfehler` };
  }
  if (warnings.length > 0) {
    return {
      tone: 'warning',
      title: warnings.length === 1 ? '1 Hinweis' : `${warnings.length} Hinweise`,
    };
  }
  return {
    tone: 'ok',
    title:
      filledSlots < totalSlots
        ? 'Bisher keine Regelfehler gefunden'
        : 'Keine Regelfehler gefunden',
  };
}

export function swapHerrendoppel(
  assignment: LineupAssignment,
): LineupAssignment {
  return {
    ...assignment,
    '1HD': [...assignment['2HD']],
    '2HD': [...assignment['1HD']],
  };
}

export function autoOrderHerrendoppel(
  assignment: LineupAssignment,
): LineupAssignment {
  const order = compareHdPairs(assignment['1HD'], assignment['2HD']);
  return order !== null && order > 0 ? swapHerrendoppel(assignment) : assignment;
}

export function autoSortHerreneinzel(
  assignment: LineupAssignment,
): LineupAssignment {
  const occupiedIndices: number[] = [];
  const players: RankedRosterEntry[] = [];

  HE_ORDER.forEach((code, idx) => {
    const p = assignment[code]?.[0] ?? null;
    if (p) {
      occupiedIndices.push(idx);
      players.push(p);
    }
  });

  if (players.length < 2) return assignment;

  const sorted = [...players].sort(compareByVrl);
  const next: LineupAssignment = { ...assignment };
  occupiedIndices.forEach((slotIdx, i) => {
    const code = HE_ORDER[slotIdx]!;
    next[code] = [sorted[i]!];
  });
  return next;
}

export function autoSortLineup(assignment: LineupAssignment): LineupAssignment {
  return autoSortHerreneinzel(autoOrderHerrendoppel(assignment));
}

/**
 * Writes the planned players into the match. A slot that is still empty in the
 * plan keeps the name that is already in the match, so a partial plan never
 * deletes a lineup.
 */
export function applyAssignmentToDisciplines(
  disciplines: DisciplineMatch[],
  assignment: LineupAssignment,
  isHomeBvm: boolean,
): DisciplineMatch[] {
  const key = isHomeBvm ? 'homePlayers' : 'awayPlayers';
  const nowIso = new Date().toISOString();

  return DISCIPLINE_ORDER.map((code) => {
    const meta = DISCIPLINE_META[code];
    const existing = disciplines.find((d) => d.code === code);
    const base: DisciplineMatch = existing ?? {
      code,
      homePlayers: Array.from({ length: meta.playerSlots }, () => ''),
      awayPlayers: Array.from({ length: meta.playerSlots }, () => ''),
      sets: [],
      outcome: 'pending',
    };
    const prev = base[key];
    const planned = new Set(assignment[code]?.map((p) => p?.name).filter(Boolean));
    const assignedNames = Array.from({ length: meta.playerSlots }, (_, i) => {
      const name = assignment[code]?.[i]?.name;
      if (name) return name;
      const kept = prev[i] ?? '';
      // The plan moved this player to the other place, so the partner moves here
      return planned.has(kept)
        ? (prev.find((p) => p && !planned.has(p)) ?? '')
        : kept;
    });
    const changed = JSON.stringify(prev) !== JSON.stringify(assignedNames);
    return {
      ...base,
      [key]: assignedNames,
      ...(changed ? { updatedAt: nowIso } : {}),
    };
  });
}

/** Checks the names in a match. Names that are not in the ranking list count, too. */
export function validateDisciplineLineupFromNames(
  disciplines: DisciplineMatch[],
  isHomeBvm: boolean,
  currentTeamNumber: number,
  currentTeamId: string,
  rostersByTeamId: Map<string, TeamRoster>,
  allTeams: Team[] = [],
): LineupValidationResult {
  const team = allTeams.find((t) => t.id === currentTeamId);
  const key = isHomeBvm ? 'homePlayers' : 'awayPlayers';
  const games: LineupGames = new Map(
    getDisciplineOrderForTie(disciplines, team?.scoringFormat).map((code) => {
      const names = disciplines.find((d) => d.code === code)?.[key] ?? [];
      return [
        code,
        Array.from({ length: DISCIPLINE_META[code].playerSlots }, (_, i) => {
          const name = names[i]?.trim();
          if (!name) return null;
          const entry = lookupRosterPlayerByName(
            name,
            currentTeamId,
            rostersByTeamId,
            allTeams,
          );
          return {
            key: entry?.id ?? normalizePlayerName(name),
            name: entry?.name ?? name,
            entry,
          };
        }),
      ];
    }),
  );
  return checkGames(games, { number: currentTeamNumber, team, allTeams });
}

/**
 * Puts the two doubles and the singles of a match into the right order. Names of
 * the opponent, results and unknown names stay where they are. Nothing moves in a
 * group with a game that has started: its points belong to the players who are
 * there. Gives back the same list when nothing must move.
 */
export function applyAutoSortToDisciplines(
  disciplines: DisciplineMatch[],
  isHomeBvm: boolean,
  currentTeamId: string,
  rostersByTeamId: Map<string, TeamRoster>,
  allTeams: Team[] = [],
): DisciplineMatch[] {
  const bvmKey = isHomeBvm ? 'homePlayers' : 'awayPlayers';
  const isMini = disciplines.some((d) => d.code === '1D');
  const format = isMini ? MINI_FORMAT : FULL_FORMAT;
  const gamesOf = (codes: readonly DisciplineCode[]) => {
    const games = codes.flatMap((c) => disciplines.find((d) => d.code === c) ?? []);
    const hasStarted = games.some((d) => d.sets.length > 0 || d.outcome !== 'pending');
    return hasStarted ? [] : games;
  };
  const rankedPlayer = (name: string | undefined) => {
    const player = lookupRosterPlayerByName(
      name ?? '',
      currentTeamId,
      rostersByTeamId,
      allTeams,
    );
    return player && !hasNoCommonRank(player, isMini) ? player : null;
  };
  const newNames = new Map<DisciplineCode, string[]>();

  const [hd1, hd2] = gamesOf(format.doubles);
  if (hd1 && hd2) {
    const pair1 = hd1[bvmKey].map(rankedPlayer);
    const pair2 = hd2[bvmKey].map(rankedPlayer);
    const order = compareHdPairs(pair1, pair2);
    const isLeftToCaptain = isMini && pairRankSum(pair1) === pairRankSum(pair2);
    if (order !== null && order > 0 && !isLeftToCaptain) {
      newNames.set(hd1.code, hd2[bvmKey]);
      newNames.set(hd2.code, hd1[bvmKey]);
    }
  }

  const singles = gamesOf(format.singles).flatMap((game) => {
    const player = rankedPlayer(game[bvmKey][0]);
    return player ? [{ game, name: game[bvmKey][0]!, player }] : [];
  });
  const sorted = [...singles].sort((a, b) => compareByVrl(a.player, b.player));
  singles.forEach(({ game, name }, i) => {
    if (sorted[i]!.name !== name) newNames.set(game.code, [sorted[i]!.name]);
  });

  if (newNames.size === 0) return disciplines;
  const nowIso = new Date().toISOString();
  return disciplines.map((d) => {
    const names = newNames.get(d.code);
    return names ? { ...d, [bvmKey]: [...names], updatedAt: nowIso } : d;
  });
}

export function formatLineupForWhatsApp(params: {
  teamName: string;
  opponentName?: string;
  matchDateLabel?: string;
  assignment: LineupAssignment;
  validation: LineupValidationResult;
}): string {
  const { teamName, opponentName, matchDateLabel, assignment, validation } =
    params;

  const lines: string[] = [];
  lines.push(`*Aufstellung ${teamName}*`);
  if (opponentName || matchDateLabel) {
    lines.push(
      [opponentName ? `vs. ${opponentName}` : '', matchDateLabel ?? '']
        .filter(Boolean)
        .join(' · '),
    );
  }
  lines.push('');

  for (const code of DISCIPLINE_ORDER) {
    const meta = DISCIPLINE_META[code];
    const slots = assignment[code] ?? [];
    const filled = slots.map((p) => (p ? `${p.name} (${p.rangCode})` : '—'));
    let line = `${meta.shortLabel}: ${filled.join(' / ')}`;
    if (code === '1HD' && validation.hdComparison.hd1Sum !== null) {
      line += ` [Summe ${validation.hdComparison.hd1Sum}]`;
    }
    if (code === '2HD' && validation.hdComparison.hd2Sum !== null) {
      line += ` [Summe ${validation.hdComparison.hd2Sum}]`;
    }
    lines.push(line);
  }

  lines.push('');
  const { tone, title } = describeLineupCheck(validation);
  if (tone === 'error' || tone === 'warning') {
    lines.push(`⚠ ${title}, bitte prüfen`);
  } else if (tone === 'ok' && validation.filledSlots < validation.totalSlots) {
    lines.push(
      `✓ ${title} · ${validation.filledSlots}/${validation.totalSlots} Plätze besetzt`,
    );
  } else {
    lines.push(tone === 'ok' ? `✓ ${title}` : title);
  }

  return lines.join('\n');
}
