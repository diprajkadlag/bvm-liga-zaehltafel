import { describe, expect, it } from 'vitest';
import {
  getSeasonStorageKey,
  readLocalOverrides,
} from '../services/data/localAdapter';
import type { Tie } from '../types/domain';
import { disciplinesWith, makeTie, sets } from './helpers/leagueFixtures';

const KEY = getSeasonStorageKey();

const storeRaw = (ties: Record<string, unknown>) =>
  localStorage.setItem(KEY, JSON.stringify(ties));

const FIRST: Tie = makeTie({
  id: 'first',
  revision: 3,
  disciplines: disciplinesWith({
    '1HD': { sets: sets('21:15', '21:18'), outcome: 'completed' },
  }),
});
const SECOND: Tie = makeTie({
  id: 'second',
  revision: 5,
  disciplines: disciplinesWith({
    '1HD': {
      homePlayers: ['Lukas Weber', 'Ralf H.'],
      sets: sets('21:12', '19:21', '21:17'),
      outcome: 'completed',
    },
    DD: { sets: sets('21:9', '21:7'), outcome: 'completed' },
  }),
});

describe('Stored entries: only the invalid part is left out', () => {
  it('keeps all matches when one note is too long', () => {
    const long = structuredClone(SECOND);
    long.disciplines[0]!.note = 'x'.repeat(340);
    storeRaw({ first: FIRST, second: long });

    const stored = readLocalOverrides();
    expect(stored['first']).toEqual(FIRST);
    expect(stored['second']?.disciplines[0]).toMatchObject({
      homePlayers: ['Lukas Weber', 'Ralf H.'],
      sets: sets('21:12', '19:21', '21:17'),
      outcome: 'completed',
      note: 'x'.repeat(300),
    });
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });
});
