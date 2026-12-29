import {
  ClubConfigSchema,
  HallArraySchema,
  SeasonCommentsSchema,
  SeasonManifestArraySchema,
  TeamArraySchema,
  TeamRosterArraySchema,
  TeamStandingsArraySchema,
  TieArraySchema,
  TolerantTieSchema,
  VenueArraySchema,
} from '../../domain/schemas';
import { mergeEdit, reconcileTie } from '../../domain/tieReconcile';
import type {
  DisciplineCode,
  DisciplineMatch,
  Hall,
  SeasonComments,
  SeasonManifestEntry,
  SeasonStatus,
  Team,
  TeamRoster,
  Tie,
  Venue,
} from '../../types/domain';
import type {
  DataAdapter,
  ImportResult,
  LeagueDataset,
  SyncStatus,
} from '../../types/sync';
import { resolveFetchUrl } from '../../utils/assetUrl';

export const DEFAULT_SEASON_ID = '2026-27';
const LEGACY_OVERRIDES_STORAGE_KEY = 'bvm_zaehl_v1_tie_overrides';

export function getSeasonStorageKey(
  seasonId: string = DEFAULT_SEASON_ID,
): string {
  return `bvm_zaehl_data_${seasonId}`;
}

export const TIE_OVERRIDES_STORAGE_KEY = getSeasonStorageKey(DEFAULT_SEASON_ID);

export const DEFAULT_SEASON_MANIFEST: SeasonManifestEntry[] = [
  {
    id: DEFAULT_SEASON_ID,
    label: 'Saison 2026/27',
    shortLabel: '2026/27',
    status: 'active',
  },
];

// Longer than the 6 seconds of the service worker (DATA_TIMEOUT_MS in sw.js)
const ANSWER_TIMEOUT_MS = 20_000;

async function fetchJsonValidated<T>(
  relativePath: string,
  parser: { parse: (input: unknown) => T },
): Promise<T> {
  let reason = 'keine Verbindung';
  // The limit ends with the first answer: a slow download can take longer
  const request = new AbortController();
  const timer = setTimeout(() => {
    reason = 'der Server antwortet nicht';
    request.abort();
  }, ANSWER_TIMEOUT_MS);
  try {
    const response = await fetch(resolveFetchUrl(relativePath), {
      cache: 'no-cache',
      signal: request.signal,
    });
    clearTimeout(timer);
    reason = `HTTP ${response.status}`;
    if (response.ok) {
      reason = 'die Datei ist unvollständig oder fehlerhaft';
      return parser.parse(await response.json());
    }
  } catch (err) {
    // The technical text is for the console, the page shows the reason
    console.warn(`[data] ${relativePath}:`, err);
  } finally {
    clearTimeout(timer);
  }
  throw new Error(`Konnte ${relativePath} nicht laden (${reason}).`);
}

const fetchOptionalJsonValidated = <T>(
  relativePath: string,
  parser: { parse: (input: unknown) => T },
): Promise<T | null> =>
  fetchJsonValidated(relativePath, parser).catch(() => null);

function loadSeasonFiles(seasonId: string) {
  const folder = `data/${encodeURIComponent(seasonId)}`;
  return Promise.all([
    fetchJsonValidated(`${folder}/venues.json`, VenueArraySchema),
    fetchJsonValidated(`${folder}/teams.json`, TeamArraySchema),
    fetchJsonValidated(`${folder}/ties.json`, TolerantTieSchema.array()),
    fetchOptionalJsonValidated(
      `${folder}/standings.json`,
      TeamStandingsArraySchema,
    ),
    fetchOptionalJsonValidated(`${folder}/rosters.json`, TeamRosterArraySchema),
    fetchOptionalJsonValidated(`${folder}/halls.json`, HallArraySchema),
  ]);
}

/** `null` when a season has no comments or when they are not reachable. */
export function loadSeasonComments(
  seasonId: string,
): Promise<SeasonComments | null> {
  return fetchOptionalJsonValidated(
    `data/${seasonId}/comments.json`,
    SeasonCommentsSchema,
  );
}

/**
 * Entries that the browser could not store, because the storage is full or
 * blocked. They stay on the screen until the page closes.
 */
const notStoredBySeason = new Map<string, Record<string, Tie>>();

