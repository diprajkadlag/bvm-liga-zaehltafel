export type TeamCategory = 'senioren' | 'jugend';

export type CategoryFilter = 'all' | 'senioren' | 'jugend';

export type ScoringFormat = 'nrw-8-21' | 'nrw-6-21';

export type StandardDisciplineCode =
  | '1HD'
  | '2HD'
  | 'DD'
  | '1HE'
  | '2HE'
  | '3HE'
  | 'DE'
  | 'GD';

export type MiniDisciplineCode = '1D' | '2D' | '1E' | '2E' | '3E' | '4E';

export type DisciplineCode = StandardDisciplineCode | MiniDisciplineCode;

export const DISCIPLINE_ORDER: readonly StandardDisciplineCode[] = [
  '1HD',
  '2HD',
  'DD',
  '1HE',
  '2HE',
  '3HE',
  'DE',
  'GD',
] as const;

export const MINI_DISCIPLINE_ORDER: readonly MiniDisciplineCode[] = [
  '1D',
  '2D',
  '1E',
  '2E',
  '3E',
  '4E',
] as const;

const MINI_CODE_SET: ReadonlySet<DisciplineCode> = new Set(MINI_DISCIPLINE_ORDER);

export interface DisciplineMeta {
  code: DisciplineCode;
  shortLabel: string;
  fullLabel: string;
  type: 'doubles' | 'singles';
  playerSlots: 1 | 2;
  allowedGenders: ('m' | 'w')[];
}

export const DISCIPLINE_META: Record<DisciplineCode, DisciplineMeta> = {
  '1HD': {
    code: '1HD',
    shortLabel: '1. HD',
    fullLabel: '1. Herrendoppel',
    type: 'doubles',
    playerSlots: 2,
    allowedGenders: ['m'],
  },
  '2HD': {
    code: '2HD',
    shortLabel: '2. HD',
    fullLabel: '2. Herrendoppel',
    type: 'doubles',
    playerSlots: 2,
    allowedGenders: ['m'],
  },
  DD: {
    code: 'DD',
    shortLabel: 'DD',
    fullLabel: 'Damendoppel',
    type: 'doubles',
    playerSlots: 2,
    allowedGenders: ['w'],
  },
  '1HE': {
    code: '1HE',
    shortLabel: '1. HE',
    fullLabel: '1. Herreneinzel',
    type: 'singles',
    playerSlots: 1,
    allowedGenders: ['m'],
  },
  '2HE': {
    code: '2HE',
    shortLabel: '2. HE',
    fullLabel: '2. Herreneinzel',
    type: 'singles',
    playerSlots: 1,
    allowedGenders: ['m'],
  },
  '3HE': {
    code: '3HE',
    shortLabel: '3. HE',
    fullLabel: '3. Herreneinzel',
    type: 'singles',
    playerSlots: 1,
    allowedGenders: ['m'],
  },
  DE: {
    code: 'DE',
    shortLabel: 'DE',
    fullLabel: 'Dameneinzel',
    type: 'singles',
    playerSlots: 1,
    allowedGenders: ['w'],
  },
  GD: {
    code: 'GD',
    shortLabel: 'GD',
    fullLabel: 'Gemischtes Doppel',
    type: 'doubles',
    playerSlots: 2,
    allowedGenders: ['m', 'w'],
  },
  '1D': {
    code: '1D',
    shortLabel: '1. D',
    fullLabel: '1. Doppel',
    type: 'doubles',
    playerSlots: 2,
    allowedGenders: ['m', 'w'],
  },
  '2D': {
    code: '2D',
    shortLabel: '2. D',
    fullLabel: '2. Doppel',
    type: 'doubles',
    playerSlots: 2,
    allowedGenders: ['m', 'w'],
  },
  '1E': {
    code: '1E',
    shortLabel: '1. E',
    fullLabel: '1. Einzel',
    type: 'singles',
    playerSlots: 1,
    allowedGenders: ['m', 'w'],
  },
  '2E': {
    code: '2E',
    shortLabel: '2. E',
    fullLabel: '2. Einzel',
    type: 'singles',
    playerSlots: 1,
    allowedGenders: ['m', 'w'],
  },
  '3E': {
    code: '3E',
    shortLabel: '3. E',
    fullLabel: '3. Einzel',
    type: 'singles',
    playerSlots: 1,
    allowedGenders: ['m', 'w'],
  },
  '4E': {
    code: '4E',
    shortLabel: '4. E',
    fullLabel: '4. Einzel',
    type: 'singles',
    playerSlots: 1,
    allowedGenders: ['m', 'w'],
  },
};

