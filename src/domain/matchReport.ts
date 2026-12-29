import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type PlayerNameMode,
  type SetScore,
  type Team,
  type TeamRoster,
  type Tie,
  type Venue,
} from '../types/domain';
import { sha256Hex } from '../utils/sha256';
import { summarizeTie } from './aggregation';
import {
  evaluateDiscipline,
  getSetWinner,
  getWinnerFromSets,
  type OfficialSet,
} from './scoring';
import type { Signature } from './signature';
import { groupByText } from './tieNotes';
import { formatReportDateTime, getBerlinDateKey } from './timezone';

/**
 * Content of the official match report "Badminton-Spielbericht" (Anlage 3 of
 * the Spielordnung of BLV-NRW). This module decides what the report says.
 * `services/pdf/matchReportPdf.ts` only draws it.
 */
export type ReportSide = 'home' | 'away';
export type ReportPair = [home: number, away: number];

export interface ReportRow {
  code: DisciplineCode;
  label: string;
  playOrder: string;
  home: string[];
  away: string[];
  sets: OfficialSet[];
  /** `null` while the match is not decided: the report shows an empty cell. */
  points: ReportPair | null;
  setsWon: ReportPair | null;
  matches: ReportPair | null;
  winner: ReportSide | null;
}

export interface ReportContent {
  mini: boolean;
  groupCode: string;
  groupNumber: string;
  division: string;
  date: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  rows: ReportRow[];
  totals: {
    points: ReportPair | null;
    sets: ReportPair | null;
    matches: ReportPair | null;
  };
  winner: ReportSide | 'draw' | null;
  incidents: string;
  substitutes: string;
  protestReason: string;
  protestTime: string;
}

/** What a captain adds by hand. Everything else comes from the match. */
export interface ReportDetails {
  playOrder: Partial<Record<DisciplineCode, string>>;
  /** `null` = the app writes the text itself (walkover, retirement, notes). */
  incidents: string | null;
  /** What the app knew when the captain wrote the text. News are added to it. */
  knownIncidents: string;
  substitutes: string;
  protestReason: string;
  protestTime: string;
}

export const EMPTY_REPORT_DETAILS: ReportDetails = {
  playOrder: {},
  incidents: null,
  knownIncidents: '',
  substitutes: '',
  protestReason: '',
  protestTime: '',
};

export type ReportSlot = 'home' | 'away';
/** The two protest lines are signed only when a team reserves a protest. */
export type ProtestSlot = 'protestHome' | 'protestAway';
export type SignatureSlot = ReportSlot | ProtestSlot;
export type ReportSignatures = Partial<Record<SignatureSlot, Signature>>;

export interface BuildReportOptions {
  tie: Tie;
  team?: Team;
  venue?: Venue;
  /** Club rosters. They know which part of a name is the last name. */
  rosters?: Iterable<TeamRoster>;
  nameMode?: PlayerNameMode;
  details?: ReportDetails;
}

// Words that belong to the last name: "Jan van den Muster" -> "van den Muster, Jan"
const LAST_NAME_PARTICLES = new Set([
  'al',
  'bin',
  'da',
  'de',
  'del',
  'della',
  'den',
  'der',
  'di',
  'dos',
  'du',
  'el',
  'ten',
  'ter',
  'van',
  'vom',
  'von',
  'zu',
  'zum',
  'zur',
]);

type NameParts = { firstName: string; lastName: string };

const nameKey = (name: string) =>
  name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');

function indexRosterNames(
  rosters: Iterable<TeamRoster>,
): Map<string, NameParts> {
  const index = new Map<string, NameParts>();
  for (const roster of rosters) {
    for (const player of [...roster.men, ...roster.women]) {
      index.set(nameKey(player.name), player);
    }
  }
  return index;
}