/** The entries on this device. An invalid part is left out, the rest stays. */
export function readLocalOverrides(
  seasonId: string = DEFAULT_SEASON_ID,
): Record<string, Tie> {
  const notStored = notStoredBySeason.get(seasonId);
  if (notStored) return { ...notStored };
  try {
    const key = getSeasonStorageKey(seasonId);
    let raw = localStorage.getItem(key);

    // One-time transparent migration from legacy un-namespaced key into 2026-27
    if (!raw && seasonId === DEFAULT_SEASON_ID) {
      const legacyRaw = localStorage.getItem(LEGACY_OVERRIDES_STORAGE_KEY);
      if (legacyRaw) {
        raw = legacyRaw;
        localStorage.setItem(key, legacyRaw);
        localStorage.removeItem(LEGACY_OVERRIDES_STORAGE_KEY);
      }
    }

    const stored: unknown = raw ? JSON.parse(raw) : null;
    if (!stored || typeof stored !== 'object') return {};
    const overrides: Record<string, Tie> = {};
    for (const entry of Object.values(stored)) {
      const parsed = TolerantTieSchema.safeParse(entry);
      if (parsed.success) overrides[parsed.data.id] = parsed.data;
    }
    return overrides;
  } catch {
    // The app also works when the storage is blocked or its text is broken
    return {};
  }
}

/** `false` when the browser could not store the entries (storage full or blocked). */
export function writeLocalOverrides(
  overrides: Record<string, Tie>,
  seasonId: string = DEFAULT_SEASON_ID,
): boolean {
  try {
    const key = getSeasonStorageKey(seasonId);
    if (Object.keys(overrides).length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(overrides));
    }
    notStoredBySeason.delete(seasonId);
    return true;
  } catch {
    notStoredBySeason.set(seasonId, overrides);
    return false;
  }
}

/**
 * Merges baseline seed ties with local overrides (see `reconcileTie` for the
 * rules that decide which version of a match wins).
 */
export function mergeTiesWithOverrides(
  seedTies: Tie[],
  overrides: Record<string, Tie>,
): Tie[] {
  const merged = new Map<string, Tie>();
  for (const seed of seedTies) {
    const override = overrides[seed.id];
    merged.set(seed.id, override ? reconcileTie(seed, override) : seed);
  }

  // Also include custom ties imported locally that don't exist in seed
  for (const [id, override] of Object.entries(overrides)) {
    if (!merged.has(id)) {
      merged.set(id, override);
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) =>
      new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
  );
}

/** The matches of an exported file, or the reason why the file does not work. */
export function readTiesFile(rawJson: string): { ties: Tie[]; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ties: [],
      error: 'Ungültige JSON-Datei: Syntax konnte nicht gelesen werden.',
    };
  }
  const validation = TieArraySchema.safeParse(parsed);
  if (validation.success) return { ties: validation.data };
  const firstIssue = validation.error.issues[0];
  const pathStr = firstIssue?.path.join('.') ?? 'root';
  return {
    ties: [],
    error: `Schema-Fehler (${pathStr}): ${firstIssue?.message ?? 'Ungültige Struktur.'}`,
  };
}

function assertEditableSeason(seasonStatus: SeasonStatus): void {
  if (seasonStatus === 'archived') {
    throw new Error('Archivierte Saisons sind schreibgeschützt.');
  }
}

function deriveRostersFromTeams(teams: Team[]): TeamRoster[] {
  return teams.map((team) => ({
    teamId: team.id,
    season: team.season,
    men: team.roster
      .filter((p) => p.gender === 'm')
      .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
      .map((p, idx) => {
        const localRank = p.rank ?? idx + 1;
        return {
          id: p.id,
          teamNumber: team.number,
          vrlRank: localRank,
          rangCode: `${team.number}-${localRank}`,
          teamLocalRank: localRank,
          rank: localRank,
          gender: 'M' as const,
          name: `${p.firstName} ${p.lastName}`,
          firstName: p.firstName,
          lastName: p.lastName,
          aktiv: true,
          bemerkungen: '',
        };
      }),
    women: team.roster
      .filter((p) => p.gender === 'w')
      .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
      .map((p, idx) => {
        const localRank = p.rank ?? idx + 1;
        return {
          id: p.id,
          teamNumber: team.number,
          vrlRank: localRank,
          rangCode: `${team.number}-${localRank}`,
          teamLocalRank: localRank,
          rank: localRank,
          gender: 'F' as const,
          name: `${p.firstName} ${p.lastName}`,
          firstName: p.firstName,
          lastName: p.lastName,
          aktiv: true,
          bemerkungen: '',
        };
      }),
  }));
}

function mergeVenuesAndHalls(
  venues: Venue[],
  optionalHalls: Hall[] | null,
): Hall[] {
  const byId = new Map<string, Hall>();
  for (const v of venues) {
    byId.set(v.id, { ...v });
  }
  for (const h of optionalHalls ?? []) {
    const base = byId.get(h.id);
    byId.set(h.id, base ? { ...base, ...h } : { ...h });
  }
  return Array.from(byId.values());
}

