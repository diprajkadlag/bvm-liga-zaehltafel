import { beforeAll, describe, expect, it } from 'vitest';
import { computeTeamRecord, summarizeTie } from '../domain/aggregation';
import {
  ClubConfigSchema,
  HallArraySchema,
  SeasonManifestArraySchema,
  TeamArraySchema,
  TeamRosterArraySchema,
  TeamStandingsArraySchema,
  TieArraySchema,
  VenueArraySchema,
} from '../domain/schemas';
import { DEFAULT_SEASON_ID } from '../services/data/localAdapter';
import {
  DISCIPLINE_META,
  DISCIPLINE_ORDER,
  MINI_DISCIPLINE_ORDER,
  type SetScore,
  type StandingsRow,
  type Tie,
} from '../types/domain';
import { readPublicData, sets } from './helpers/leagueFixtures';

function loadSeason(id: string) {
  const read = (name: string) => readPublicData(`${id}/${name}.json`);
  return {
    venues: VenueArraySchema.parse(read('venues')),
    halls: HallArraySchema.parse(read('halls')),
    teams: TeamArraySchema.parse(read('teams')),
    ties: TieArraySchema.parse(read('ties')) as Tie[],
    standings: TeamStandingsArraySchema.parse(read('standings')),
    rosters: TeamRosterArraySchema.parse(read('rosters')),
  };
}

function duplicates(values: string[]): string[] {
  return values.filter((value, i) => values.indexOf(value) !== i);
}

function idsWhere(ties: Tie[], isWrong: (tie: Tie) => boolean): string[] {
  return ties.filter(isWrong).map((tie) => tie.id);
}

/** Winner of a finished set by the rules of the game: 21 points, two ahead after 20:20, end at 30. */
function setWinner({ home, away }: SetScore): 'home' | 'away' | null {
  const high = Math.max(home, away);
  const low = Math.min(home, away);
  const finished =
    high === 21
      ? low < 20
      : high > 21 && high < 30
        ? high - low === 2
        : high === 30 && (low === 28 || low === 29);
  if (!finished) return null;
  return home > away ? 'home' : 'away';
}

function hasResult(tie: Tie): boolean {
  return (
    Boolean(tie.tieWalkover) ||
    Boolean(tie.officialHeadlineScore) ||
    tie.disciplines.some((d) => d.outcome !== 'pending')
  );
}

const seasons = SeasonManifestArraySchema.parse(readPublicData('seasons.json'));

describe('Season list and club config', () => {
  it('has exactly one active season, and the app starts with it', () => {
    const active = seasons.filter((s) => s.status === 'active');
    expect(active.map((s) => s.id)).toEqual([DEFAULT_SEASON_ID]);
    expect(duplicates(seasons.map((s) => s.id))).toEqual([]);
    for (const season of seasons) {
      expect(season.shortLabel).toBe(season.id.replace('-', '/'));
      // The sync needs both to find the season on dbv.turnier.de
      expect(season.turnierDeConfig?.tournamentId).toMatch(/^[0-9A-F-]{36}$/i);
      expect(season.turnierDeConfig?.clubId).toMatch(/^\d+$/);
    }
  });

  it('has a valid club config: youth is on and no team is preferred', () => {
    const config = ClubConfigSchema.parse(readPublicData('club-config.json'));
    expect(config.enableYouthCategory).toBe(true);
    expect(config.featuredTeamId ?? null).toBeNull();
    expect(config.season).toBe(
      seasons.find((s) => s.status === 'active')?.shortLabel,
    );
  });
});

/**
 * The sync changes the active season every day, and a failed test stops the
 * release. So this block has only rules that are always true, and no numbers.
 */
