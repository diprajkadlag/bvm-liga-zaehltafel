import { z } from 'zod';
import { validateSetScore } from './scoring';

// zod can also build faster parsers with "eval", but the security rules of the
// page do not allow it (see vite.config.ts)
z.config({ jitless: true });

const HttpUrlSchema = z
  .url()
  .refine((val) => /^https?:\/\//i.test(val), {
    message: 'Nur http:// oder https:// URLs erlaubt.',
  });

export const TeamCategorySchema = z.enum(['senioren', 'jugend']);

export const ScoringFormatSchema = z.enum(['nrw-8-21', 'nrw-6-21']);

export const DisciplineCodeSchema = z.enum([
  '1HD',
  '2HD',
  'DD',
  '1HE',
  '2HE',
  '3HE',
  'DE',
  'GD',
  '1D',
  '2D',
  '1E',
  '2E',
  '3E',
  '4E',
]);

export const VenueSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  street: z.string(),
  postalCode: z.string(),
  city: z.string().min(1),
  courtCount: z.number().int().positive().optional(),
  notes: z.string().optional(),
});

export const HallSchema = VenueSchema.extend({
  clubAffiliation: z.string().optional(),
  isHomeHall: z.boolean().optional(),
});

export const StandingsZoneSchema = z.enum(['promotion', 'relegation', 'none']);

export const StandingsRowSchema = z.object({
  rank: z.number().int().positive(),
  teamName: z.string().min(1),
  isBvm: z.boolean(),
  played: z.number().int().min(0),
  wins: z.number().int().min(0),
  draws: z.number().int().min(0),
  losses: z.number().int().min(0),
  leaguePointsFor: z.number().int().min(0),
  leaguePointsAgainst: z.number().int().min(0),
  matchesFor: z.number().int().min(0),
  matchesAgainst: z.number().int().min(0),
  setsFor: z.number().int().min(0),
  setsAgainst: z.number().int().min(0),
  pointsFor: z.number().int().min(0),
  pointsAgainst: z.number().int().min(0),
  zone: StandingsZoneSchema,
});

export const TeamStandingsSchema = z.object({
  teamId: z.string().min(1),
  season: z.string().min(1),
  division: z.string().min(1),
  staffelCode: z.string().optional(),
  sourceUrl: HttpUrlSchema.optional(),
  updatedAt: z.string().min(1),
  rows: z.array(StandingsRowSchema),
});

export const RankedRosterEntrySchema = z.object({
  id: z.string().min(1),
  teamNumber: z.number().int().positive(),
  vrlRank: z.number().int().positive(),
  doublesRank: z.number().int().positive().optional(),
  rangCode: z.string().min(1),
  teamLocalRank: z.number().int().positive(),
  rank: z.number().int().positive(),
  gender: z.enum(['M', 'F']),
  name: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  aktiv: z.boolean(),
  bemerkungen: z.string(),
});

export const TeamRosterSchema = z.object({
  teamId: z.string().min(1),
  season: z.string().min(1),
  men: z.array(RankedRosterEntrySchema),
  women: z.array(RankedRosterEntrySchema),
  fromOtherTeams: z
    .object({
      men: z.array(RankedRosterEntrySchema),
      women: z.array(RankedRosterEntrySchema),
    })
    .optional(),
});

export const RosterPlayerSchema = z.object({
  id: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  gender: z.enum(['m', 'w']),
  rank: z.number().int().positive().optional(),
});

export const TeamSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().positive(),
  name: z.string().min(1),
  shortName: z.string().min(1),
  badgeCode: z.string().max(8).optional(),
  ageGroup: z.string().max(8).optional(),
  category: TeamCategorySchema,
  isFeatured: z.boolean().optional(),
  season: z.string().min(1),
  division: z.string().min(1),
  staffelCode: z.string().optional(),
  groupCode: z.string().max(20).optional(),
  groupNumber: z.string().max(10).optional(),
  scoringFormat: ScoringFormatSchema,
  defaultVenueId: z.string().min(1),
  roster: z.array(RosterPlayerSchema),
  externalUrl: HttpUrlSchema.optional(),
});