function splitName(fullName: string): NameParts {
  const words = fullName.split(' ');
  // Everything behind the first particle: "Carlos da Silva Assis"
  const particle = words.findIndex(
    (word, i) =>
      i > 0 &&
      i < words.length - 1 &&
      LAST_NAME_PARTICLES.has(word.toLocaleLowerCase('de-DE')),
  );
  const start = particle > 0 ? particle : words.length - 1;
  return {
    firstName: words.slice(0, start).join(' '),
    lastName: words.slice(start).join(' '),
  };
}

/** "Anna Muster-Beispiel" -> "Muster-Beispiel, Anna", as the form asks for it. */
export function toReportName(
  name: string,
  known: Map<string, NameParts> = new Map(),
  mode: PlayerNameMode = 'full',
): string {
  const cleaned = name.trim().replace(/\s+/g, ' ');
  if (!cleaned.includes(' ') || cleaned.includes(',')) return cleaned;
  const { firstName, lastName } =
    known.get(nameKey(cleaned)) ?? splitName(cleaned);
  if (!firstName) return lastName;
  return mode === 'full'
    ? `${lastName}, ${firstName}`
    : `${lastName}, ${Array.from(firstName)[0]!.toLocaleUpperCase('de-DE')}.`;
}

/** "1HD" -> "HD1", as on the report form */
export function reportLabel(code: DisciplineCode): string {
  return code.replace(/^(\d)(\D+)$/, '$2$1');
}

const EXPLAINS_OUTCOME =
  /aufgabe|aufgegeben|gab\b.*\bauf\b|verletz|kampflos|umwertung|nicht (?:an|aus|auf)ge/i;
const HAS_SCORE = /\d ?[:-] ?\d/;
/** "Aufgabe bei 11:14": the text of the app says the same and names the player. */
const ONLY_RETIREMENT =
  /^(?:spiel)?aufgabe(?: durch)?(?: heim| gast)?(?: bei| beim (?:spiel)?stand von)?(?: (\d+) ?[:-] ?(\d+))?\.?$/i;

/** Score at the retirement. Empty when turnier.de has filled up the sets. */
function describeRetirementScore({ sets }: DisciplineMatch): string {
  const lastSet = sets.at(-1);
  if (!lastSet || getWinnerFromSets(sets)) return '';
  const toText = (set: SetScore) => `${set.home}:${set.away}`;
  return getSetWinner(lastSet)
    ? ` nach dem ${sets.length}. Satz (${sets.map(toText).join(', ')})`
    : ` beim Stand von ${toText(lastSet)} im ${sets.length}. Satz`;
}

/**
 * The rules ask for the name and the score of a retirement. `event` is the text
 * of the app. It is empty when the note already says everything.
 */
function describeOutcome(match: DisciplineMatch): {
  event: string;
  note: string;
} {
  const note = match.note?.trim() ?? '';
  const retired =
    match.outcome === 'home_retired'
      ? { players: match.homePlayers, side: 'Heim' }
      : match.outcome === 'away_retired'
        ? { players: match.awayPlayers, side: 'Gast' }
        : null;
  if (!retired) {
    const official = evaluateDiscipline(match).officialCompletionNote ?? '';
    return { event: EXPLAINS_OUTCOME.test(note) ? '' : official, note };
  }

  const names = retired.players.map((name) => name.trim()).filter(Boolean);
  const score = describeRetirementScore(match);
  const wordsOfNote = nameKey(note).split(/[^\p{L}-]+/u);
  const isComplete =
    EXPLAINS_OUTCOME.test(note) &&
    (!score || HAS_SCORE.test(note)) &&
    (names.length === 0 ||
      names.some((name) =>
        wordsOfNote.includes(nameKey(name).split(' ').at(-1)!),
      ));
  if (isComplete) return { event: '', note };

  const repeated = ONLY_RETIREMENT.exec(note);
  const saysNothingNew =
    repeated !== null &&
    (!repeated[1] || score.includes(` ${repeated[1]}:${repeated[2]} `));
  // Nobody knows who of the two players of a double gave up
  const who =
    names.length > 0
      ? `durch ${names.join(' / ')} (${retired.side})`
      : retired.side;
  return {
    event: `Aufgabe ${who}${score}`,
    note: saysNothingNew ? '' : note,
  };
}

