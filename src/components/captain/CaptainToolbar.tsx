import { useRef, useState, type ChangeEvent } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import '../../design/captain.css';
import { Button } from '../../design/Button';
import { Chips } from '../../design/Choice';
import { SelectField } from '../../design/Field';
import {
  IconChevronDown,
  IconDownload,
  IconShare,
  IconTeams,
} from '../../design/icons';
import { Notice } from '../../design/Notice';
import { summarizeTie } from '../../domain/aggregation';
import { buildIncidentText } from '../../domain/matchReport';
import { formatIsoDateForFilename } from '../../domain/timezone';
import { loadReport, saveReport } from '../../services/report/reportStorage';
import { getDisciplineOrderForTie, type Tie, type TieStatus } from '../../types/domain';
import type { ImportResult } from '../../types/sync';
import { downloadFile } from '../../utils/downloadFile';
import { IconUndo, IconUpload } from './captainIcons';

interface CaptainToolbarProps {
  tie: Tie;
  filledLineupCount?: number;
  guestLinkActive?: boolean;
  guestSubmitted?: boolean;
  onOpenLineupWizard?: () => void;
  onOpenOpponentShare?: () => void;
  onShareLiveLink?: () => void;
  /** Gives back `false` when the entries are still there */
  onResetMatch?: () => Promise<boolean | void>;
  onUpdateTie: (next: Tie) => Promise<void>;
  onExportJson: () => string;
  onImportJson: (raw: string) => Promise<ImportResult>;
  onResetLocal: () => Promise<void>;
}

const STATUS_OPTIONS: readonly { value: TieStatus; label: string }[] = [
  { value: 'scheduled', label: 'Geplant' },
  { value: 'live', label: 'Live' },
  { value: 'completed', label: 'Beendet' },
];

const labelOf = (status: TieStatus) =>
  STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;

/**
 * Captain controls right on the court floor. Status changes with one tap,
 * the most important next action is the largest card, and everything else
 * stays quiet until opened.
 */