const versionOf = (tie: Tie) => `${tie.id}|${tie.revision}|${tie.updatedAt}`;

export class LocalStorageAdapter implements DataAdapter {
  readonly mode = 'local' as const;
  private listeners = new Set<(ties: Tie[], status: SyncStatus) => void>();
  private latestSeedBySeason = new Map<string, Tie[]>();
  /** Each state of a match that the page got, to find what a person changed. */
  private versions = new Map<string, Tie>();
  private activeSeasonId: string = DEFAULT_SEASON_ID;
  private cachedSeasons: SeasonManifestEntry[] | null = null;

  async loadSeasons(): Promise<SeasonManifestEntry[]> {
    // After a failed request the next load asks again
    this.cachedSeasons = await fetchOptionalJsonValidated(
      'data/seasons.json',
      SeasonManifestArraySchema,
    );
    return this.cachedSeasons ?? DEFAULT_SEASON_MANIFEST;
  }

  private resolveSeasonEntry(
    seasons: SeasonManifestEntry[],
    requestedId?: string,
  ): SeasonManifestEntry {
    if (requestedId) {
      const found = seasons.find((s) => s.id === requestedId);
      if (found) return found;
      // Without the list nobody knows this season. Another one would be wrong.
      if (!this.cachedSeasons) {
        throw new Error('Konnte data/seasons.json nicht laden.');
      }
    }
    return seasons.find((s) => s.status === 'active') ?? seasons[0]!;
  }

  async loadDataset(seasonId?: string): Promise<LeagueDataset> {
    // All files at the same time: each file that waits for another one costs
    // one more round trip
    const expectedId = seasonId ?? DEFAULT_SEASON_ID;
    const expectedFiles = loadSeasonFiles(expectedId);
    // Nobody waits for these files when the season does not exist
    expectedFiles.catch(() => undefined);
    const [seasons, clubConfig] = await Promise.all([
      this.cachedSeasons ?? this.loadSeasons(),
      fetchJsonValidated('data/club-config.json', ClubConfigSchema),
    ]);
    const season = this.resolveSeasonEntry(seasons, seasonId);
    const targetId = season.id;
    const [rawVenues, teams, seedTies, rawStandings, rawRosters, rawHalls] =
      await (targetId === expectedId
        ? expectedFiles
        : loadSeasonFiles(targetId));

    const halls = mergeVenuesAndHalls(rawVenues, rawHalls);
    const rosters = rawRosters ?? deriveRostersFromTeams(teams);
    const standings = rawStandings ?? [];

    this.activeSeasonId = targetId;
    this.latestSeedBySeason.set(targetId, seedTies);
    return {
      clubConfig,
      seasons,
      season,
      seasonId: targetId,
      venues: halls,
      halls,
      teams,
      ties: seedTies,
      standings,
      rosters,
    };
  }

  subscribeTies(
    seedTies: Tie[],
    onUpdate: (ties: Tie[], status: SyncStatus) => void,
    _onError?: (err: Error) => void,
    seasonId: string = this.activeSeasonId,
    seasonStatus: SeasonStatus = 'active',
  ): () => void {
    this.activeSeasonId = seasonId;
    this.latestSeedBySeason.set(seasonId, seedTies);
    this.listeners.add(onUpdate);
    const sendStored = () => {
      const overrides =
        seasonStatus === 'archived' ? {} : readLocalOverrides(seasonId);
      const hasOverrides = Object.keys(overrides).length > 0;
      onUpdate(
        this.putTogether(seedTies, overrides),
        hasOverrides ? 'saved_local' : 'idle',
      );
    };
    sendStored();

    // The app can be open in two tabs: show what the other tab stored
    const handleOtherTab = (event: StorageEvent) => {
      const isOurs =
        event.key === getSeasonStorageKey(seasonId) || event.key === null;
      if (isOurs) sendStored();
    };
    window.addEventListener('storage', handleOtherTab);
    return () => {
      this.listeners.delete(onUpdate);
      window.removeEventListener('storage', handleOtherTab);
    };
  }

  private emit(status: SyncStatus, seasonId: string): void {
    const seed = this.latestSeedBySeason.get(seasonId) ?? [];
    const ties = this.putTogether(seed, readLocalOverrides(seasonId));
    for (const listener of this.listeners) {
      listener(ties, status);
    }
  }

  private putTogether(seedTies: Tie[], overrides: Record<string, Tie>): Tie[] {
    const ties = mergeTiesWithOverrides(seedTies, overrides);
    for (const tie of ties) this.versions.set(versionOf(tie), tie);
    return ties;
  }

