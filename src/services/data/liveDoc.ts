/**
 * A match in the database: only what the captains entered, and for each part the
 * time of the entry. So two phones can work on the same match. A save replaces
 * only the parts that the captain changed, and never a part that is newer.
 */
import { z } from 'zod';
import { summarizeTie } from '../../domain/aggregation';
import {
  DisciplineMatchSchema,
  MAX_NOTE_LENGTH,
  TieSchema,
} from '../../domain/schemas';
import { createEmptyDisciplines } from '../../domain/scoring';
import { reconcileTie } from '../../domain/tieReconcile';
import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type Tie,
} from '../../types/domain';

const MatchBaseSchema = TieSchema.pick({
  id: true,
  season: true,
  teamId: true,
  category: true,
  matchday: true,
  scheduledAt: true,
  isHome: true,
  homeTeamName: true,
  awayTeamName: true,
  opponentName: true,
  venueId: true,
  status: true,
});
const StoredSchema = MatchBaseSchema.extend({
  revision: TieSchema.shape.revision,
  updatedAt: TieSchema.shape.updatedAt,
});

/** The official data of a match that the database needs besides the entries. */
export type MatchBase = z.infer<typeof MatchBaseSchema>;

export const pickMatch = (match: MatchBase): MatchBase =>
  MatchBaseSchema.parse(match);

/** The entries as a match. The key of a time is e.g. `status` or `1HD.result`. */
export type LiveDoc = Tie & { changedAt: Record<string, string> };

export const WaitingEntrySchema = z.object({
  field: z.string(),
  /** `null` empties the part. */
  value: z.unknown(),
  changedAt: z.string(),
  match: MatchBaseSchema,
});

/** One changed part of a match that is not in the database yet. */
export type WaitingEntry = z.infer<typeof WaitingEntrySchema>;

const DISCIPLINE_PARTS = [
  'homePlayers',
  'awayPlayers',
  'result',
  'court',
  'note',
] as const;

const EMPTY_DISCIPLINES = [
  ...createEmptyDisciplines('nrw-8-21'),
  ...createEmptyDisciplines('nrw-6-21'),
];

/** These entries change no part of the match itself. */
const MARKS = ['reset', 'guestLineup'];
/** A reset of the match does not remove the link for the opponent. */
const NOT_IN_RESET = [...MARKS, 'guestLink'];

const { shape: disciplineShape } = DisciplineMatchSchema;

const NamesSchema = disciplineShape.homePlayers.nullish().transform((names) => {
  const filled = [...(names ?? [])];
  while (filled.length > 0 && !filled.at(-1)!.trim()) filled.pop();
  return filled.length > 0 ? filled : null;
});

const ResultSchema = z
  .object({ sets: disciplineShape.sets, outcome: disciplineShape.outcome })
  .nullish()
  .transform((result) =>
    result && (result.sets.length > 0 || result.outcome !== 'pending')
      ? result
      : null,
  );

const VALUE_SCHEMAS: Record<string, z.ZodType> = {
  status: TieSchema.shape.status,
  tieWalkover: TieSchema.shape.tieWalkover,
  homePlayers: NamesSchema,
  awayPlayers: NamesSchema,
  result: ResultSchema,
  court: disciplineShape.court.nullish(),
  // A note that is too long must not hide the whole match
  note: z
    .string()
    .transform((text) => text.slice(0, MAX_NOTE_LENGTH) || null)
    .nullish(),
};

export function toMs(iso: string | undefined): number {
  const ms = Date.parse(iso ?? '');
  return Number.isFinite(ms) ? ms : -Infinity;
}

const latest = (times: string[]) =>
  times.reduce((a, b) => (toMs(b) > toMs(a) ? b : a), '');

const hasSameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** `null` means empty, `undefined` means that the stored value is not valid. */
export function readField(
  tie: Pick<Tie, 'status' | 'tieWalkover' | 'disciplines'>,
  field: string,
): unknown {
  const [code, part] = field.split('.');
  const discipline = tie.disciplines.find((d) => d.code === code);
  const source: Record<string, unknown> = part
    ? { ...discipline, result: discipline }
    : { ...tie };
  const parsed = VALUE_SCHEMAS[part ?? field]?.safeParse(source[part ?? field]);
  return parsed?.success ? (parsed.data ?? null) : undefined;
}

/** What the captain changed, compared with the match that was on the screen. */
export function findChanges(
  before: Tie | undefined,
  after: Tie,
): Pick<WaitingEntry, 'field' | 'value'>[] {
  const known = before ?? { status: 'scheduled' as const, disciplines: [] };
  const fields = [
    'status',
    'tieWalkover',
    ...after.disciplines.flatMap((d) =>
      DISCIPLINE_PARTS.map((part) => `${d.code}.${part}`),
    ),
  ];
  return fields
    .map((field) => ({ field, value: readField(after, field) }))
    .filter(
      ({ field, value }) =>
        value !== undefined && !hasSameValue(value, readField(known, field)),
    );
}