/**
 * Lines for "Besondere Vorkommnisse". A star marks the matches whose sets carry
 * a star in the table, as in the official example of the federation.
 */
function listIncidents(tie: Tie, team?: Team): string[] {
  if (tie.status === 'cancelled') return ['Die Begegnung ist abgesagt.'];
  if (tie.tieWalkover) {
    const absent =
      tie.tieWalkover === 'home_walkover_win'
        ? tie.awayTeamName
        : tie.homeTeamName;
    return [
      `Mannschaftsspiel ohne Kampf (o.K.): ${absent} ist nicht angetreten.`,
    ];
  }

  const remarks = getDisciplineOrderForTie(tie, team?.scoringFormat).flatMap(
    (code) => {
      const match = tie.disciplines.find((d) => d.code === code);
      if (!match) return [];
      const hasStar = evaluateDiscipline(match).officialSets.some(
        (set) => set.credited,
      );
      return [
        {
          label: `${hasStar ? '* ' : ''}${reportLabel(code)}`,
          ...describeOutcome(match),
        },
      ];
    },
  );
  // One note for several matches comes once, after the text for each match
  const isAtTheEnd = ({ event, note }: (typeof remarks)[number]) =>
    event !== '' && remarks.filter((other) => other.note === note).length > 1;
  const entries = [
    ...remarks.map((remark) => ({
      label: remark.label,
      text: [remark.event, isAtTheEnd(remark) ? '' : remark.note]
        .filter(Boolean)
        .join('. '),
    })),
    ...remarks
      .filter(isAtTheEnd)
      .map(({ label, note }) => ({ label, text: note })),
  ].map(({ label, text }) => ({ label, text: text.replace(/\.$/, '') }));
  return groupByText(entries.filter((entry) => entry.text));
}

/** Text of the captain, or of the app. It always has what happened later. */
export function buildIncidentText(
  tie: Tie,
  team?: Team,
  { incidents, knownIncidents }: ReportDetails = EMPTY_REPORT_DETAILS,
): string {
  const lines = listIncidents(tie, team);
  if (incidents === null) return lines.join('; ');
  const news = lines.filter(
    (line) => !knownIncidents.includes(line) && !incidents.includes(line),
  );
  if (news.length === 0) return incidents;
  return [incidents.trim(), ...news].filter(Boolean).join('; ');
}

function sumPairs(pairs: (ReportPair | null)[]): ReportPair | null {
  const known = pairs.filter((pair): pair is ReportPair => pair !== null);
  if (known.length === 0) return null;
  return known.reduce<ReportPair>(
    (sum, [home, away]) => [sum[0] + home, sum[1] + away],
    [0, 0],
  );
}