describe.each(seasons)('Season $id: rules that hold after each sync', (season) => {
  let data: ReturnType<typeof loadSeason>;
  beforeAll(() => {
    data = loadSeason(season.id);
  });

  it('gives each entry its own ID', () => {
    expect(duplicates(data.venues.map((v) => v.id))).toEqual([]);
    expect(duplicates(data.halls.map((h) => h.id))).toEqual([]);
    expect(duplicates(data.teams.map((t) => t.id))).toEqual([]);
    expect(duplicates(data.ties.map((t) => t.id))).toEqual([]);
    expect(
      duplicates(
        data.rosters.flatMap((r) => [...r.men, ...r.women].map((p) => p.id)),
      ),
    ).toEqual([]);
  });

  it('has the same halls in venues.json and halls.json, and a home hall', () => {
    expect(data.halls.map((h) => h.id).sort()).toEqual(
      data.venues.map((v) => v.id).sort(),
    );
    expect(data.halls.some((h) => h.isHomeHall)).toBe(true);
  });

  it('knows the team and the hall of each match', () => {
    const teamIds = new Set(data.teams.map((t) => t.id));
    const hallIds = new Set(data.halls.map((h) => h.id));
    expect(data.ties.length).toBeGreaterThan(0);
    expect(idsWhere(data.ties, (t) => !teamIds.has(t.teamId))).toEqual([]);
    // "offen": turnier.de has no hall for this match yet
    expect(
      idsWhere(data.ties, (t) => t.venueId !== 'offen' && !hallIds.has(t.venueId)),
    ).toEqual([]);
    expect(
      data.teams.filter((t) => !hallIds.has(t.defaultVenueId)).map((t) => t.id),
    ).toEqual([]);
  });

  it('has one table and one roster for each team, with the season of the folder', () => {
    const teamIds = data.teams.map((t) => t.id).sort();
    expect(data.standings.map((s) => s.teamId).sort()).toEqual(teamIds);
    expect(data.rosters.map((r) => r.teamId).sort()).toEqual(teamIds);
    const labels = [
      ...data.teams,
      ...data.ties,
      ...data.standings,
      ...data.rosters,
    ].map((entry) => entry.season);
    expect([...new Set(labels)]).toEqual([season.shortLabel]);
  });

  it('puts our team on the right side of each match', () => {
    const teamsById = new Map(data.teams.map((t) => [t.id, t]));
    const wrong = idsWhere(data.ties, (tie) => {
      const team = teamsById.get(tie.teamId);
      const [own, other] = tie.isHome
        ? [tie.homeTeamName, tie.awayTeamName]
        : [tie.awayTeamName, tie.homeTeamName];
      return (
        own !== team?.name ||
        other !== tie.opponentName ||
        tie.category !== team.category ||
        !tie.id.startsWith(`${season.id}-${tie.teamId}-m`)
      );
    });
    expect(wrong).toEqual([]);
  });

  it('has the disciplines of the format: 8 in the standard, 6 for the Minis', () => {
    const teamsById = new Map(data.teams.map((t) => [t.id, t]));
    const wrong = idsWhere(data.ties, (tie) => {
      const order =
        teamsById.get(tie.teamId)?.scoringFormat === 'nrw-6-21'
          ? MINI_DISCIPLINE_ORDER
          : DISCIPLINE_ORDER;
      return (
        tie.disciplines.map((d) => d.code).join() !== order.join() ||
        tie.disciplines.some(
          (d) =>
            d.homePlayers.length !== DISCIPLINE_META[d.code].playerSlots ||
            d.awayPlayers.length !== DISCIPLINE_META[d.code].playerSlots,
        )
      );
    });
    expect(wrong).toEqual([]);
  });

  it('has a date inside the season, with the offset of German summer or winter time', () => {
    const startYear = Number(season.id.slice(0, 4));
    const berlin = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Berlin',
      dateStyle: 'short',
      timeStyle: 'short',
    });
    const wrong = idsWhere(data.ties, (tie) => {
      const time = new Date(tie.scheduledAt);
      return (
        !(time >= new Date(`${startYear}-07-01T00:00:00+02:00`)) ||
        !(time < new Date(`${startYear + 1}-07-01T00:00:00+02:00`)) ||
        berlin.format(time) !== tie.scheduledAt.slice(0, 16).replace('T', ' ')
      );
    });
    expect(wrong).toEqual([]);
  });

  it('has a result in each finished match and in no scheduled match', () => {
    expect(
      idsWhere(data.ties, (t) => t.status === 'completed' && !hasResult(t)),
    ).toEqual([]);
    expect(
      idsWhere(data.ties, (t) => t.status === 'scheduled' && hasResult(t)),
    ).toEqual([]);
    expect(
      idsWhere(
        data.ties,
        (t) => Boolean(t.tieWalkover) && t.status !== 'completed',
      ),
    ).toEqual([]);
  });

  it('has valid scores', () => {
    const wrong = idsWhere(data.ties, (tie) => {
      const headline = tie.officialHeadlineScore;
      if (headline && headline.home + headline.away > tie.disciplines.length) {
        return true;
      }
      return tie.disciplines
        .filter((d) => d.outcome === 'completed')
        .some((d) => {
          const winners = d.sets.map(setWinner);
          const last = winners.at(-1);
          // The winner of the last set has two sets, and no set is played after that
          return (
            winners.includes(null) ||
            winners.filter((w) => w === last).length !== 2 ||
            winners.length > 3
          );
        });
    });
    expect(wrong).toEqual([]);
  });

  it('has tables with ranks without gaps and with sums that fit', () => {
    const namesById = new Map(data.teams.map((t) => [t.id, t.name]));
    // A table can be empty: before the season, and for the Bundesliga
    for (const { teamId, rows } of data.standings.filter((s) => s.rows.length)) {
      const sum = (key: keyof StandingsRow) =>
        rows.reduce((total, row) => total + Number(row[key]), 0);
      // Two teams with equal numbers can share a rank, but no rank skips a place
      expect(rows[0]?.rank, teamId).toBe(1);
      expect(
        rows.filter(
          (r, i) => r.rank > i + 1 || r.rank < (rows[i - 1]?.rank ?? 1),
        ),
      ).toEqual([]);
      expect(duplicates(rows.map((r) => r.teamName))).toEqual([]);
      expect(rows.filter((r) => r.isBvm).map((r) => r.teamName)).toContain(
        namesById.get(teamId),
      );
      expect(
        rows.filter((r) => r.played !== r.wins + r.draws + r.losses),
      ).toEqual([]);
      // What one team wins, another team of the table loses. The losses can be higher,
      // because the association can also rate a match against both teams.
      for (const [won, lost] of [
        ['wins', 'losses'],
        ['matchesFor', 'matchesAgainst'],
        ['setsFor', 'setsAgainst'],
        ['pointsFor', 'pointsAgainst'],
      ] as const) {
        expect(sum(won), `${teamId}: ${won}`).toBeLessThanOrEqual(sum(lost));
      }
    }
  });

  it('has rosters with ranks without gaps and the same persons as teams.json', () => {
    const teamsById = new Map(data.teams.map((t) => [t.id, t]));
    for (const { teamId, men, women } of data.rosters) {
      for (const [gender, list] of [
        ['M', men],
        ['F', women],
      ] as const) {
        expect(list.map((p) => p.teamLocalRank)).toEqual(
          list.map((_, i) => i + 1),
        );
        expect(list.filter((p) => p.gender !== gender)).toEqual([]);
        expect(
          list.filter(
            (p) =>
              p.rank !== p.teamLocalRank ||
              p.name !== `${p.firstName} ${p.lastName}` ||
              // "7-60", or with an own number for doubles "3-13-D14"
              p.rangCode.match(/^[JSM]?\d+-(\d+)(-D\d+)?$/)?.[1] !==
                String(p.vrlRank),
          ),
        ).toEqual([]);
      }
      expect([...men, ...women].map((p) => p.id).sort()).toEqual(
        teamsById
          .get(teamId)
          ?.roster.map((p) => p.id)
          .sort(),
      );
    }
  });
});