  private findOfficial(tieId: string, seasonId: string): Tie | undefined {
    return this.latestSeedBySeason.get(seasonId)?.find((t) => t.id === tieId);
  }

  /** Stores the entries and shows the result. */
  private store(overrides: Record<string, Tie>, seasonId: string): SyncStatus {
    const status = writeLocalOverrides(overrides, seasonId)
      ? 'saved_local'
      : 'sync_error';
    this.emit(status, seasonId);
    return status;
  }

  async saveTie(
    tie: Tie,
    seasonId: string = this.activeSeasonId,
    seasonStatus: SeasonStatus = 'active',
  ): Promise<{ tie: Tie; status: SyncStatus }> {
    assertEditableSeason(seasonStatus);
    const overrides = readLocalOverrides(seasonId);
    const official = this.findOfficial(tie.id, seasonId);
    const merged = mergeEdit({
      official,
      stored: overrides[tie.id],
      // The page can hold an old state, e.g. after it waited for the network
      before: this.versions.get(versionOf(tie)),
      after: tie,
    });
    const nextTie: Tie = {
      ...merged,
      revision: Math.max(merged.revision, tie.revision) + 1,
      updatedAt: new Date().toISOString(),
      lockedByCaptain: true,
      syncSource: 'local',
    };
    overrides[tie.id] = nextTie;
    const status = this.store(overrides, seasonId);
    return {
      tie: official ? reconcileTie(official, nextTie) : nextTie,
      status,
    };
  }

  async saveDiscipline(
    tie: Tie,
    disciplineCode: DisciplineCode,
    discipline: DisciplineMatch,
    seasonId: string = this.activeSeasonId,
    seasonStatus: SeasonStatus = 'active',
  ): Promise<{ tie: Tie; status: SyncStatus }> {
    assertEditableSeason(seasonStatus);
    const nowIso = new Date().toISOString();
    const updatedDisciplines = tie.disciplines.map((d) =>
      d.code === disciplineCode ? { ...discipline, updatedAt: nowIso } : d,
    );
    const exists = updatedDisciplines.some((d) => d.code === disciplineCode);
    if (!exists) {
      updatedDisciplines.push({ ...discipline, updatedAt: nowIso });
    }
    return this.saveTie(
      {
        ...tie,
        disciplines: updatedDisciplines,
      },
      seasonId,
      seasonStatus,
    );
  }

  exportTiesJson(ties: Tie[]): string {
    return JSON.stringify(ties, null, 2);
  }

  async importTiesJson(
    rawJson: string,
    existingTies: Tie[],
    seasonId: string = this.activeSeasonId,
    seasonStatus: SeasonStatus = 'active',
  ): Promise<{ result: ImportResult; ties: Tie[] }> {
    if (seasonStatus === 'archived') {
      return {
        result: {
          ok: false,
          importedCount: 0,
          skippedCount: 0,
          error: 'Archivierte Saisons sind schreibgeschützt.',
        },
        ties: existingTies,
      };
    }

    const { ties: incomingTies, error } = readTiesFile(rawJson);
    if (error) {
      return {
        result: { ok: false, importedCount: 0, skippedCount: 0, error },
        ties: existingTies,
      };
    }

    const overrides = readLocalOverrides(seasonId);
    let importedCount = 0;
    const skippedCount = 0;

    for (const incoming of incomingTies) {
      // Preserve 100% of validated ties (including scheduled and walkover ties)
      overrides[incoming.id] = {
        ...incoming,
        lockedByCaptain: true,
        syncSource: 'local',
      };
      importedCount++;
    }

    const isStored = this.store(overrides, seasonId) !== 'sync_error';
    const seed = this.latestSeedBySeason.get(seasonId) ?? [];
    const baseline = seed.length > 0 ? seed : existingTies;
    const merged = mergeTiesWithOverrides(baseline, overrides);
    return {
      result: {
        ok: isStored,
        importedCount,
        skippedCount,
        ...(isStored
          ? {}
          : { error: 'Der Speicher dieses Browsers ist voll oder gesperrt.' }),
      },
      ties: merged,
    };
  }

  async resetTie(tieId: string): Promise<SyncStatus> {
    const overrides = readLocalOverrides(this.activeSeasonId);
    delete overrides[tieId];
    return this.store(overrides, this.activeSeasonId);
  }

  async resetLocalOverrides(
    seasonId: string = this.activeSeasonId,
  ): Promise<void> {
    writeLocalOverrides({}, seasonId);
    try {
      const prefix = `bvm_zaehl_guest_lineup_${seasonId}_`;
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage access failures
    }
    this.emit('idle', seasonId);
  }

  getPendingCount(): number {
    return 0;
  }
}
