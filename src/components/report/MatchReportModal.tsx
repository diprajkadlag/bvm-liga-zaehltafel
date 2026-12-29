import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, IconButton } from '../../design/Button';
import { Field } from '../../design/Field';
import {
  IconAlert,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconDownload,
  IconShare,
} from '../../design/icons';
import { NumberCard } from '../../design/NumberCard';
import '../../design/report.css';
import {
  buildIncidentText,
  buildReportContent,
  fingerprintReport,
  isSameReport,
  listMissingFields,
  reportLabel,
  type ProtestSlot,
  type ReportDetails,
  type ReportSlot,
  type SignatureSlot,
} from '../../domain/matchReport';
import { formatGermanTimestamp } from '../../domain/timezone';
import { useDialogA11y } from '../../design/useDialogA11y';
import { createReportFile } from '../../services/report/createReportFile';
import {
  loadReport,
  reportStorageKey,
  saveReport,
  type StoredReport,
} from '../../services/report/reportStorage';
import type { Team, TeamRoster, Tie, Venue } from '../../types/domain';
import { downloadFile } from '../../utils/downloadFile';
import type { InkSignature } from './ink';
import { IconPen, IconTrash } from './reportIcons';
import { SignaturePreview } from './SignaturePreview';
import { SignatureScreen } from './SignatureScreen';

interface MatchReportModalProps {
  tie: Tie;
  team?: Team;
  venue?: Venue;
  rostersByTeamId: Map<string, TeamRoster>;
  onClose: () => void;
}

const isProtestSlot = (slot: SignatureSlot): slot is ProtestSlot =>
  slot === 'protestHome' || slot === 'protestAway';

function removeKey<K extends string, V>(
  record: Partial<Record<K, V>>,
  key: K,
): Partial<Record<K, V>> {
  const rest = { ...record };
  delete rest[key];
  return rest;
}

/** `true` when this device can hand a PDF to WhatsApp, e-mail and other apps */
function canShareFiles(): boolean {
  const probe = new File([''], 'x.pdf', { type: 'application/pdf' });
  return Boolean(navigator.canShare?.({ files: [probe] }));
}

type NextAction =
  | 'accept-changes'
  | 'check'
  | 'home'
  | 'away'
  | 'protestHome'
  | 'protestAway'
  | 'pdf';

/**
 * Match report for the captain: check remarks and result, let both captains
 * sign on this device, then save or share the official form as a PDF.
 * The next action is always the largest button.
 */
