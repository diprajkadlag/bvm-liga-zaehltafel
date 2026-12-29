/**
 * Listens to the matches of one season in the database.
 *
 * Each match that the database sends costs one read, and the free plan ends at
 * 50,000 reads on one day. So a device reads all matches only at the first start
 * and after a longer break. Then it reads only what changed since the last time.
 */
import type { QuerySnapshot, Timestamp } from 'firebase/firestore';
import { getFirestoreClient, type FirebaseConfigEnv } from './firestoreClient';
import type { ReadMark } from './liveCopy';
import { parseLiveDoc, type LiveDoc } from './liveDoc';

const COMPLETE_READ_AFTER_MS = 7 * 24 * 60 * 60_000;
/** The server can finish two entries in another order than it started them. */
const OVERLAP_SECONDS = 10;
const FIRST_RESTART_MS = 30_000;
const LAST_RESTART_MS = 15 * 60_000;

export interface ReadResult {
  docs: LiveDoc[];
  deletedIds: string[];
  /** `docs` are all matches of the database. */
  isComplete: boolean;
  /** The answer comes from the server, so the device has a connection. */
  isFromServer: boolean;
  mark?: ReadMark;
}

export class LiveReader {
  private unsubscribe: (() => void) | undefined;
  private restartTimer: ReturnType<typeof setTimeout> | undefined;
  private restartMs = FIRST_RESTART_MS;
  /** Counts the starts. An answer to an older start does not count. */
  private run = 0;
  private completeReadAt = 0;

  constructor(
    private readonly config: FirebaseConfigEnv,
    private readonly seasonId: string,
    public mark: ReadMark | undefined,
    private readonly onRead: (result: ReadResult) => void,
    private readonly onEnd: (err: Error) => void,
  ) {}

  /** Starts when the reader does not run, e.g. after an error. */
  async start(): Promise<void> {
    if (this.unsubscribe) return;
    clearTimeout(this.restartTimer);
    this.run += 1;
    const { run, mark, seasonId } = this;
    const isCurrent = () => run === this.run;
    const readsAll =
      !mark ||
      Math.abs(Date.now() - mark.completeReadAt) > COMPLETE_READ_AFTER_MS;
    let hasServerState = false;

    try {
      const { db, fs } = await getFirestoreClient(this.config);
      if (!isCurrent()) return;
      const all = fs.collection(db, 'seasons', seasonId, 'ties');
      this.unsubscribe = fs.onSnapshot(
        readsAll
          ? all
          : fs.query(
              all,
              fs.where(
                'savedAt',
                '>=',
                new fs.Timestamp(
                  mark.seconds - OVERLAP_SECONDS,
                  mark.nanoseconds,
                ),
              ),
            ),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (!isCurrent()) return;
          const isFirst = !hasServerState && !snapshot.metadata.fromCache;
          hasServerState ||= isFirst;
          this.read(snapshot, isFirst, readsAll);
        },
        (err) => isCurrent() && this.end(err),
      );
    } catch (err) {
      if (isCurrent()) this.end(err);
    }
  }

  stop(): void {
    clearTimeout(this.restartTimer);
    this.run += 1;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  /** After an error the database sends nothing more, so the reader starts again. */
  private end(err: unknown): void {
    this.stop();
    this.restartTimer = setTimeout(() => void this.start(), this.restartMs);
    this.restartMs = Math.min(this.restartMs * 2, LAST_RESTART_MS);
    this.onEnd(err instanceof Error ? err : new Error(String(err)));
  }

  private read(
    snapshot: QuerySnapshot,
    isFirst: boolean,
    readsAll: boolean,
  ): void {
    const isFromServer = !snapshot.metadata.fromCache;
    if (isFirst) {
      this.restartMs = FIRST_RESTART_MS;
      if (readsAll) {
        this.completeReadAt = Date.now();
        this.mark = undefined;
      } else if (!snapshot.docs.some((doc) => doc.id === this.mark?.tieId)) {
        // The last known match is gone, so somebody emptied the database
        this.mark = undefined;
        this.stop();
        void this.start();
        return;
      }
    }

    const changed = isFirst
      ? snapshot.docs
      : snapshot
          .docChanges()
          .filter((change) => change.type !== 'removed')
          .map((change) => change.doc);
    const docs: LiveDoc[] = [];
    for (const doc of changed) {
      const parsed = parseLiveDoc(doc.data());
      if (parsed) docs.push(parsed);
      else console.warn('[firebase] Dokument nicht lesbar:', doc.id);
      if (isFromServer) this.moveMark(doc.id, doc.get('savedAt'));
    }
    this.onRead({
      docs,
      deletedIds: snapshot
        .docChanges()
        .filter((change) => change.type === 'removed')
        .map((change) => change.doc.id),
      isComplete: isFirst && readsAll,
      isFromServer,
      mark: this.mark,
    });
  }

  /** Matches of the first version have no server time. They do not move the mark. */
  private moveMark(tieId: string, savedAt: Timestamp | undefined): void {
    if (!savedAt) return;
    const { seconds, nanoseconds } = savedAt;
    const { mark } = this;
    const isLater =
      !mark ||
      seconds > mark.seconds ||
      (seconds === mark.seconds && nanoseconds > mark.nanoseconds);
    if (isLater) {
      const completeReadAt = mark?.completeReadAt ?? this.completeReadAt;
      this.mark = { seconds, nanoseconds, tieId, completeReadAt };
    }
  }
}
