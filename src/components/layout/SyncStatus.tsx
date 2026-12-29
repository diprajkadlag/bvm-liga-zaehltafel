import type { AdapterMode, SyncStatus as Status } from '../../types/sync';

interface SyncText {
  /** Fits beside the preview line on a phone */
  short: string;
  /** For wide screens */
  long: string;
  /** A captain must see this also on a small phone */
  important: boolean;
}

export function getSyncText(
  status: Status,
  adapterMode: AdapterMode,
  pendingCount: number,
): SyncText {
  switch (status) {
    case 'offline_queued':
      return {
        short: pendingCount > 0 ? `Offline: ${pendingCount} offen` : 'Offline',
        long:
          pendingCount > 0
            ? `Offline: ${pendingCount} ${pendingCount === 1 ? 'Eingabe wartet' : 'Eingaben warten'} auf das Internet`
            : 'Offline: Eingaben warten auf das Internet',
        important: true,
      };
    case 'sync_error':
      return {
        short: 'Nicht übertragen',
        long: 'Nicht übertragen: Prüfe die Internetverbindung',
        important: true,
      };
    case 'synced_live':
      return {
        short: 'Gespeichert',
        long: 'Für alle gespeichert',
        important: true,
      };
    case 'saved_local':
      return {
        short: 'Gespeichert',
        long: 'Auf diesem Gerät gespeichert',
        important: true,
      };
    default:
      return {
        short: '',
        long:
          adapterMode === 'firebase'
            ? 'Mit dem Verein verbunden'
            : 'Eingaben bleiben auf diesem Gerät',
        important: false,
      };
  }
}

/** One short line: what happened to the last entry of a captain. */
export function SyncStatus({
  status,
  adapterMode,
  pendingCount,
}: {
  status: Status;
  adapterMode: AdapterMode;
  pendingCount: number;
}) {
  const { short, long, important } = getSyncText(status, adapterMode, pendingCount);
  return (
    <span
      role="status"
      className={important ? 'font-semibold text-on-mat' : 'max-sm:hidden'}
    >
      <span className="sm:hidden">{short}</span>
      <span className="max-sm:hidden">{long}</span>
    </span>
  );
}
