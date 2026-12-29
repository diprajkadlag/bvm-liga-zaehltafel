import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RankedRosterEntrySchema,
  RosterPlayerSchema,
  SeasonManifestArraySchema,
} from '../domain/schemas';
import { PUBLIC_DATA_DIR, readPublicData } from './helpers/leagueFixtures';

/**
 * Everything in `public/data` is readable by everyone. A person may have only the
 * fields below. Add a new field here only when the whole world may read it.
 */
const PUBLIC_PERSON_FIELDS = new Set([
  'id',
  'teamNumber',
  'vrlRank',
  'doublesRank',
  'rangCode',
  'teamLocalRank',
  'rank',
  'gender',
  'name',
  'firstName',
  'lastName',
  'aktiv',
  'bemerkungen',
]);

const FORBIDDEN_FIELD_NAMES = [
  /(spieler|player|mitglied|member|pass|lizenz|licen[cs]e).*(ids?|nr|no|nummern?|numbers?)$/i,
  /geburt|birth|jahrgang|dob$/i,
];

// Player IDs of the association look like "07-012345". Four digits after the dash
// are no ID: a comment can have a date such as "19-12-2026".
const PLAYER_ID = /(?<!\d)\d{2}-\d{5,}(?!\d)/;

function stripUrlsAndGuids(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}/gi, ' ');
}

/** Lists each place of a data file that holds a birth year, a player ID or an unknown person field. */
function findPersonalData(
  fileName: string,
  content: unknown,
  seasonStartYear: number,
): string[] {
  const found: string[] = [];
  // These files hold persons and small ranks only, so a year in them is a birth year
  const holdsPersons = /^(rosters|teams)\.json$/.test(fileName);
  const isBirthYear = (year: number) =>
    year >= 1920 && year <= seasonStartYear - 4;

  const visit = (value: unknown, where: string): void => {
    if (typeof value === 'number') {
      if (holdsPersons && isBirthYear(value)) {
        found.push(`${where}: Jahr ${value}`);
      }
      return;
    }
    if (typeof value === 'string') {
      const text = stripUrlsAndGuids(value);
      if (PLAYER_ID.test(text)) found.push(`${where}: Spieler-ID "${value}"`);
      const years = text.match(/(?<!\d)\d{4}(?!\d)/g) ?? [];
      if (holdsPersons && years.some((y) => isBirthYear(Number(y)))) {
        found.push(`${where}: Jahr in "${value}"`);
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((entry, i) => visit(entry, `${where}[${i}]`));
      return;
    }
    if (typeof value !== 'object' || value === null) return;

    const isPerson = 'firstName' in value || 'lastName' in value;
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_FIELD_NAMES.some((re) => re.test(key))) {
        found.push(`${where}.${key}: verbotenes Feld`);
      } else if (isPerson && !PUBLIC_PERSON_FIELDS.has(key)) {
        found.push(`${where}.${key}: unbekanntes Personenfeld`);
      }
      visit(child, `${where}.${key}`);
    }
  };

  visit(content, fileName);
  return found;
}

const seasons = SeasonManifestArraySchema.parse(readPublicData('seasons.json'));
const dataFiles = fs
  .readdirSync(PUBLIC_DATA_DIR, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) =>
    path
      .relative(PUBLIC_DATA_DIR, path.join(entry.parentPath, entry.name))
      .replaceAll('\\', '/'),
  );

function seasonStartOf(relPath: string): number {
  const folder = relPath.includes('/') ? relPath.split('/')[0] : undefined;
  const year = Number((folder ?? seasons[0]?.id ?? '').slice(0, 4));
  if (!(year > 2000)) throw new Error(`Kein Saisonordner: ${relPath}`);
  return year;
}

const publicPerson = {
  id: 'bvm-7-m-60-1',
  teamNumber: 7,
  vrlRank: 60,
  rangCode: '7-60',
  teamLocalRank: 1,
  rank: 1,
  gender: 'M',
  name: 'Lukas Weber',
  firstName: 'Lukas',
  lastName: 'Weber',
  aktiv: true,
  bemerkungen: 'nachgemeldet',
};

