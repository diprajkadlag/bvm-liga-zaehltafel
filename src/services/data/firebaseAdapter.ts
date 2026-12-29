import type {
  DisciplineCode,
  DisciplineMatch,
  SeasonManifestEntry,
  SeasonStatus,
  Tie,
} from '../../types/domain';
import type {
  DataAdapter,
  ImportResult,
  LeagueDataset,
  SyncStatus,
} from '../../types/sync';
import type { FirebaseConfigEnv } from './firestoreClient';
import { LiveSeason } from './liveSeason';
import {
  DEFAULT_SEASON_ID,
  LocalStorageAdapter,
  readTiesFile,
} from './localAdapter';
import { countWaitingSaves } from './offlineQueue';

export { getFirebaseEnvConfig, stripUndefined } from './firestoreClient';

const ARCHIVE_ERROR = 'Archivierte Saisons sind schreibgeschützt.';

function assertEditableSeason(seasonStatus: SeasonStatus): void {
  if (seasonStatus === 'archived') throw new Error(ARCHIVE_ERROR);
}

/**
 * Lazy-loaded Firestore Spark Free Tier adapter namespaced per season:
 *   `seasons/{seasonId}/ties/{tieId}`
 *
 * `LiveSeason` does the work for one season. `firebase/app` and
 * `firebase/firestore` are dynamically imported, so the local mode pays 0 KB for
 * them.
 */
export class FirebaseFirestoreAdapter implements DataAdapter {
  readonly mode = 'firebase' as const;
  private readonly fallbackLocal = new LocalStorageAdapter();
  private readonly seasons = new Map<string, LiveSeason>();
  /** What the scorer sent last for a discipline, as long as this save is open. */
  private readonly openSaves = new Map<string, DisciplineMatch>();
  private activeSeasonId: string = DEFAULT_SEASON_ID;

  constructor(private readonly config: FirebaseConfigEnv) {}

  private getSeason(seasonId: string): LiveSeason {
    const season =
      this.seasons.get(seasonId) ?? new LiveSeason(this.config, seasonId);
    this.seasons.set(seasonId, season);
    return season;
  }

  async loadSeasons(): Promise<SeasonManifestEntry[]> {
    return this.fallbackLocal.loadSeasons();
  }

  async loadDataset(seasonId?: string): Promise<LeagueDataset> {
    const dataset = await this.fallbackLocal.loadDataset(seasonId);
    this.activeSeasonId = dataset.seasonId;
    return dataset;
  }

  subscribeTies(
    seedTies: Tie[],
    onUpdate: (ties: Tie[], status: SyncStatus) => void,
    onError?: (err: Error) => void,
    seasonId: string = this.activeSeasonId,
    seasonStatus: SeasonStatus = 'active',
  ): () => void {
    this.activeSeasonId = seasonId;
    return this.getSeason(seasonId).open(
      seedTies,
      seasonStatus === 'archived',
      onUpdate,
      onError,
    );
  }

  async saveTie(
    tie: Tie,
    seasonId: string = this.activeSeasonId,
    seasonStatus: SeasonStatus = 'active',
  ): Promise<{ tie: Tie; status: SyncStatus }> {
    assertEditableSeason(seasonStatus);
    return this.getSeason(seasonId).save(tie);
  }

  async saveDiscipline(
    tie: Tie,
    disciplineCode: DisciplineCode,
    discipline: DisciplineMatch,
    seasonId: string = this.activeSeasonId,
    seasonStatus: SeasonStatus = 'active',
  ): Promise<{ tie: Tie; status: SyncStatus }> {
    assertEditableSeason(seasonStatus);
    const season = this.getSeason(seasonId);
    const withDiscipline = (base: Tie, next: DisciplineMatch): Tie => ({
      ...base,
      disciplines: [
        ...base.disciplines.filter((d) => d.code !== disciplineCode),
        next,
      ],
    });

    // The scorer takes no change of another phone while its own save is open. So
    // the next save starts from the last one, not from the match on the screen.
    const key = `${tie.id} ${disciplineCode}`;
    const openSave = this.openSaves.get(key);
    const version = season.findVersion(tie);
    this.openSaves.set(key, discipline);
    try {
      return await season.save(withDiscipline(tie, discipline), {
        before: version && openSave ? withDiscipline(version, openSave) : version,
        canWait: true,
      });
    } finally {
      if (this.openSaves.get(key) === discipline) this.openSaves.delete(key);
    }
  }

  exportTiesJson(ties: Tie[]): string {
    return this.fallbackLocal.exportTiesJson(ties);
  }

  async importTiesJson(
    rawJson: string,
    existingTies: Tie[],
    seasonId: string = this.activeSeasonId,
    seasonStatus: SeasonStatus = 'active',
  ): Promise<{ result: ImportResult; ties: Tie[] }> {
    const { ties, error } =
      seasonStatus === 'archived'
        ? { ties: [], error: ARCHIVE_ERROR }
        : readTiesFile(rawJson);
    if (error) {
      return {
        result: { ok: false, importedCount: 0, skippedCount: 0, error },
        ties: existingTies,
      };
    }
    const season = this.getSeason(seasonId);
    const importedCount = await season.import(ties);
    return {
      result: {
        ok: true,
        importedCount,
        skippedCount: ties.length - importedCount,
      },
      ties: season.getTies(),
    };
  }

  async resetTie(tieId: string): Promise<SyncStatus> {
    return this.getSeason(this.activeSeasonId).reset(tieId);
  }

  async resetLocalOverrides(
    seasonId: string = this.activeSeasonId,
  ): Promise<void> {
    await this.fallbackLocal.resetLocalOverrides(seasonId);
    this.getSeason(seasonId).clear();
  }

  getPendingCount(seasonId: string = this.activeSeasonId): number {
    return countWaitingSaves(seasonId);
  }
}