export function CaptainToolbar({
  tie,
  filledLineupCount = 0,
  guestLinkActive = false,
  guestSubmitted = false,
  onOpenLineupWizard,
  onOpenOpponentShare,
  onShareLiveLink,
  onResetMatch,
  onUpdateTie,
  onExportJson,
  onImportJson,
  onResetLocal,
}: CaptainToolbarProps) {
  const { adapterMode, pendingCount, teamsById } = useLeagueData();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [report, setReport] = useState(() => loadReport(tie.id));

  const team = teamsById.get(tie.teamId);
  const summary = summarizeTie(tie);
  const totalMatches = getDisciplineOrderForTie(tie, team?.scoringFormat).length;
  const isReportSigned = report.signed !== null;
  const remarksValue =
    report.signed?.content.incidents ??
    buildIncidentText(tie, team, report.details);

  // The app never hides a result or a cancellation of turnier.de
  const isFixedByLeague =
    tie.syncSource === 'github-sync' &&
    (tie.status === 'completed' || tie.status === 'cancelled');

  const refuseChange = () =>
    setMessage({
      type: 'err',
      text: 'Status und Wertung kommen von turnier.de. Sie lassen sich hier nicht ändern.',
    });

  const openMore = () => {
    setShowAdvanced((prev) => {
      if (!prev) setReport(loadReport(tie.id));
      return !prev;
    });
  };

  const handleStatusChange = async (nextStatus: TieStatus) => {
    if (nextStatus === tie.status) return;
    setConfirmComplete(false);
    if (isFixedByLeague) {
      refuseChange();
      return;
    }
    if (
      nextStatus === 'completed' &&
      !tie.tieWalkover &&
      summary.decidedDisciplines < totalMatches
    ) {
      setConfirmComplete(true);
      return;
    }
    await onUpdateTie({ ...tie, status: nextStatus });
    setMessage({ type: 'ok', text: `Status auf „${labelOf(nextStatus)}“ gesetzt.` });
  };

  const handleTieWalkover = async (
    value: 'none' | 'home_walkover_win' | 'away_walkover_win',
  ) => {
    if (isFixedByLeague) {
      refuseChange();
      return;
    }
    if (value === 'none') {
      const regular: Tie = { ...tie, tieWalkover: null };
      const hasStarted = tie.disciplines.some(
        (d) => d.sets.length > 0 || d.outcome !== 'pending',
      );
      // "Kampflos" had set "Beendet". Without it the results say how far the match is.
      const status: TieStatus =
        tie.officialHeadlineScore ||
        summarizeTie(regular).decidedDisciplines === totalMatches
          ? 'completed'
          : hasStarted
            ? 'live'
            : 'scheduled';
      await onUpdateTie({ ...regular, status });
      setMessage({
        type: 'ok',
        text: `„Kampflos“ zurückgenommen. Der Status ist jetzt „${labelOf(status)}“.`,
      });
    } else {
      await onUpdateTie({
        ...tie,
        tieWalkover: value,
        status: 'completed',
      });
      setMessage({
        type: 'ok',
        text:
          value === 'home_walkover_win'
            ? `Gesamtspiel kampflos für ${tie.homeTeamName} (${totalMatches}:0) gewertet.`
            : `Gesamtspiel kampflos für ${tie.awayTeamName} (0:${totalMatches}) gewertet.`,
      });
    }
  };

  const handleRemarksChange = (value: string) => {
    const latest = loadReport(tie.id);
    if (latest.signed !== null) {
      setReport(latest);
      return;
    }
    const next = {
      ...latest,
      details: {
        ...latest.details,
        incidents: value,
        knownIncidents: buildIncidentText(tie, team),
      },
    };
    setReport(next);
    const saved = saveReport(tie.id, next);
    setMessage(
      saved
        ? { type: 'ok', text: 'Bemerkung gespeichert.' }
        : { type: 'err', text: 'Dieser Browser speichert keine Bemerkungen.' },
    );
  };

  const handleExport = () => {
    downloadFile(
      new Blob([onExportJson()], { type: 'application/json' }),
      `ties_${formatIsoDateForFilename(new Date().toISOString())}.json`,
    );
    setMessage({ type: 'ok', text: 'JSON-Backup: Download gestartet.' });
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const result = await onImportJson(text);
    if (result.ok) {
      setMessage({
        type: 'ok',
        text: `${result.importedCount} Begegnungen geladen (${result.skippedCount} übersprungen).`,
      });
    } else {
      setMessage({ type: 'err', text: result.error ?? 'Backup konnte nicht geladen werden.' });
    }
  };

  const handleResetMatch = async () => {
    if (!onResetMatch) return;
    const isOnline = adapterMode === 'firebase';
    const ok = window.confirm(
      `Alle Eingaben zu dieser Begegnung${isOnline ? ' auf allen Geräten' : ''} löschen? Spielstände, Namen, Gegner-Link und Unterschriften werden entfernt. Danach gilt wieder der Stand von turnier.de.`,
    );
    if (!ok) return;
    if ((await onResetMatch()) !== false) {
      setReport(loadReport(tie.id));
      setMessage({
        type: 'ok',
        text: 'Eingaben gelöscht. Es gilt wieder der Stand von turnier.de.',
      });
    } else {
      setMessage({
        type: 'err',
        text: `Zurücksetzen nicht möglich. Die Eingaben sind noch da.${isOnline ? ' Bitte die Team-PIN prüfen.' : ''}`,
      });
    }
  };

  const handleResetLocal = async () => {
    const unsent =
      pendingCount > 0
        ? ` Achtung: Noch nicht gesendete Eingaben gehen dabei verloren (Anzahl: ${pendingCount}).`
        : '';
    const promptText =
      adapterMode === 'firebase'
        ? `Nur den lokalen Browser-Cache leeren? Cloud-Spielstände bleiben erhalten und werden neu geladen.${unsent}`
        : 'Achtung (Lokal-Modus): Alle lokal gespeicherten Spielstände und Gegner-Aufstellungen in diesem Browser werden unwiderruflich gelöscht. Vorher bei Bedarf mit „Backup speichern“ sichern. Fortfahren?';
    const ok = window.confirm(promptText);
    if (!ok) return;
    await onResetLocal();
    setMessage({
      type: 'ok',
      text:
        adapterMode === 'firebase'
          ? 'Browser-Cache geleert.'
          : 'Lokale Änderungen gelöscht.',
    });
  };

  // Decide the single most important next action for this match state
  const primaryAction: 'lineup' | 'go-live' | 'finish' | null = (() => {
    if (tie.tieWalkover || tie.status === 'completed' || tie.status === 'cancelled') {
      return null;
    }
    if (tie.status === 'scheduled') {
      if (filledLineupCount < totalMatches && onOpenLineupWizard) return 'lineup';
      return 'go-live';
    }
    if (tie.status === 'live') {
      if (summary.decidedDisciplines === totalMatches) return 'finish';
      if (filledLineupCount < totalMatches && onOpenLineupWizard) return 'lineup';
    }
    return null;
  })();

  const guestButtonText = guestLinkActive
    ? guestSubmitted
      ? 'Gegner-Link (gesendet)'
      : 'Gegner-Link (aktiv)'
    : 'Link für Gegner';

  const lineupLabel = 'Aufstellung';
  const lineupCountText = `${filledLineupCount} von ${totalMatches}`;

  return (
    <section className="captain-bar" aria-label="Kapitän-Steuerung">
      <div className="captain-bar__head">
        <h2 className="t-h2">Kapitän</h2>
        <Chips
          label="Status des Spiels"
          className="captain-bar__status"
          options={STATUS_OPTIONS}
          value={
            STATUS_OPTIONS.some((o) => o.value === tie.status) ? tie.status : 'scheduled'
          }
          onChange={(next) => void handleStatusChange(next)}
        />
      </div>

      <div className="captain-bar__primary">
        {primaryAction === 'lineup' && onOpenLineupWizard && (
          <Button
            kind="card"
            icon={<IconTeams />}
            className="captain-bar__main"
            onClick={onOpenLineupWizard}
          >
            <span>{lineupLabel}</span>
            <span className="captain-bar__count">{lineupCountText}</span>
          </Button>
        )}

        {primaryAction === 'go-live' && (
          <Button
            kind="card"
            className="captain-bar__main"
            onClick={() => void handleStatusChange('live')}
          >
            <span>Spiel auf Live schalten</span>
            <span className="captain-bar__count">Alle {totalMatches} aufgestellt</span>
          </Button>
        )}

        {primaryAction === 'finish' && (
          <Button
            kind="card"
            className="captain-bar__main"
            onClick={() => void handleStatusChange('completed')}
          >
            <span>Spiel als beendet speichern</span>
            <span className="captain-bar__count">
              {summary.decidedDisciplines} von {totalMatches}
            </span>
          </Button>
        )}

        <div className="captain-bar__secondary">
          {primaryAction !== 'lineup' && onOpenLineupWizard && (
            <Button kind="line" icon={<IconTeams />} onClick={onOpenLineupWizard}>
              {lineupLabel} ({filledLineupCount}/{totalMatches})
            </Button>
          )}

          {onOpenOpponentShare && (
            <Button kind="line" onClick={onOpenOpponentShare}>
              {guestButtonText}
            </Button>
          )}

          {onShareLiveLink && (
            <Button kind="line" icon={<IconShare />} onClick={onShareLiveLink}>
              Zuschauer-Link
            </Button>
          )}
        </div>
      </div>

      {confirmComplete && (
        <div role="alert">
          <Notice kind="error" title="Noch nicht alle Spiele entschieden">
            <p>
              Erst {summary.decidedDisciplines} von {totalMatches} Spielen sind entschieden.
              Trotzdem als beendet markieren?
            </p>
            <div className="captain-bar__confirm-actions">
              <Button
                onClick={async () => {
                  setConfirmComplete(false);
                  await onUpdateTie({ ...tie, status: 'completed' });
                  setMessage({ type: 'ok', text: 'Status auf „Beendet“ gesetzt.' });
                }}
              >
                Ja, als beendet markieren
              </Button>
              <Button kind="line" onClick={() => setConfirmComplete(false)}>
                Abbrechen
              </Button>
            </div>
          </Notice>
        </div>
      )}

      <div className="captain-bar__more">
        <button
          type="button"
          className="captain-bar__toggle"
          aria-expanded={showAdvanced}
          onClick={openMore}
        >
          <span>
            Weitere Optionen (Backup / Kampflos)
            {tie.tieWalkover ? ' · Kampflos aktiv' : ''}
          </span>
          <IconChevronDown />
        </button>

        {showAdvanced && (
          <div className="captain-bar__panel">
            <SelectField
              id="tie-walkover-select"
              label="Gesamtspiel ohne Kampf"
              value={tie.tieWalkover ?? 'none'}
              onChange={(e) =>
                void handleTieWalkover(
                  e.target.value as 'none' | 'home_walkover_win' | 'away_walkover_win',
                )
              }
            >
              <option value="none">Regulär gespielt</option>
              <option value="home_walkover_win">
                Kampflos für {tie.homeTeamName} ({totalMatches}:0)
              </option>
              <option value="away_walkover_win">
                Kampflos für {tie.awayTeamName} (0:{totalMatches})
              </option>
            </SelectField>

            <div className="field">
              <label htmlFor="captain-tie-remarks" className="field__label">
                Bemerkungen zum Spielbericht
              </label>
              <textarea
                id="captain-tie-remarks"
                className="field__control captain-bar__textarea"
                rows={3}
                disabled={isReportSigned}
                placeholder="z. B. später Beginn, Aufgabe, Hallenproblem"
                value={remarksValue}
                onChange={(e) => handleRemarksChange(e.target.value)}
              />
              <p className="field__hint">
                {isReportSigned
                  ? 'Der Spielbericht ist schon unterschrieben. Zum Ändern dort erst die Unterschriften löschen.'
                  : 'Steht im Spielbericht unter „Besondere Vorkommnisse“.'}
              </p>
            </div>

            <div className="captain-bar__row">
              <Button kind="line" icon={<IconDownload />} onClick={handleExport}>
                Backup speichern
              </Button>
              <Button
                kind="line"
                icon={<IconUpload />}
                onClick={() => fileInputRef.current?.click()}
              >
                Backup laden
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="visually-hidden"
                aria-label="JSON-Backup auswählen"
                onChange={(e) => void handleImportFile(e)}
              />
            </div>

            <div className="captain-bar__row">
              {onResetMatch && (
                <Button
                  kind="line"
                  icon={<IconUndo />}
                  onClick={() => void handleResetMatch()}
                >
                  Begegnung zurücksetzen
                </Button>
              )}
              <Button kind="line" onClick={() => void handleResetLocal()}>
                {adapterMode === 'firebase'
                  ? 'Browser-Cache leeren'
                  : 'Lokale Daten löschen'}
              </Button>
            </div>
          </div>
        )}
      </div>

      {message && (
        <div role="status" aria-live="polite">
          {message.type === 'err' ? (
            <Notice kind="error" title={message.text} />
          ) : (
            <p className="captain-bar__status-msg">{message.text}</p>
          )}
        </div>
      )}
    </section>
  );
}