export const SetScoreSchema = z
  .object({
    home: z.number().int().min(0).max(30),
    away: z.number().int().min(0).max(30),
  })
  .refine((score) => validateSetScore(score, 'live').valid, {
    message: 'Ungültiges Badminton-Satzergebnis.',
  });

export const DisciplineOutcomeSchema = z.enum([
  'pending',
  'live',
  'completed',
  'home_walkover_win',
  'away_walkover_win',
  'double_walkover',
  'home_retired',
  'away_retired',
]);

/** Longest note of a discipline, for the input field and for the stored data. */
export const MAX_NOTE_LENGTH = 300;

export const DisciplineMatchSchema = z.object({
  code: DisciplineCodeSchema,
  court: z.number().int().min(1).max(16).optional(),
  homePlayers: z.array(z.string()).max(2),
  awayPlayers: z.array(z.string()).max(2),
  sets: z.array(SetScoreSchema).max(3),
  outcome: DisciplineOutcomeSchema,
  note: z.string().max(MAX_NOTE_LENGTH).optional(),
  updatedAt: z.string().optional(),
});

export const TieStatusSchema = z.enum([
  'scheduled',
  'live',
  'completed',
  'postponed',
  'cancelled',
]);

export const TieSchema = z.object({
  id: z.string().min(1),
  season: z.string().min(1),
  teamId: z.string().min(1),
  category: TeamCategorySchema,
  matchday: z.number().int().positive(),
  scheduledAt: z.string().min(1),
  isHome: z.boolean(),
  homeTeamName: z.string().min(1),
  awayTeamName: z.string().min(1),
  opponentName: z.string().min(1),
  venueId: z.string().min(1),
  venueOverride: VenueSchema.optional(),
  status: TieStatusSchema,
  tieWalkover: z
    .enum(['home_walkover_win', 'away_walkover_win'])
    .nullable()
    .optional(),
  disciplines: z.array(DisciplineMatchSchema).max(8),
  officialHeadlineScore: z
    .object({
      home: z.number().int().min(0).max(8),
      away: z.number().int().min(0).max(8),
    })
    .optional(),
  revision: z.number().int().min(0),
  updatedAt: z.string().min(1),
  lockedByCaptain: z.boolean().optional(),
  guestLineupToken: z.string().min(8).max(64).nullable().optional(),
  guestLineupEnabled: z.boolean().optional(),
  syncSource: z.enum(['seed', 'local', 'firebase', 'github-sync']).optional(),
});

/** Leaves out the invalid items of a list, so that they do not cost the others. */
function listOfValid<T>(item: z.ZodType<T>, maxLength: number) {
  return z
    .array(z.unknown())
    .catch([])
    .transform((list) =>
      list
        .flatMap((raw) => {
          const parsed = item.safeParse(raw);
          return parsed.success ? [parsed.data] : [];
        })
        .slice(0, maxLength),
    );
}

const tieShape = TieSchema.shape;
const disciplineShape = DisciplineMatchSchema.shape;

/**
 * For reading matches: an invalid part is left out and the rest stays. One
 * broken value must not cost a captain all entries of the season.
 */
export const TolerantTieSchema = TieSchema.extend({
  venueOverride: tieShape.venueOverride.catch(undefined),
  status: tieShape.status.catch('scheduled'),
  tieWalkover: tieShape.tieWalkover.catch(null),
  disciplines: listOfValid(
    DisciplineMatchSchema.extend({
      court: disciplineShape.court.catch(undefined),
      homePlayers: listOfValid(z.string(), 2),
      awayPlayers: listOfValid(z.string(), 2),
      sets: listOfValid(SetScoreSchema, 3),
      outcome: disciplineShape.outcome.catch('pending'),
      note: z
        .string()
        .transform((note) => note.slice(0, MAX_NOTE_LENGTH))
        .optional()
        .catch(undefined),
      updatedAt: disciplineShape.updatedAt.catch(undefined),
    }),
    8,
  ),
  officialHeadlineScore: tieShape.officialHeadlineScore.catch(undefined),
  revision: tieShape.revision.catch(0),
  updatedAt: tieShape.updatedAt.catch(new Date(0).toISOString()),
  lockedByCaptain: tieShape.lockedByCaptain.catch(undefined),
  guestLineupToken: tieShape.guestLineupToken.catch(undefined),
  guestLineupEnabled: tieShape.guestLineupEnabled.catch(undefined),
  syncSource: tieShape.syncSource.catch(undefined),
});