export function getDisciplineOrderForTie(
  tieOrDisciplines: Pick<Tie, 'disciplines'> | DisciplineMatch[],
  format?: ScoringFormat,
): readonly DisciplineCode[] {
  if (format === 'nrw-6-21') return MINI_DISCIPLINE_ORDER;
  const list = Array.isArray(tieOrDisciplines)
    ? tieOrDisciplines
    : tieOrDisciplines.disciplines;
  if (list.some((d) => MINI_CODE_SET.has(d.code))) {
    return MINI_DISCIPLINE_ORDER;
  }
  return DISCIPLINE_ORDER;
}

export function sortTeamsCanonical(teams: Team[]): Team[] {
  return [...teams].sort((a, b) => {
    if (a.category !== b.category) {
      return a.category === 'senioren' ? -1 : 1;
    }
    return a.number - b.number;
  });
}

export function getTeamChipLabel(
  team: Pick<Team, 'category' | 'number' | 'badgeCode' | 'shortName'>,
): string {
  if (team.category === 'jugend') {
    return (
      team.badgeCode ||
      team.shortName.replace(/^BVM\s+/i, '').trim() ||
      `J${team.number}`
    );
  }
  return `BVM ${team.number}`;
}

export interface Venue {
  id: string;
  name: string;
  street: string;
  postalCode: string;
  city: string;
  courtCount?: number;
  notes?: string;
}

export interface Hall extends Venue {
  clubAffiliation?: string;
  isHomeHall?: boolean;
}

export type StandingsZone = 'promotion' | 'relegation' | 'none';

export interface StandingsRow {
  rank: number;
  teamName: string;
  isBvm: boolean;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  leaguePointsFor: number;
  leaguePointsAgainst: number;
  matchesFor: number;
  matchesAgainst: number;
  setsFor: number;
  setsAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
  zone: StandingsZone;
}

export interface TeamStandings {
  teamId: string;
  season: string;
  division: string;
  staffelCode?: string;
  sourceUrl?: string;
  updatedAt: string;
  rows: StandingsRow[];
}

export interface RankedRosterEntry {
  id: string;
  teamNumber: number;
  vrlRank: number;
  /** Rank in the separate doubles list of the club ("3-13-D14" → 14). */
  doublesRank?: number;
  rangCode: string;
  teamLocalRank: number;
  /** Backward-compatible alias for `teamLocalRank`. */
  rank: number;
  gender: 'M' | 'F';
  name: string;
  firstName: string;
  lastName: string;
  aktiv: boolean;
  bemerkungen: string;
}

export interface TeamRoster {
  teamId: string;
  season: string;
  men: RankedRosterEntry[];
  women: RankedRosterEntry[];
  /** Registered for another team, but played for this one. */
  fromOtherTeams?: { men: RankedRosterEntry[]; women: RankedRosterEntry[] };
}

export interface RosterPlayer {
  id: string;
  firstName: string;
  lastName: string;
  gender: 'm' | 'w';
  rank?: number;
}

export interface Team {
  id: string;
  number: number;
  name: string;
  shortName: string;
  badgeCode?: string;
  ageGroup?: string;
  category: TeamCategory;
  isFeatured?: boolean;
  season: string;
  division: string;
  staffelCode?: string;
  /** Group code and number for the header of the match report, e.g. "O19-N1-KL" and "065". */
  groupCode?: string;
  groupNumber?: string;
  scoringFormat: ScoringFormat;
  defaultVenueId: string;
  roster: RosterPlayer[];
  externalUrl?: string;
}

export interface SetScore {
  home: number;
  away: number;
}

/**
 * Unambiguous outcome labels prevent Home/Away sign-inversion bugs:
 * - 'home_walkover_win': Away failed to field -> Home awarded 1:0, 2:0 sets, 42:0 pts
 * - 'away_walkover_win': Home failed to field -> Away awarded 0:1, 0:2 sets, 0:42 pts
 * - 'double_walkover':   Neither side fielded -> 0:0 match, 0:0 sets, 0:0 pts
 * - 'home_retired':      Home retired mid-match -> Away wins match (partial sets preserved + official credit)
 * - 'away_retired':      Away retired mid-match -> Home wins match (partial sets preserved + official credit)
 */