export function MatchReportModal({
  tie,
  team,
  venue,
  rostersByTeamId,
  onClose,
}: MatchReportModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState(() => loadReport(tie.id));
  const [checked, setChecked] = useState(() => report.signed !== null);
  const [detailsOpen, setDetailsOpen] = useState(() => report.signed === null);
  const [playOrderOpen, setPlayOrderOpen] = useState(false);
  const [protestOpen, setProtestOpen] = useState(
    () =>
      report.details.protestReason !== '' ||
      Object.keys(report.protestSignatures).length > 0,
  );
  const [signingSlot, setSigningSlot] = useState<SignatureSlot | null>(null);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const isUnsaved = useRef(false);

  useDialogA11y(signingSlot === null, dialogRef, onClose);

  // The same report can be open in a second window of this browser
  useEffect(() => {
    const takeOver = (event: StorageEvent) => {
      if (event.key === reportStorageKey(tie.id)) setReport(loadReport(tie.id));
    };
    window.addEventListener('storage', takeOver);
    return () => window.removeEventListener('storage', takeOver);
  }, [tie.id]);

  // Sharing works only right after a tap. So the PDF library must be there
  // before the tap, and not start to load after it.
  useEffect(() => {
    void import('jspdf').catch(() => {});
  }, []);

  const { details, signed, protestSignatures } = report;
  const isProtestSigned = Object.keys(protestSignatures).length > 0;
  const currentContent = useMemo(
    () =>
      buildReportContent({
        tie,
        team,
        venue,
        rosters: rostersByTeamId.values(),
        details,
      }),
    [tie, team, venue, rostersByTeamId, details],
  );
  const content = signed?.content ?? currentContent;
  const changedAfterSigning =
    signed !== null && !isSameReport(signed.content, currentContent);
  const takesPlace = tie.status !== 'cancelled' && !tie.tieWalkover;

  // An official total can be there without the single matches
  const openMatches = content.rows.filter((row) => row.matches === null).length;
  const hasOpenMatches =
    openMatches > 0 &&
    (openMatches < content.rows.length || content.winner === null);
  const missingFields = listMissingFields(content);

  // Changes the stored version: a second window can have signed in the meantime
  const update = (change: (latest: StoredReport) => StoredReport) => {
    const next = change(isUnsaved.current ? report : loadReport(tie.id));
    const isSaved = saveReport(tie.id, next);
    isUnsaved.current = !isSaved;
    setReport(next);
    setMessage(
      isSaved
        ? null
        : 'Dieser Browser speichert nichts. Bitte das PDF sofort herunterladen.',
    );
  };

  const updateDetails = (change: Partial<ReportDetails>) =>
    update((latest) => {
      const isProtest = 'protestReason' in change || 'protestTime' in change;
      const isFixed =
        latest.signed !== null ||
        (isProtest && Object.keys(latest.protestSignatures).length > 0);
      if (isFixed) return latest;
      return { ...latest, details: { ...latest.details, ...change } };
    });

  const addSignature = async (slot: SignatureSlot, signature: InkSignature) => {
    setSigningSlot(null);
    if (isProtestSlot(slot)) {
      update((latest) => ({
        ...latest,
        protestSignatures: { ...latest.protestSignatures, [slot]: signature },
      }));
      return;
    }
    setChecked(true);
    setDetailsOpen(false);
    const fingerprint = await fingerprintReport(content);
    update((latest) => {
      // Never put a signature under a version that was not on this screen
      if (latest.signed && !isSameReport(latest.signed.content, content)) {
        return latest;
      }
      const signatures: Partial<Record<ReportSlot, InkSignature>> = {
        ...latest.signed?.signatures,
        [slot]: signature,
      };
      return { ...latest, signed: { content, fingerprint, signatures } };
    });
  };

  const signerOf = (slot: SignatureSlot) =>
    slot === 'home' || slot === 'protestHome'
      ? {
          side: 'Heim',
          teamName: content.homeTeam,
          role: 'Mannschaftsführer Heimmannschaft',
        }
      : {
          side: 'Gast',
          teamName: content.awayTeam,
          role: 'Mannschaftsführer Gastmannschaft',
        };

  const removeSignature = (slot: SignatureSlot) => {
    const { side, teamName } = signerOf(slot);
    if (!window.confirm(`Unterschrift ${side} (${teamName}) löschen?`)) return;
    let clearedReport = false;
    update((latest) => {
      if (isProtestSlot(slot)) {
        return {
          ...latest,
          protestSignatures: removeKey(latest.protestSignatures, slot),
        };
      }
      const signatures = removeKey(latest.signed?.signatures ?? {}, slot);
      const hasAny = Object.keys(signatures).length > 0;
      if (!hasAny) clearedReport = true;
      return {
        ...latest,
        signed: latest.signed && hasAny ? { ...latest.signed, signatures } : null,
      };
    });
    if (clearedReport) {
      setChecked(false);
      setDetailsOpen(true);
    }
  };

  const takeNewData = () => {
    const isSure = window.confirm(
      'Die Unterschriften zum Spielbericht werden gelöscht. Beide Mannschaftsführer müssen neu unterschreiben. Fortfahren?',
    );
    if (!isSure) return;
    update((latest) => ({ ...latest, signed: null }));
    setChecked(false);
    setDetailsOpen(true);
  };

  const confirmCheck = () => {
    setChecked(true);
    setDetailsOpen(false);
  };

  const exportPdf = async (action: 'download' | 'share') => {
    setBusy(action);
    setMessage(null);
    try {
      const file = await createReportFile(tie, content, report);
      if (action === 'share') {
        await navigator.share({ files: [file], title: file.name });
      } else {
        downloadFile(file, file.name);
        setMessage(`Download gestartet: ${file.name}`);
      }
    } catch (error) {
      // "AbortError": the user closed the share menu
      if ((error as Error | null)?.name !== 'AbortError') {
        setMessage(
          action === 'share'
            ? 'Teilen ist hier nicht möglich. Bitte das PDF herunterladen.'
            : 'Das PDF konnte nicht erstellt werden. Bitte mit Internet noch einmal versuchen.',
        );
      }
    } finally {
      setBusy(null);
    }
  };

  const hasHomeSig = Boolean(signed?.signatures.home);
  const hasAwaySig = Boolean(signed?.signatures.away);
  const hasProtest = Boolean(content.protestReason || isProtestSigned);
  const hasProtestHome = Boolean(protestSignatures.protestHome);
  const hasProtestAway = Boolean(protestSignatures.protestAway);

  const nextAction: NextAction = (() => {
    if (changedAfterSigning) return 'accept-changes';
    // A protest before the match ends is signed right away
    if (hasProtest && hasOpenMatches && !hasProtestHome) return 'protestHome';
    if (hasProtest && hasOpenMatches && !hasProtestAway) return 'protestAway';
    if (!checked && signed === null) return 'check';
    if (!hasHomeSig) return 'home';
    if (!hasAwaySig) return 'away';
    if (hasProtest && !hasProtestHome) return 'protestHome';
    if (hasProtest && !hasProtestAway) return 'protestAway';
    return 'pdf';
  })();

  const stepState = (
    step: 'check' | 'home' | 'away' | 'pdf',
  ): 'done' | 'active' | 'todo' => {
    if (step === 'check') {
      if (changedAfterSigning) return 'active';
      return checked || signed !== null ? 'done' : 'active';
    }
    if (step === 'home') {
      if (hasHomeSig && !changedAfterSigning) return 'done';
      return nextAction === 'home' ? 'active' : 'todo';
    }
    if (step === 'away') {
      if (hasAwaySig && !changedAfterSigning) return 'done';
      return nextAction === 'away' ? 'active' : 'todo';
    }
    return nextAction === 'pdf' ? 'active' : 'todo';
  };

  const resultText = content.totals.matches
    ? content.totals.matches.join(' : ')
    : '– : –';
  const homeScore = content.totals.matches ? content.totals.matches[0] : '–';
  const awayScore = content.totals.matches ? content.totals.matches[1] : '–';
  const winnerText =
    content.winner === 'draw'
      ? 'Unentschieden'
      : content.winner
        ? `Sieger: ${content.winner === 'home' ? content.homeTeam : content.awayTeam}`
        : 'Noch kein Endergebnis';

  // When full-screen signing is open, unmount the sheet behind it so keyboard,
  // screen readers and layout checks see only the active signing card.
  if (signingSlot) {
    const signer = signerOf(signingSlot);
    const isProtest = isProtestSlot(signingSlot);
    return (
      <SignatureScreen
        role={signer.role}
        teamName={signer.teamName}
        statement={
          isProtest
            ? 'Protestvorbehalt gem. SpO BLV-NRW.'
            : 'Die Richtigkeit wird bescheinigt.'
        }
        result={
          isProtest ? (
            <>
              <span>
                Protestvorbehalt
                {content.protestTime ? ` ${content.protestTime}` : ''}:{' '}
                {content.protestReason}
              </span>
              <span className="sign__result-sub">
                {content.homeTeam} {resultText} {content.awayTeam}
              </span>
            </>
          ) : (
            <span>
              {content.homeTeam}
              <span className="sign__result-score">{resultText}</span>
              {content.awayTeam}
            </span>
          )
        }
        onCancel={() => setSigningSlot(null)}
        onDone={(signature) => void addSignature(signingSlot, signature)}
      />
    );
  }

  const signatureOf = (slot: SignatureSlot): InkSignature | undefined =>
    isProtestSlot(slot)
      ? (protestSignatures[slot] as InkSignature | undefined)
      : (signed?.signatures[slot] as InkSignature | undefined);

  const renderSignatureSlot = (slot: SignatureSlot) => {
    const { side, teamName } = signerOf(slot);
    const signature = signatureOf(slot);
    const isNext = nextAction === slot;
    const isProtest = isProtestSlot(slot);
    const signLabel = signature
      ? 'Neu'
      : isProtest
        ? `Protest ${side} unterschreiben`
        : `${side} unterschreiben`;

    return (
      <div
        key={slot}
        className="report-sig"
        data-next={isNext || undefined}
      >
        <div className="report-sig__who">
          <span className="report-sig__side">{side}</span>
          <span className="report-sig__team" lang="de">
            {teamName}
          </span>
        </div>

        {signature && (
          <div className="report-sig__paper">
            <SignaturePreview
              signature={signature}
              label={`Unterschrift ${teamName}`}
            />
            <div className="report-sig__stamp">
              {formatGermanTimestamp(signature.signedAt)}
            </div>
          </div>
        )}

        <div className="report-sig__actions">
          <Button
            kind={isNext ? 'card' : 'line'}
            className={isNext ? 'report-cta' : undefined}
            icon={<IconPen />}
            disabled={changedAfterSigning && !isProtest}
            aria-label={
              signature
                ? `Neu unterschreiben (${side})`
                : isProtest
                  ? `Protestvorbehalt unterschreiben (${side})`
                  : `${side} unterschreiben`
            }
            onClick={() => setSigningSlot(slot)}
          >
            {signLabel}
          </Button>
          {signature && (
            <IconButton
              className="report-sig__delete"
              label={`Unterschrift ${side} löschen`}
              icon={<IconTrash />}
              onClick={() => removeSignature(slot)}
            />
          )}
        </div>
      </div>
    );
  };

  const pdfIsNext = nextAction === 'pdf';
  const shareSupported = canShareFiles();
  const incidentsValue =
    signed?.content.incidents ?? buildIncidentText(tie, team, details);

  return (
    <div className="dialog report-dialog">
      <div className="dialog__shade" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="match-report-title"
        className="dialog__sheet on-plate report-sheet"
      >
        <div className="report-head">
          <div className="report-head__meta">
            <h2 id="match-report-title" className="t-h2">
              Spielbericht
            </h2>
            <p className="report-head__sub">{content.date}</p>
          </div>
          <IconButton
            label="Dialog schließen"
            icon={<IconClose />}
            onClick={onClose}
          />
        </div>

        <ol className="report-steps" aria-label="Schritte zum Spielbericht">
          {(
            [
              ['check', '1', 'Prüfen'],
              ['home', '2', 'Heim'],
              ['away', '3', 'Gast'],
              ['pdf', '4', 'PDF'],
            ] as const
          ).map(([key, num, label]) => {
            const state = stepState(key);
            return (
              <li
                key={key}
                className="report-step"
                data-state={state}
                aria-current={state === 'active' ? 'step' : undefined}
              >
                <span className="report-step__num" aria-hidden="true">
                  {state === 'done' ? <IconCheck /> : num}
                </span>
                <span>{label}</span>
              </li>
            );
          })}
        </ol>

        <div className="report-body">
          {/* Score on a mini Zähltafel */}
          <div className="report-score">
            <div className="report-score__board">
              <span
                className="report-score__side"
                data-side="home"
                data-lost={content.winner === 'away' || undefined}
                lang="de"
              >
                {content.homeTeam}
              </span>
              <span className="report-score__cards">
                <NumberCard
                  value={homeScore}
                  tone={tie.isHome ? 'bvm' : 'stock'}
                  faded={content.winner === 'away'}
                  size="m"
                />
                <NumberCard
                  value={awayScore}
                  tone={tie.isHome ? 'stock' : 'bvm'}
                  faded={content.winner === 'home'}
                  size="m"
                />
              </span>
              <span
                className="report-score__side"
                data-side="guest"
                data-lost={content.winner === 'home' || undefined}
                lang="de"
              >
                {content.awayTeam}
              </span>
            </div>
            <div className="report-score__meta">
              <span className="report-score__winner">{winnerText}</span>
              {content.totals.sets && content.totals.points && (
                <span className="report-score__totals">
                  Sätze {content.totals.sets.join(':')}, Punkte{' '}
                  {content.totals.points.join(':')}
                </span>
              )}
            </div>
          </div>

          {!takesPlace && (
            <div className="report-alert" role="status">
              <IconAlert />
              <div className="report-alert__body">
                <p>
                  Dieses Spiel findet nicht statt. Dafür wird kein Spielbericht
                  ausgefüllt (SpO § 46).
                </p>
              </div>
            </div>
          )}

          {takesPlace && (hasOpenMatches || missingFields.length > 0) && (
            <div className="report-alert" role="status">
              <IconAlert />
              <div className="report-alert__body">
                <p>
                  {hasOpenMatches &&
                    (openMatches === 1
                      ? 'Ein Spiel hat noch kein Ergebnis. '
                      : `${openMatches} Spiele haben noch kein Ergebnis. `)}
                  {missingFields.length > 0 &&
                    `Es fehlt noch: ${missingFields.join(', ')}. `}
                  Erst unterschreiben, wenn alles eingetragen ist.
                </p>
              </div>
            </div>
          )}

          {changedAfterSigning && (
            <div role="alert" className="report-alert">
              <IconAlert />
              <div className="report-alert__body">
                <p>
                  <strong>Nach der Unterschrift geändert:</strong> Das Spiel hat
                  jetzt andere Daten. Dieser Bericht zeigt weiter die
                  unterschriebene Fassung.
                </p>
                <Button className="report-cta" onClick={takeNewData}>
                  Neue Daten übernehmen (Unterschriften löschen)
                </Button>
              </div>
            </div>
          )}

          {/* Step 1: Check remarks and optional report details */}
          {checked && !detailsOpen ? (
            <div className="report-checked-bar">
              <span className="report-checked-bar__info">
                <IconCheck />
                <span>Angaben geprüft</span>
              </span>
              <button
                type="button"
                className="report-text-btn"
                onClick={() => setDetailsOpen(true)}
              >
                {signed ? 'Ansehen' : 'Bearbeiten'}
              </button>
            </div>
          ) : (
            <section
              className="report-section"
              aria-labelledby="report-check-title"
            >
              <div className="report-section__head">
                <h3 id="report-check-title" className="t-h3">
                  1. Angaben prüfen
                </h3>
                {checked && (
                  <button
                    type="button"
                    className="report-text-btn"
                    onClick={() => setDetailsOpen(false)}
                  >
                    Einklappen
                  </button>
                )}
              </div>

              <fieldset
                disabled={signed !== null}
                className="report-fieldset"
              >
                <div className="field">
                  <div className="report-field-head">
                    <label htmlFor="report-incidents" className="field__label">
                      Besondere Vorkommnisse
                    </label>
                    {details.incidents !== null && !signed && (
                      <button
                        type="button"
                        className="report-inline-action"
                        onClick={() =>
                          updateDetails({ incidents: null, knownIncidents: '' })
                        }
                      >
                        Text der App nehmen
                      </button>
                    )}
                  </div>
                  <textarea
                    id="report-incidents"
                    rows={3}
                    value={incidentsValue}
                    onChange={(event) =>
                      updateDetails({
                        incidents: event.target.value,
                        knownIncidents: buildIncidentText(tie, team),
                      })
                    }
                    placeholder="z. B. Aufgabe, Verletzung, später Beginn"
                    className="field__control report-textarea"
                  />
                </div>

                <Field
                  id="report-substitutes"
                  label="Ersatzspieler (eingesetzt oder vorgesehen)"
                  type="text"
                  value={details.substitutes}
                  onChange={(event) =>
                    updateDetails({ substitutes: event.target.value })
                  }
                  placeholder="z. B. Max Muster (Heim)"
                />

                <div className="report-disclosure">
                  <button
                    type="button"
                    className="report-disclosure__trigger"
                    aria-expanded={playOrderOpen}
                    aria-controls="report-playorder-panel"
                    onClick={() => setPlayOrderOpen((open) => !open)}
                  >
                    <span>Spielfolge (optional)</span>
                    <IconChevronDown />
                  </button>
                  {playOrderOpen && (
                    <div
                      id="report-playorder-panel"
                      className="report-disclosure__body"
                    >
                      <div className="report-playorder">
                        {content.rows.map(({ code }) => (
                          <label
                            key={code}
                            className="report-playorder__item"
                          >
                            <span>{reportLabel(code)}</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={2}
                              value={details.playOrder[code] ?? ''}
                              onChange={(event) =>
                                updateDetails({
                                  playOrder: {
                                    ...details.playOrder,
                                    [code]: event.target.value.replace(
                                      /\D/g,
                                      '',
                                    ),
                                  },
                                })
                              }
                              className="field__control"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="report-disclosure">
                  <button
                    type="button"
                    className="report-disclosure__trigger"
                    aria-expanded={protestOpen}
                    aria-controls="report-protest-panel"
                    onClick={() => setProtestOpen((open) => !open)}
                  >
                    <span>Protestvorbehalt (nur bei einem Protest)</span>
                    <IconChevronDown />
                  </button>
                  {protestOpen && (
                    <div
                      id="report-protest-panel"
                      className="report-disclosure__body"
                    >
                      <fieldset
                        disabled={isProtestSigned}
                        className="report-protest report-fieldset"
                      >
                        <Field
                          label="Protestgrund"
                          type="text"
                          value={details.protestReason}
                          onChange={(event) =>
                            updateDetails({
                              protestReason: event.target.value,
                            })
                          }
                        />
                        <Field
                          label="Uhrzeit"
                          type="time"
                          value={details.protestTime}
                          onChange={(event) =>
                            updateDetails({ protestTime: event.target.value })
                          }
                        />
                      </fieldset>
                    </div>
                  )}
                </div>
              </fieldset>

              {nextAction === 'check' && (
                <Button
                  className="report-cta"
                  icon={<IconCheck />}
                  onClick={confirmCheck}
                >
                  Angaben geprüft
                </Button>
              )}
            </section>
          )}

          {/* Steps 2 & 3: Signatures */}
          <section
            className="report-section"
            aria-labelledby="report-signatures-title"
          >
            <h3 id="report-signatures-title" className="t-h3">
              2. Unterschriften
            </h3>
            <p className="t-small t-quiet">
              Beide Mannschaftsführer unterschreiben nacheinander auf diesem
              Handy. Die Unterschriften bleiben nur auf diesem Gerät und im PDF.
            </p>

            <div
              className="report-sigs"
              data-layout={
                hasHomeSig && hasAwaySig
                  ? 'pair'
                  : nextAction === 'home' || nextAction === 'away'
                    ? 'stack'
                    : 'wide-pair'
              }
            >
              {nextAction === 'away' ? (
                <>
                  {renderSignatureSlot('away')}
                  {renderSignatureSlot('home')}
                </>
              ) : (
                <>
                  {renderSignatureSlot('home')}
                  {renderSignatureSlot('away')}
                </>
              )}
            </div>

            {hasProtest && (
              <>
                <h4 className="font-bold">
                  Unterschriften zum Protestvorbehalt
                </h4>
                <div
                  className="report-sigs"
                  data-layout={
                    hasProtestHome && hasProtestAway
                      ? 'pair'
                      : nextAction === 'protestHome' ||
                          nextAction === 'protestAway'
                        ? 'stack'
                        : 'wide-pair'
                  }
                >
                  {nextAction === 'protestAway' ? (
                    <>
                      {renderSignatureSlot('protestAway')}
                      {renderSignatureSlot('protestHome')}
                    </>
                  ) : (
                    <>
                      {renderSignatureSlot('protestHome')}
                      {renderSignatureSlot('protestAway')}
                    </>
                  )}
                </div>
                {!signed && (
                  <p className="t-small t-quiet">
                    {isProtestSigned
                      ? 'Grund und Uhrzeit des Protests sind jetzt fest. Zum Ändern zuerst diese Unterschriften löschen.'
                      : 'Bitte sofort unterschreiben. Fest sind danach nur Grund und Uhrzeit, die Ergebnisse bleiben offen.'}
                  </p>
                )}
              </>
            )}

            {signed && !changedAfterSigning && (
              <p className="t-small t-quiet">
                Die Angaben oben sind jetzt fest. Zum Ändern zuerst die
                Unterschriften löschen.
              </p>
            )}
          </section>
        </div>

        {/* Step 4: Save or share PDF */}
        <div className="report-foot">
          {message && (
            <p role="status" className="report-foot__status">
              {message}
            </p>
          )}
          <div className="report-foot__actions">
            <Button
              kind={pdfIsNext ? 'card' : 'line'}
              className={pdfIsNext ? 'report-cta' : undefined}
              icon={<IconDownload />}
              disabled={busy !== null}
              onClick={() => void exportPdf('download')}
            >
              {busy === 'download' ? 'Erstelle PDF …' : 'PDF herunterladen'}
            </Button>
            {shareSupported && (
              <Button
                kind={pdfIsNext ? 'card' : 'line'}
                className={pdfIsNext ? 'report-cta' : undefined}
                icon={<IconShare />}
                disabled={busy !== null}
                onClick={() => void exportPdf('share')}
              >
                {busy === 'share' ? 'Teile …' : 'PDF teilen'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