export function buildReportContent({
  tie,
  team,
  venue,
  rosters = [],
  nameMode = 'full',
  details = EMPTY_REPORT_DETAILS,
}: BuildReportOptions): ReportContent {
  const order = getDisciplineOrderForTie(tie, team?.scoringFormat);
  const summary = summarizeTie(tie);
  // Nobody played: the rules allow no names and no single results (SpO § 46)
  const withoutMatches = tie.status === 'cancelled' || Boolean(tie.tieWalkover);
  const known = indexRosterNames(rosters);

  const rows = order.map((code): ReportRow => {
    const slots = DISCIPLINE_META[code].playerSlots;
    const match = tie.disciplines.find((d) => d.code === code);
    const names = (players: string[] = []) =>
      Array.from({ length: slots }, (_, i) =>
        withoutMatches ? '' : toReportName(players[i] ?? '', known, nameMode),
      );
    const evaluation =
      match && !withoutMatches ? evaluateDiscipline(match) : null;
    const isDecided = evaluation?.isDecided ?? false;
    return {
      code,
      label: reportLabel(code),
      playOrder: details.playOrder[code]?.trim() ?? '',
      home: names(match?.homePlayers),
      away: names(match?.awayPlayers),
      sets: evaluation?.officialSets ?? [],
      points: isDecided ? evaluation!.points : null,
      setsWon: isDecided ? evaluation!.setsWon : null,
      matches: isDecided ? evaluation!.matchPoints : null,
      winner: evaluation?.winner ?? null,
    };
  });

  const hasOnlyTeamResult = Boolean(tie.tieWalkover);
  const totals = hasOnlyTeamResult
    ? {
        points: [summary.homePoints, summary.awayPoints] as ReportPair,
        sets: [summary.homeSets, summary.awaySets] as ReportPair,
        matches: [summary.homeMatches, summary.awayMatches] as ReportPair,
      }
    : summary.usesHeadlineFallback
      ? {
          points: null,
          sets: null,
          matches: [summary.homeMatches, summary.awayMatches] as ReportPair,
        }
      : {
          points: sumPairs(rows.map((row) => row.points)),
          sets: sumPairs(rows.map((row) => row.setsWon)),
          matches: sumPairs(rows.map((row) => row.matches)),
        };

  const place = tie.venueOverride ?? venue;
  return {
    mini: order.length === 6,
    groupCode: team?.groupCode ?? '',
    groupNumber: team?.groupNumber ?? '',
    division: team?.division ?? '',
    date: formatReportDateTime(tie.scheduledAt),
    homeTeam: tie.homeTeamName,
    awayTeam: tie.awayTeamName,
    venue: place
      ? [`${place.postalCode} ${place.city}`.trim(), place.name, place.street]
          .filter(Boolean)
          .join(', ')
      : '',
    rows,
    totals,
    winner: summary.winner === 'pending' ? null : summary.winner,
    incidents: buildIncidentText(tie, team, details).trim(),
    substitutes: details.substitutes.trim(),
    protestReason: details.protestReason.trim(),
    protestTime: details.protestTime.trim(),
  };
}

/**
 * Fields that the rules ask for (SpO, Anlage 3, 1.7) and that are empty. The
 * captains cannot add them any more after the first signature.
 */
export function listMissingFields(content: ReportContent): string[] {
  const hasGap = (names: string[]) => names.some((name) => !name);
  const withoutNames = content.rows.filter(({ home, away, sets, winner }) => {
    // Only a side that did not come has no names
    const isPlayed = sets.some((set) => !set.credited);
    return (
      ((isPlayed || winner === 'home') && hasGap(home)) ||
      ((isPlayed || winner === 'away') && hasGap(away))
    );
  });
  const fields: Array<[label: string, isMissing: boolean]> = [
    ['Gruppenbezeichnung', !content.groupCode],
    ['Staffel-Nr.', !content.groupNumber],
    ['Austragungsstätte', !content.venue],
    [
      `Namen (${withoutNames.map((row) => row.label).join(', ')})`,
      withoutNames.length > 0,
    ],
    [
      'Uhrzeit des Protests',
      Boolean(content.protestReason) && !content.protestTime,
    ],
  ];
  return fields.flatMap(([label, isMissing]) => (isMissing ? [label] : []));
}

export function isSameReport(a: ReportContent, b: ReportContent): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Short code that belongs to exactly this content. When one number of the
 * report changes, the code changes too. So a signature cannot stay on a
 * different result.
 */
export async function fingerprintReport(
  content: ReportContent,
): Promise<string> {
  return sha256Hex(JSON.stringify(content)).slice(0, 12);
}

export function buildReportFilename(tie: Tie): string {
  const part = (name: string) =>
    name.replace(/[.\s/\\:*?"<>|]+/g, '-').replace(/^-+|-+$/g, '');
  return `Spielbericht_${getBerlinDateKey(tie.scheduledAt)}_${part(tie.homeTeamName)}_${part(tie.awayTeamName)}.pdf`;
}