export type DisciplineOutcome =
  | 'pending'
  | 'live'
  | 'completed'
  | 'home_walkover_win'
  | 'away_walkover_win'
  | 'double_walkover'
  | 'home_retired'
  | 'away_retired';

export interface DisciplineMatch {
  code: DisciplineCode;
  court?: number;
  homePlayers: string[];
  awayPlayers: string[];
  sets: SetScore[];
  outcome: DisciplineOutcome;
  note?: string;
  updatedAt?: string;
}

export type TieStatus =
  | 'scheduled'
  | 'live'
  | 'completed'
  | 'postponed'
  | 'cancelled';

export interface Tie {
  id: string;
  season: string;
  teamId: string;
  category: TeamCategory;
  matchday: number;
  scheduledAt: string;
  isHome: boolean;
  homeTeamName: string;
  awayTeamName: string;
  opponentName: string;
  venueId: string;
  venueOverride?: Venue;
  status: TieStatus;
  tieWalkover?: 'home_walkover_win' | 'away_walkover_win' | null;
  disciplines: DisciplineMatch[];
  officialHeadlineScore?: { home: number; away: number };
  revision: number;
  updatedAt: string;
  lockedByCaptain?: boolean;
  guestLineupToken?: string | null;
  guestLineupEnabled?: boolean;
  syncSource?: 'seed' | 'local' | 'firebase' | 'github-sync';
}

/** Comment of a club or an official below a match on turnier.de */
export interface OfficialComment {
  text: string;
  author: string;
  postedAt: string;
}

export interface SeasonComments {
  /** Address of the official match page without the match number at its end */
  matchUrl: string;
  /** By match id, the newest comment first */
  comments: Record<string, OfficialComment[]>;
}

export interface GuestLineup {
  tieId: string;
  season: string;
  guestToken?: string;
  lineup: Partial<Record<DisciplineCode, string[]>>;
  submittedBy?: string;
  updatedAt: string;
}

export interface TieSummary {
  homeMatches: number;
  awayMatches: number;
  homeSets: number;
  awaySets: number;
  homePoints: number;
  awayPoints: number;
  decidedDisciplines: number;
  liveDisciplines: number;
  winner: 'home' | 'away' | 'draw' | 'pending';
  bvmOutcome: 'win' | 'draw' | 'loss' | 'pending';
  leaguePoints: { home: number; away: number };
  usesHeadlineFallback: boolean;
}

export interface TeamRecord {
  teamId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  leaguePointsFor: number;
  leaguePointsAgainst: number;
  matchesFor: number;
  matchesAgainst: number;
  setsFor: number;
  setsAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
}

export type PlayerNameMode = 'full' | 'firstNameInitial';

export type SeasonStatus = 'active' | 'archived';

export interface TurnierDeConfig {
  sourceType: 'dbv-turnier' | 'json' | 'csv' | 'turnier';
  tournamentId?: string;
  clubId?: string;
  sourceUrl?: string;
}

export interface SeasonManifestEntry {
  id: string;
  label: string;
  shortLabel: string;
  status: SeasonStatus;
  turnierDeConfig?: TurnierDeConfig;
}

export interface ClubConfig {
  clubName: string;
  clubFullName: string;
  season: string;
  featuredTeamId?: string | null;
  enableYouthCategory: boolean;
  privacy: {
    playerNameMode: PlayerNameMode;
  };
  /** `npm run hash-pin` writes these values. See `captainCode.ts`. */
  pinAuth: {
    /** Fixed: versions before 2026-12-28 refuse every other value. */
    algorithm: 'sha256';
    salt: string;
    /** Rounds of PBKDF2. Without a number no PIN opens the captain mode. */
    iterations?: number;
    /** SHA-256 of the captain token, not of the PIN. */
    defaultPinHash: string;
    teamPinHashes?: Record<string, string>;
    /** The PIN has digits only, so the phone shows the number keys. */
    digitsOnly?: boolean;
  };
}