/** This season is over, so its numbers cannot change any more. */
describe('Archive 2025-26: exact values', () => {
  let data: ReturnType<typeof loadSeason>;
  beforeAll(() => {
    data = loadSeason('2025-26');
  });

  const tieById = (id: string): Tie => {
    const tie = data.ties.find((t) => t.id === id);
    if (!tie) throw new Error(`${id} fehlt`);
    return tie;
  };
  const scoreOf = (tie: Tie) => {
    const { homeMatches, awayMatches, homeSets, awaySets, homePoints, awayPoints } =
      summarizeTie(tie);
    return [
      `${homeMatches}:${awayMatches}`,
      `${homeSets}:${awaySets}`,
      `${homePoints}:${awayPoints}`,
    ];
  };

  it('is the archived season with 13 teams and 138 matches', () => {
    expect(seasons.find((s) => s.id === '2025-26')?.status).toBe('archived');
    expect(data.teams.map((t) => t.id)).toEqual([
      'bvm-1',
      'bvm-2',
      'bvm-3',
      'bvm-4',
      'bvm-5',
      'bvm-6',
      'bvm-7',
      'bvm-j1',
      'bvm-j2',
      'bvm-s1',
      'bvm-m1',
      'bvm-m2',
      'bvm-m3',
    ]);
    expect(data.venues).toHaveLength(35);
    expect(data.ties).toHaveLength(138);
    expect(data.ties.filter((t) => t.status === 'completed')).toHaveLength(132);
    expect(data.ties.filter((t) => t.status === 'cancelled')).toHaveLength(6);
    expect(data.ties.filter((t) => t.tieWalkover)).toHaveLength(4);
  });

  it('gives the numbers of the official table when the app adds up its scorecards', () => {
    const compared: string[] = [];
    for (const team of data.teams) {
      const official = data.standings
        .find((s) => s.teamId === team.id)
        ?.rows.find((r) => r.teamName === team.name);
      if (!official) continue; // 1. Bundesliga: no table on this site
      const { rank: _r, teamName: _n, isBvm: _b, zone: _z, ...totals } = official;
      expect(computeTeamRecord(team.id, data.ties)).toEqual({
        teamId: team.id,
        ...totals,
      });
      compared.push(team.id);
    }
    expect(compared).toHaveLength(12);
  });

  it('has the re-rated youth match 7087 as 7:1 and not as it was played', () => {
    const tie = tieById('2025-26-bvm-j1-m7087');
    // Three doubles count 42:0 each, the other five count as played (211:115)
    expect(scoreOf(tie)).toEqual(['7:1', '14:2', '337:115']);
    expect(tie.officialHeadlineScore).toBeUndefined();
    expect(tie.disciplines[0]).toMatchObject({
      code: '1HD',
      sets: [],
      outcome: 'home_walkover_win',
      note: 'Kampflos (Gast nicht angetreten)',
    });
    expect(tie.disciplines[2]).toMatchObject({
      code: 'DD',
      awayPlayers: ['', ''],
      outcome: 'home_walkover_win',
    });
    expect(tie.disciplines[7]).toMatchObject({
      code: 'GD',
      sets: sets('15:21', '22:24'),
      outcome: 'completed',
    });
  });

  it('has the note of the scorecard at the retired mixed of match 7169', () => {
    const tie = tieById('2025-26-bvm-j2-m7169');
    expect(scoreOf(tie)[0]).toBe('4:4');
    expect(tie.disciplines[7]).toMatchObject({
      code: 'GD',
      outcome: 'home_retired',
      note: 'Aufgabe durch Heim',
    });
  });

  it('has the match without play as 8:0 and the struck match as cancelled', () => {
    const walkover = tieById('2025-26-bvm-3-m364');
    expect(walkover.tieWalkover).toBe('home_walkover_win');
    expect(scoreOf(walkover)).toEqual(['8:0', '16:0', '336:0']);

    const struck = tieById('2025-26-bvm-5-m2239');
    expect(struck.status).toBe('cancelled');
    expect(summarizeTie(struck).bvmOutcome).toBe('pending');
  });

  it('has BVM 7 as champion of its group', () => {
    const [first] =
      data.standings.find((s) => s.teamId === 'bvm-7')?.rows ?? [];
    expect(first).toMatchObject({
      rank: 1,
      teamName: '1. BV Mülheim 7',
      played: 8,
      leaguePointsFor: 14,
      leaguePointsAgainst: 2,
      matchesFor: 48,
      matchesAgainst: 16,
      zone: 'promotion',
    });
  });

  it('has the ranking codes of the second half of the season', () => {
    for (const { teamId, men, women } of data.rosters) {
      const team = data.teams.find((t) => t.id === teamId);
      for (const person of [...men, ...women]) {
        const doubles = person.doublesRank ? `-D${person.doublesRank}` : '';
        expect(person.rangCode).toBe(
          `${team?.badgeCode}-${person.vrlRank}${doubles}`,
        );
        expect(person.teamNumber).toBe(team?.number);
      }
    }
    const men = data.rosters.find((r) => r.teamId === 'bvm-7')?.men ?? [];
    expect(men).toHaveLength(24);
    expect(men.find((p) => p.rangCode === '7-55')?.name).toBe('Peter M.');
    expect(men.find((p) => p.rangCode === '7-56')?.name).toBe('Henrik K.');
  });
});
