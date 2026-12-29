import type {
  ClubConfig,
  DisciplineCode,
  DisciplineMatch,
  Hall,
  SeasonManifestEntry,
  SeasonStatus,
  Team,
  TeamRoster,
  TeamStandings,
  Tie,
} from './domain';

export type AdapterMode = 'local' | 'firebase';

export type SyncStatus =
  | 'idle'
  | 'saved_local'
  | 'offline_queued'
  | 'synced_live'
  | 'sync_error';

export interface LeagueDataset {
  clubConfig: ClubConfig;
  seasons: SeasonManifestEntry[];
  season: SeasonManifestEntry;
  seasonId: string;
  venues: Hall[];
  halls: Hall[];
  teams: Team[];
  /** The official matches, without the entries of a captain. */
  ties: Tie[];
  standings: TeamStandings[];
  rosters: TeamRoster[];
}

export interface ImportResult {
  ok: boolean;
  importedCount: number;
  skippedCount: number;
  error?: string;
}

export interface DataAdapter {
  readonly mode: AdapterMode;
  loadSeasons(): Promise<SeasonManifestEntry[]>;
  loadDataset(seasonId?: string): Promise<LeagueDataset>;
  /**
   * Takes the official matches and sends them with the entries of the captains:
   * the first time at once, and again after each change.
   */
  subscribeTies(
    seedTies: Tie[],
    onUpdate: (ties: Tie[], status: SyncStatus) => void,
    onError?: (err: Error) => void,
    seasonId?: string,
    seasonStatus?: SeasonStatus,
  ): () => void;
  saveTie(
    tie: Tie,
    seasonId?: string,
    seasonStatus?: SeasonStatus,
  ): Promise<{ tie: Tie; status: SyncStatus }>;
  saveDiscipline(
    tie: Tie,
    disciplineCode: DisciplineCode,
    discipline: DisciplineMatch,
    seasonId?: string,
    seasonStatus?: SeasonStatus,
  ): Promise<{ tie: Tie; status: SyncStatus }>;
  exportTiesJson(ties: Tie[]): string;
  importTiesJson(
    rawJson: string,
    existingTies: Tie[],
    seasonId?: string,
    seasonStatus?: SeasonStatus,
  ): Promise<{
    result: ImportResult;
    ties: Tie[];
  }>;
  /**
   * Removes the own entry of one match in the open season, so that the official
   * state shows again. 'sync_error' means that the entry is still there.
   */
  resetTie(tieId: string): Promise<SyncStatus>;
  resetLocalOverrides(seasonId?: string): Promise<void>;
  getPendingCount(seasonId?: string): number;
}