function withDisciplinePart(
  tie: Tie,
  code: DisciplineCode,
  { field, value, changedAt }: WaitingEntry,
): Tie {
  const part = field.split('.')[1] as (typeof DISCIPLINE_PARTS)[number];
  const empty = EMPTY_DISCIPLINES.find((d) => d.code === code)!;
  const next = { ...(tie.disciplines.find((d) => d.code === code) ?? empty) };

  if (part === 'result') {
    const { sets, outcome } = (value ?? empty) as DisciplineMatch;
    Object.assign(next, { sets, outcome });
  } else if (part === 'homePlayers' || part === 'awayPlayers') {
    const names = (value ?? []) as string[];
    next[part] = empty[part].map((_, slot) => names[slot] ?? '');
    // The page compares this time with the line-up that the opponent sent. So it
    // is the time of the opponent's names, not the time of the last point.
    if (part === (tie.isHome ? 'awayPlayers' : 'homePlayers')) {
      next.updatedAt = changedAt;
    }
  } else if (value === null) {
    delete next[part];
  } else {
    Object.assign(next, { [part]: value });
  }

  const disciplines = [...tie.disciplines.filter((d) => d.code !== code), next];
  const order = getDisciplineOrderForTie(disciplines);
  disciplines.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  return { ...tie, disciplines };
}

function withEntry(tie: Tie, entry: WaitingEntry): Tie {
  const { field, value, match } = entry;
  if (MARKS.includes(field)) return tie;
  switch (field) {
    case 'status':
      // "Verlegt" belongs to the date for which the captain entered it
      return {
        ...tie,
        status: value as Tie['status'],
        scheduledAt: match.scheduledAt,
      };
    case 'tieWalkover':
      return { ...tie, tieWalkover: value as Tie['tieWalkover'] };
    case 'guestLink':
      return { ...tie, guestLineupEnabled: Boolean(value) };
    default:
      return withDisciplinePart(tie, field.split('.')[0] as DisciplineCode, entry);
  }
}

const swapSide = (text: string) =>
  text.replace(/home|away/, (side) => (side === 'home' ? 'away' : 'home'));

/** The same entry for a match in which home and guest changed places. */
function turn(entry: WaitingEntry): WaitingEntry {
  const { field, value, match } = entry;
  const turned = {
    ...entry,
    field: swapSide(field),
    match: {
      ...match,
      isHome: !match.isHome,
      homeTeamName: match.awayTeamName,
      awayTeamName: match.homeTeamName,
    },
  };
  if (field === 'tieWalkover' && value) {
    turned.value = swapSide(value as string);
  } else if (field.endsWith('.result') && value) {
    const { sets, outcome } = value as DisciplineMatch;
    turned.value = {
      sets: sets.map(({ home, away }) => ({ home: away, away: home })),
      outcome: swapSide(outcome),
    };
  }
  return turned;
}

/** The time of a stored part. A reset counts for all parts of the match. */
export function savedTime(
  { field, match }: Pick<WaitingEntry, 'field' | 'match'>,
  saved: LiveDoc | undefined,
): number {
  if (!saved) return -Infinity;
  if (field === 'reset') {
    return Math.max(...Object.values(saved.changedAt).map(toMs), -Infinity);
  }
  const key = match.isHome === saved.isHome ? field : swapSide(field);
  const time = toMs(saved.changedAt[key]);
  return NOT_IN_RESET.includes(field)
    ? time
    : Math.max(time, toMs(saved.changedAt.reset));
}

/** Only a newer entry goes into the database. The same entry again does nothing. */
export const isNewer = (entry: WaitingEntry, saved: LiveDoc | undefined) =>
  toMs(entry.changedAt) >
  (entry.field === 'reset'
    ? toMs(saved?.changedAt.reset)
    : savedTime(entry, saved));

function readStored(tie: Tie, field: string): unknown {
  if (MARKS.includes(field)) return null;
  if (field === 'guestLink') return tie.guestLineupEnabled === true;
  return readField(tie, field);
}

export function toEntries(doc: LiveDoc): WaitingEntry[] {
  return Object.entries(doc.changedAt).map(([field, changedAt]) => ({
    field,
    value: readStored(doc, field),
    changedAt,
    match: doc,
  }));
}

function buildDoc(
  match: MatchBase,
  entries: WaitingEntry[],
  revision: number,
): LiveDoc {
  const empty: Tie = {
    ...pickMatch(match),
    tieWalkover: null,
    guestLineupEnabled: false,
    disciplines: [],
    revision,
    updatedAt: latest(entries.map((e) => e.changedAt)),
    lockedByCaptain: true,
  };
  return {
    ...entries.reduce(withEntry, empty),
    changedAt: Object.fromEntries(entries.map((e) => [e.field, e.changedAt])),
  };
}