export const SeasonCommentsSchema = z.object({
  matchUrl: HttpUrlSchema,
  comments: z.record(
    z.string(),
    z
      .array(
        z.object({
          text: z.string().min(1),
          author: z.string(),
          postedAt: z.string().min(1),
        }),
      )
      .min(1),
  ),
});

export const GuestLineupSchema = z.object({
  tieId: z.string().min(1),
  season: z.string().min(1),
  guestToken: z.string().min(8).max(64).optional(),
  lineup: z.record(z.string(), z.array(z.string().max(60)).max(2)),
  submittedBy: z.string().max(60).optional(),
  updatedAt: z.string().min(1),
});

export const ClubConfigSchema = z.object({
  clubName: z.string().min(1),
  clubFullName: z.string().min(1),
  season: z.string().min(1),
  featuredTeamId: z.string().min(1).nullable().optional(),
  enableYouthCategory: z.boolean(),
  privacy: z.object({
    playerNameMode: z.enum(['full', 'firstNameInitial']),
  }),
  pinAuth: z.object({
    algorithm: z.literal('sha256'),
    salt: z.string().min(1),
    iterations: z.number().int().positive().optional(),
    defaultPinHash: z.string().regex(/^[a-f0-9]{64}$/i),
    teamPinHashes: z
      .record(z.string(), z.string().regex(/^[a-f0-9]{64}$/i))
      .optional(),
    digitsOnly: z.boolean().optional(),
  }),
});

export const SeasonStatusSchema = z.enum(['active', 'archived']);

export const TurnierDeConfigSchema = z.object({
  sourceType: z.enum(['dbv-turnier', 'json', 'csv', 'turnier']),
  tournamentId: z.string().optional(),
  clubId: z.string().optional(),
  sourceUrl: z.string().optional(),
});

export const SeasonManifestEntrySchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z0-9-]+$/),
  label: z.string().min(1),
  shortLabel: z.string().min(1),
  status: SeasonStatusSchema,
  turnierDeConfig: TurnierDeConfigSchema.optional(),
});

export const SeasonManifestArraySchema = z.array(SeasonManifestEntrySchema).min(1);

export const VenueArraySchema = z.array(VenueSchema);
export const HallArraySchema = z.array(HallSchema);
export const TeamArraySchema = z.array(TeamSchema);
export const TieArraySchema = z.array(TieSchema);
export const TeamStandingsArraySchema = z.array(TeamStandingsSchema);
export const TeamRosterArraySchema = z.array(TeamRosterSchema);

export const FeedbackCategorySchema = z.enum([
  'improvement',
  'bug',
  'suggestion',
  'praise',
]);

export const FeedbackStatusSchema = z.enum(['open', 'done', 'archived']);

export const FeedbackEntrySchema = z.object({
  id: z.string().min(1),
  authorName: z.string().trim().min(1, 'Bitte Namen eingeben.').max(60),
  category: FeedbackCategorySchema,
  area: z.string().trim().max(40).optional(),
  message: z
    .string()
    .trim()
    .min(3, 'Bitte mindestens 3 Zeichen schreiben.')
    .max(1200, 'Maximal 1200 Zeichen.'),
  status: FeedbackStatusSchema,
  createdAt: z
    .string()
    .min(1)
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: 'Ungültiger Zeitstempel.',
    }),
  updatedAt: z.string().optional(),
});

export const FeedbackArraySchema = z.array(FeedbackEntrySchema);
