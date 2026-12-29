import { Button } from '../../design/Button';
import { Notice } from '../../design/Notice';
import type { AdapterMode } from '../../types/sync';
import type { LineupValidationResult } from '../../utils/lineupRules';

interface CaptainHintsProps {
  /** All games are decided: the report can be signed, signed, or changed after signing */
  report: 'open' | 'signed' | 'changed' | null;
  onOpenReport: () => void;
  /** Storage or cloud database did not accept the last entry */
  isRejected: boolean;
  adapterMode: AdapterMode;
  onEnterPin: () => void;
  /** Points are there, but the match is still "Geplant" */
  isStillPlanned: boolean;
  onGoLive: () => void;
  lineup: LineupValidationResult | null;
  /** Only when auto-sorting actually changes the lineup */
  onSortLineup?: () => void;
}

/** What a captain has to do next. Each hint has at most one button. */
export function CaptainHints({
  report,
  onOpenReport,
  isRejected,
  adapterMode,
  onEnterPin,
  isStillPlanned,
  onGoLive,
  lineup,
  onSortLineup,
}: CaptainHintsProps) {
  const issues = lineup ? [...lineup.errors, ...lineup.warnings] : [];
  if (!report && !isRejected && !isStillPlanned && issues.length === 0) return null;

  return (
    <div className="captain-hints">
      {isRejected && (
        <div role="alert">
          {adapterMode === 'local' ? (
            <Notice kind="error" title="Nicht gespeichert:">
              <p>
                Der Speicher dieses Browsers ist voll oder gesperrt. Die
                Einträge gehen verloren, wenn die Seite geschlossen wird.
              </p>
            </Notice>
          ) : (
            <Notice kind="error" title="Noch nicht gesendet:">
              <p>
                Die Einträge bleiben auf diesem Gerät gespeichert. Sie werden
                automatisch gesendet, sobald die richtige Team-PIN eingegeben
                ist.
              </p>
              <Button className="mt-3" onClick={onEnterPin}>
                PIN neu eingeben
              </Button>
            </Notice>
          )}
        </div>
      )}
      {report && (
        <div role="status">
          <Notice
            kind={report === 'changed' ? 'error' : 'ok'}
            title={
              report === 'signed'
                ? 'Spielbericht unterschrieben.'
                : report === 'changed'
                  ? 'Nach der Unterschrift geändert.'
                  : 'Alle Ergebnisse sind da.'
            }
          >
            <p>
              {report === 'signed'
                ? 'Das PDF kann jetzt gespeichert oder geteilt werden.'
                : report === 'changed'
                  ? 'Der unterschriebene Spielbericht hat noch die alten Daten. Bitte prüfen und neu unterschreiben.'
                  : 'Jetzt den Spielbericht prüfen, beide Mannschaftsführer unterschreiben lassen und als PDF speichern.'}
            </p>
            <Button className="mt-3" onClick={onOpenReport}>
              Zum Spielbericht
            </Button>
          </Notice>
        </div>
      )}
      {isStillPlanned && (
        <div role="status">
          <Notice title="Das Spiel steht noch auf „Geplant“">
            <p>
              Ergebnisse eingetragen, aber Status ist noch{' '}
              <strong>„Geplant“</strong> — auf <strong>„Live“</strong>{' '}
              schalten, damit die Begegnung im Live-Tab erscheint.
            </p>
            <Button className="mt-3" onClick={onGoLive}>
              Auf Live schalten
            </Button>
          </Notice>
        </div>
      )}
      {issues.length > 0 && (
        <div role="alert">
          <Notice
            kind={lineup && lineup.errors.length > 0 ? 'error' : 'info'}
            title={
              lineup && lineup.errors.length > 0
                ? `BLV-NRW-Hinweis: ${lineup.errors.length} Aufstellungsfehler`
                : 'BLV-NRW-Hinweis zur Aufstellung'
            }
          >
            <ul className="grid gap-1.5">
              {issues.map((issue, i) => (
                <li
                  key={`${issue.code}-${i}`}
                  className={issue.severity === 'error' ? 'font-semibold' : undefined}
                >
                  {issue.message}
                </li>
              ))}
            </ul>
            {onSortLineup && (
              <Button className="mt-3" onClick={onSortLineup}>
                Auto-Sortieren
              </Button>
            )}
          </Notice>
        </div>
      )}
    </div>
  );
}
