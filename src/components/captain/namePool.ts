import {
  DISCIPLINE_META,
  type DisciplineCode,
  type DisciplineMatch,
  type RankedRosterEntry,
  type Team,
  type TeamRoster,
} from '../../types/domain';
import { lowerTeamsOf } from '../../utils/lineupRules';
import type { Side } from './scoreWords';

export const MAX_GAMES = 2;

export type Gender = 'm' | 'w';

/** One place for one player: "1. HD, home side, second player" */
export interface Place {
  code: DisciplineCode;
  side: Side;
  slot: number;
}

export interface PoolPlayer {
  name: string;
  gender: Gender | null;
  /** "7-53", the place in the ranking of the club */
  rank?: string;
  /** Short name of the team, only for players of a lower team */
  from?: string;
}

export const playersKey = (side: Side) => (side === 'home' ? 'homePlayers' : 'awayPlayers');

export const samePlace = (a: Place | null, b: Place) =>
  a !== null && a.code === b.code && a.side === b.side && a.slot === b.slot;

/** All places of one team in the order of the match */
export function getPlaces(matches: DisciplineMatch[], side: Side): Place[] {
  return matches.flatMap(({ code }) =>
    Array.from({ length: DISCIPLINE_META[code].playerSlots }, (_, slot) => ({
      code,
      side,
      slot,
    })),
  );
}

export function getName(matches: DisciplineMatch[], place: Place): string {
  const match = matches.find((m) => m.code === place.code);
  return match?.[playersKey(place.side)][place.slot]?.trim() ?? '';
}

/** The next free place after this one, then the free places before it */
export function findFreePlace(
  matches: DisciplineMatch[],
  places: Place[],
  from: Place | null,
): Place | null {
  const start = from ? places.findIndex((p) => samePlace(from, p)) + 1 : 0;
  return (
    [...places.slice(start), ...places.slice(0, start)].find(
      (place) => getName(matches, place) === '',
    ) ?? null
  );
}

const toPlayer = (entry: RankedRosterEntry, from?: string): PoolPlayer => ({
  name: `${entry.firstName} ${entry.lastName}`,
  gender: entry.gender === 'M' ? 'm' : 'w',
  rank: entry.rangCode,
  from,
});

function getTeamPlayers(
  team: Team,
  rostersByTeamId: Map<string, TeamRoster> | undefined,
  from?: string,
): PoolPlayer[] {
  const roster = rostersByTeamId?.get(team.id);
  if (roster) return [...roster.men, ...roster.women].map((p) => toPlayer(p, from));
  return team.roster.map((p, i) => ({
    name: `${p.firstName} ${p.lastName}`,
    gender: p.gender,
    rank: `${team.number}-${p.rank ?? i + 1}`,
    from,
  }));
}

/** The players of the team, and the players of all lower teams who can help */
export function getPool(
  team: Team | undefined,
  allTeams: Team[],
  rostersByTeamId: Map<string, TeamRoster> | undefined,
): { own: PoolPlayer[]; lower: PoolPlayer[] } {
  if (!team) return { own: [], lower: [] };
  return {
    own: getTeamPlayers(team, rostersByTeamId),
    lower: lowerTeamsOf(team, allTeams).flatMap((t) =>
      getTeamPlayers(t, rostersByTeamId, t.shortName),
    ),
  };
}

/** In which games of this match each name already stands */
export function getGamesByName(
  matches: DisciplineMatch[],
  side: Side,
): Map<string, DisciplineCode[]> {
  const games = new Map<string, DisciplineCode[]>();
  for (const match of matches) {
    for (const raw of match[playersKey(side)]) {
      const name = raw.trim();
      if (!name) continue;
      const known = games.get(name) ?? [];
      if (!known.includes(match.code)) games.set(name, [...known, match.code]);
    }
  }
  return games;
}

const isMensDoubles = (code: DisciplineCode) => code === '1HD' || code === '2HD';
const isMensSingles = (code: DisciplineCode) =>
  code === '1HE' || code === '2HE' || code === '3HE';

/** The rules allow this person in this game: at most two games, one HD, one HE */
export function canStillPlay(code: DisciplineCode, games: DisciplineCode[]): boolean {
  const others = games.filter((game) => game !== code);
  if (others.length >= MAX_GAMES) return false;
  if (isMensDoubles(code) && others.some(isMensDoubles)) return false;
  return !(isMensSingles(code) && others.some(isMensSingles));
}

/** Who can stand in this place. In the mixed doubles it depends on the partner. */
export function getGenders(
  place: Place,
  partner: string,
  genderOf: (name: string) => Gender | null,
): Gender[] {
  const { allowedGenders } = DISCIPLINE_META[place.code];
  if (place.code !== 'GD') return allowedGenders;
  const partnerGender = partner ? genderOf(partner) : null;
  if (partnerGender) return [partnerGender === 'm' ? 'w' : 'm'];
  return [place.slot === 0 ? 'm' : 'w'];
}

/** The word in an empty place: "Spieler 1", "Dame" */
export function getPlaceWord({ code, slot }: Place): string {
  if (code === 'GD') return slot === 0 ? 'Herr' : 'Dame';
  const { playerSlots, allowedGenders } = DISCIPLINE_META[code];
  const word = allowedGenders.includes('m') ? 'Spieler' : 'Spielerin';
  return playerSlots === 1 ? word : `${word} ${slot + 1}`;
}
