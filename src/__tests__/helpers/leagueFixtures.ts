import fs from 'node:fs';
import path from 'node:path';
import { vi } from 'vitest';
import { DEFAULT_SEASON_ID } from '../../services/data/localAdapter';
import {
  DISCIPLINE_META,
  DISCIPLINE_ORDER,
  MINI_DISCIPLINE_ORDER,
  type ClubConfig,
  type DisciplineCode,
  type DisciplineMatch,
  type ScoringFormat,
  type SeasonManifestEntry,
  type SetScore,
  type Team,
  type Tie,
  type Venue,
} from '../../types/domain';

export const PUBLIC_DATA_DIR = path.resolve(process.cwd(), 'public/data');

export function readPublicData(relPath: string): unknown {
  return JSON.parse(
    fs.readFileSync(path.join(PUBLIC_DATA_DIR, relPath), 'utf8'),
  );
}

/** sets('21:15', '18:21') gives [{ home: 21, away: 15 }, { home: 18, away: 21 }] */
export function sets(...scores: string[]): SetScore[] {
  return scores.map((score) => {
    const [home = 0, away = 0] = score.split(':').map(Number);
    return { home, away };
  });
}

export function emptyDisciplines(
  format: ScoringFormat = 'nrw-8-21',
): DisciplineMatch[] {
  const order: readonly DisciplineCode[] =
    format === 'nrw-6-21' ? MINI_DISCIPLINE_ORDER : DISCIPLINE_ORDER;
  return order.map((code) => {
    const slots = DISCIPLINE_META[code].playerSlots;
    return {
      code,
      homePlayers: Array<string>(slots).fill(''),
      awayPlayers: Array<string>(slots).fill(''),
      sets: [],
      outcome: 'pending' as const,
    };
  });
}

/** Empty scorecard in which only the given disciplines have content. */
export function disciplinesWith(
  changes: Partial<Record<DisciplineCode, Partial<DisciplineMatch>>>,
  format: ScoringFormat = 'nrw-8-21',
): DisciplineMatch[] {
  return emptyDisciplines(format).map((d) => ({ ...d, ...changes[d.code] }));
}

export function makeTie(overrides: Partial<Tie> = {}): Tie {
  return {
    id: '2026-27-bvm-7-m100',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 8,
    scheduledAt: '2027-01-16T17:00:00+01:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Tbd. Osterfeld 2',
    opponentName: 'Tbd. Osterfeld 2',
    venueId: 'ludwig-wolker',
    status: 'scheduled',
    tieWalkover: null,
    disciplines: emptyDisciplines(),
    revision: 1,
    updatedAt: '2026-12-20T12:00:00.000Z',
    ...overrides,
  };
}

export function makeTeam(overrides: Partial<Team> = {}): Team {
  return {
    id: 'bvm-7',
    number: 7,
    name: '1. BV Mülheim 7',
    shortName: 'BVM 7',
    category: 'senioren',
    season: '2026/27',
    division: 'Kreisliga Nord 1',
    scoringFormat: 'nrw-8-21',
    defaultVenueId: 'ludwig-wolker',
    roster: [],
    ...overrides,
  };
}

export const HOME_HALL: Venue = {
  id: 'ludwig-wolker',
  name: 'Sporthalle',
  street: 'Ludwig-Wolker-Str. 35',
  postalCode: '45468',
  city: 'Mülheim an der Ruhr',
};

/** Demo config: its PIN is 2026. Few rounds instead of 600,000 keep the tests fast. */
export const DEMO_CLUB_CONFIG: ClubConfig = {
  clubName: '1. BV Mülheim',
  clubFullName: '1. Badminton-Verein Mülheim an der Ruhr e. V.',
  season: '2026/27',
  enableYouthCategory: true,
  privacy: { playerNameMode: 'full' },
  pinAuth: {
    algorithm: 'sha256',
    salt: 'bvm-liga-2026-27',
    iterations: 10,
    defaultPinHash:
      '96a9ef1b1a6e6664503e08535aabbdd041afbceeb2ecbec3c731485827513d38',
    digitsOnly: true,
  },
};

export const DEMO_SEASONS: SeasonManifestEntry[] = [
  {
    // Not "2026-27", so that the tests also pass after a season change
    id: DEFAULT_SEASON_ID,
    label: 'Saison 2026/27',
    shortLabel: '2026/27',
    status: 'active',
  },
];

/**
 * Serves the data files of the app from memory. A name in `failing` answers with
 * HTTP 500 until the test removes it again.
 */
export function stubLeagueFetch({
  ties = [],
  teams = [makeTeam()],
  venues = [HOME_HALL],
}: { ties?: Tie[]; teams?: Team[]; venues?: Venue[] } = {}) {
  const files = new Map<string, unknown>([
    ['seasons.json', DEMO_SEASONS],
    ['club-config.json', DEMO_CLUB_CONFIG],
    ['venues.json', venues],
    ['teams.json', teams],
    ['ties.json', ties],
  ]);
  const failing = new Set<string>();
  const fetchMock = vi.fn(async (input: string | URL) => {
    const name = String(input).split('?')[0]?.split('/').at(-1) ?? '';
    if (failing.has(name)) return { ok: false, status: 500 };
    if (!files.has(name)) return { ok: false, status: 404 };
    return { ok: true, status: 200, json: async () => files.get(name) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, failing };
}