/** The document after the newer ones of these entries. */
export function withEntries(
  saved: LiveDoc | undefined,
  entries: WaitingEntry[],
): LiveDoc {
  const base = saved ?? entries[0]!.match;
  const news = entries
    .filter((entry) => isNewer(entry, saved))
    .map((entry) => (entry.match.isHome === base.isHome ? entry : turn(entry)));
  const reset = news.find((entry) => entry.field === 'reset');
  const kept = new Map(
    [...(saved ? toEntries(saved) : []), ...news]
      .filter(
        (e) =>
          !reset ||
          NOT_IN_RESET.includes(e.field) ||
          toMs(e.changedAt) > toMs(reset.changedAt),
      )
      .map((entry) => [entry.field, entry]),
  );
  return buildDoc(
    reset ? { ...base, status: reset.match.status } : base,
    [...kept.values()],
    (saved?.revision ?? 0) + 1,
  );
}

/** Documents of the first version have one time for a discipline or the match. */
function readOldTimes(tie: Tie): [field: string, changedAt: string][] {
  const fields: [string, string][] = tie.disciplines.flatMap((d) =>
    DISCIPLINE_PARTS.map((part): [string, string] => [
      `${d.code}.${part}`,
      d.updatedAt ?? tie.updatedAt,
    ]).filter(([field]) => readField(tie, field) !== null),
  );
  if (tie.status !== 'scheduled') fields.push(['status', tie.updatedAt]);
  if (tie.tieWalkover) fields.push(['tieWalkover', tie.updatedAt]);
  if (tie.guestLineupEnabled) fields.push(['guestLink', tie.updatedAt]);
  return fields;
}

/** Reads a stored match. A part that is not valid is left out, the rest stays. */
export function parseLiveDoc(raw: unknown): LiveDoc | undefined {
  const parsed = StoredSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const source = raw as Omit<Tie, 'disciplines'> & {
    disciplines?: Record<string, DisciplineMatch>;
    changedAt?: Record<string, string>;
  };
  const tie: Tie = {
    ...source,
    disciplines: Object.values(source.disciplines ?? {}).filter(
      (d) => d && d.code in DISCIPLINE_META,
    ),
  };
  const times = source.changedAt
    ? Object.entries(source.changedAt)
    : readOldTimes(tie);
  const entries = times
    .map(([field, changedAt]) => ({
      field,
      value: readStored(tie, field),
      changedAt,
      match: parsed.data,
    }))
    .filter((e) => e.value !== undefined && typeof e.changedAt === 'string');
  return {
    ...buildDoc(parsed.data, entries, parsed.data.revision),
    updatedAt: parsed.data.updatedAt,
  };
}

/** `reconcileTie` finds a correction by the time of the discipline. */
const withTime = (tie: Tie, { field, changedAt }: WaitingEntry): Tie => ({
  ...tie,
  disciplines: tie.disciplines.map((d) =>
    field.startsWith(`${d.code}.`) && toMs(changedAt) > toMs(d.updatedAt)
      ? { ...d, updatedAt: changedAt }
      : d,
  ),
});

/** The match for the screen: the official data with the entries on top. */
export function toTie(
  official: Tie | undefined,
  saved: LiveDoc | undefined,
  waiting: WaitingEntry[],
): Tie | undefined {
  const doc = waiting.length > 0 ? withEntries(saved, waiting) : saved;
  const entries = doc
    ? toEntries(doc).filter((e) => !MARKS.includes(e.field))
    : [];
  if (!doc || entries.length === 0) return official;
  if (!official) return { ...doc, syncSource: 'firebase' };

  const hasResult = summarizeTie(official).winner !== 'pending';
  const enter = (tie: Tie, list: WaitingEntry[]) => {
    if (list.length === 0) return tie;
    const entered = list.reduce(withEntry, tie);
    return reconcileTie(official, {
      ...(hasResult ? list.reduce(withTime, entered) : entered),
      revision: official.revision + doc.revision,
      updatedAt: latest(list.map((e) => e.changedAt)),
      lockedByCaptain: true,
      syncSource: 'firebase',
    });
  };
  const facing = entries.map((e) =>
    doc.isHome === official.isHome ? e : turn(e),
  );
  const isOlder = (e: WaitingEntry) =>
    toMs(e.changedAt) <= toMs(official.updatedAt);
  // The official result replaces older entries. A correction after it stays.
  return enter(
    enter(official, facing.filter(isOlder)),
    facing.filter((e) => !isOlder(e)),
  );
}

/** The form in the database: one map entry for each discipline. */
export function toDocument({ syncSource: _source, ...doc }: LiveDoc) {
  return {
    ...doc,
    disciplines: Object.fromEntries(doc.disciplines.map((d) => [d.code, d])),
  };
}