const inRosterFile = (person: Record<string, unknown>) => [
  { teamId: 'bvm-7', season: '2026/27', men: [person], women: [] },
];

describe('Public data has no birth year and no player ID', () => {
  it('sees the roster and team files of each season', () => {
    for (const season of seasons) {
      expect(dataFiles).toContain(`${season.id}/rosters.json`);
      expect(dataFiles).toContain(`${season.id}/teams.json`);
    }
    // Another file type would not be checked below
    expect(dataFiles.filter((f) => !f.endsWith('.json'))).toEqual([]);
  });

  it.each(dataFiles)('%s', (relPath) => {
    expect(
      findPersonalData(
        path.basename(relPath),
        readPublicData(relPath),
        seasonStartOf(relPath),
      ).slice(0, 10),
    ).toEqual([]);
  });
});

describe('The check above finds personal data under any field name', () => {
  it('accepts a person with public fields only', () => {
    expect(
      findPersonalData('rosters.json', inRosterFile(publicPerson), 2026),
    ).toEqual([]);
  });

  it.each([
    ['the old field names', { spielerId: '07-012345', geburtsjahr: 1988 }],
    ['a player ID in an unknown field', { x: '07-012345' }],
    ['a player ID inside the remark', { bemerkungen: 'ID 07-012345' }],
    ['a birth year as a number in an unknown field', { jg: 1988 }],
    ['a birth year in a known field', { teamLocalRank: 1988 }],
    ['a birth year as text in the remark', { bemerkungen: 'Jg. 1988' }],
    ['a birth date', { bemerkungen: '03.05.2014' }],
    ['a new field without any suspicious value', { extra: true }],
  ])('%s', (_label, extra) => {
    expect(
      findPersonalData(
        'rosters.json',
        inRosterFile({ ...publicPerson, ...extra }),
        2026,
      ),
    ).not.toEqual([]);
  });

  it('a separate list of birth years, and IDs in the match file', () => {
    expect(
      findPersonalData('teams.json', { years: { 'Lukas Weber': 1988 } }, 2026),
    ).toHaveLength(1);
    expect(
      findPersonalData('ties.json', [{ homePlayers: ['07-012345'] }], 2026),
    ).toHaveLength(1);
    expect(
      findPersonalData('ties.json', [{ playerIds: [], passNr: '' }], 2026),
    ).toHaveLength(2);
    expect(
      findPersonalData('comments.json', [{ text: 'Weber (07-012345) fehlt' }], 2026),
    ).toHaveLength(1);
  });

  it('does not mistake dates and scores in a comment for personal data', () => {
    const text = 'Neuer Termin 19-12-2026, nicht 2026-12-20. Satz 1: 21-15, seit 2019';
    expect(findPersonalData('comments.json', [{ text }], 2026)).toEqual([]);
  });

  it('does not mistake table points, seasons or link numbers for personal data', () => {
    expect(
      findPersonalData(
        'standings.json',
        [
          {
            season: '2026/27',
            sourceUrl:
              'https://dbv.turnier.de/sport/draw.aspx?id=925D6245-1FA1-4988-9810-1439487E5801&draw=1988',
            rows: [{ rank: 1, pointsFor: 1988 }],
          },
        ],
        2026,
      ),
    ).toEqual([]);
    expect(
      findPersonalData(
        'teams.json',
        [
          {
            season: '2026/27',
            staffelCode: 'O19-N1-KL (065)',
            externalUrl: 'https://dbv.turnier.de/sport/team.aspx?team=1988',
          },
        ],
        2026,
      ),
    ).toEqual([]);
  });
});

describe('An old cached data file', () => {
  it('loses player ID and birth year when the app reads it', () => {
    const old = { ...publicPerson, spielerId: '07-012345', geburtsjahr: 1988 };
    expect(RankedRosterEntrySchema.parse(old)).toEqual(publicPerson);
    expect(
      Object.keys(RosterPlayerSchema.parse({ ...old, gender: 'm' })).sort(),
    ).toEqual(['firstName', 'gender', 'id', 'lastName', 'rank']);
  });
});
