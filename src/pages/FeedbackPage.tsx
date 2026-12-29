import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { QuickHelpSection } from '../components/feedback/QuickHelpSection';
import {
  IconArchive,
  IconRefresh,
  IconUndo,
} from '../components/report/reportIcons';
import { useCaptainAuth } from '../context/CaptainAuthContext';
import { useLeagueData } from '../context/LeagueDataContext';
import { Button } from '../design/Button';
import { Chips, type ChoiceOption } from '../design/Choice';
import { SelectField } from '../design/Field';
import { IconCheck, IconCopy } from '../design/icons';
import { Notice } from '../design/Notice';
import '../design/report.css';
import { SectionHead } from '../design/SectionHead';
import { EmptyState } from '../design/States';
import { StatusTag } from '../design/StatusTag';
import { formatGermanTimestamp } from '../domain/timezone';
import {
  formatOpenFeedbackForChat,
  readSavedAuthorName,
  submitFeedback,
  subscribeFeedback,
  syncPendingFeedbackToCloud,
  updateFeedbackStatus,
} from '../services/feedback/feedbackService';
import { sortTeamsCanonical } from '../types/domain';
import type {
  FeedbackCategory,
  FeedbackEntry,
  FeedbackSyncSource,
} from '../types/feedback';
import { copyText } from '../utils/shareLink';

type FilterMode =
  | 'all'
  | 'open'
  | 'done'
  | 'improvement'
  | 'bug'
  | 'suggestion'
  | 'praise';

const CATEGORY_OPTIONS: readonly ChoiceOption<FeedbackCategory>[] = [
  { value: 'improvement', label: 'Verbesserung' },
  { value: 'bug', label: 'Fehler' },
  { value: 'suggestion', label: 'Vorschlag' },
  { value: 'praise', label: 'Lob' },
];

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  improvement: 'Verbesserung',
  bug: 'Fehler',
  suggestion: 'Vorschlag',
  praise: 'Lob',
};

const FILTER_OPTIONS: readonly ChoiceOption<FilterMode>[] = [
  { value: 'all', label: 'Alle' },
  { value: 'open', label: 'Offen' },
  { value: 'improvement', label: 'Verbesserung' },
  { value: 'bug', label: 'Fehler' },
  { value: 'suggestion', label: 'Vorschlag' },
  { value: 'praise', label: 'Lob' },
  { value: 'done', label: 'Erledigt' },
];

const AREA_OPTIONS = [
  'Allgemein',
  'Live',
  'Spielplan',
  'Spielbericht / PDF',
  'Live-Scoring',
  'Teams',
  '1. BV Mülheim 1',
  '1. BV Mülheim 2',
  '1. BV Mülheim 3',
  '1. BV Mülheim 4',
  '1. BV Mülheim 5',
  '1. BV Mülheim 6',
  '1. BV Mülheim 7',
];

const COOLDOWN_MS = 5000;

/** The visitor gets plain words, the technical reason goes to the console. */
function logReason(reason?: string) {
  if (reason) console.warn('[feedback] Nicht gesendet:', reason);
}

function syncLabel(source: FeedbackSyncSource): string {
  switch (source) {
    case 'live':
      return 'Live für alle';
    case 'rules_needed':
      return 'Nicht verbunden';
    case 'offline':
      return 'Offline gepuffert';
    case 'local':
      return 'Lokal';
  }
}

interface FeedbackPageProps {
  /** Changes with each visit, also when the page is already open */
  visit?: string;
}

export function FeedbackPage({ visit }: FeedbackPageProps = {}) {
  const { isUnlocked } = useCaptainAuth();
  const { teams, adapterMode } = useLeagueData();
  const isCloudMode = adapterMode === 'firebase';

  const authorInputRef = useRef<HTMLInputElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const wasOpenRef = useRef(false);

  const [entries, setEntries] = useState<FeedbackEntry[]>([]);
  const [syncSource, setSyncSource] = useState<FeedbackSyncSource>('local');
  const [unsyncedIds, setUnsyncedIds] = useState<Set<string>>(() => new Set());
  const [retryingSync, setRetryingSync] = useState(false);
  const [filter, setFilter] = useState<FilterMode>('all');

  const [authorName, setAuthorName] = useState<string>(readSavedAuthorName);
  const [category, setCategory] = useState<FeedbackCategory>('improvement');
  const [area, setArea] = useState<string>('Allgemein');
  const [message, setMessage] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [invalidField, setInvalidField] = useState<'author' | 'message' | null>(
    null,
  );
  const [formNotice, setFormNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [copiedChat, setCopiedChat] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeFeedback((nextEntries, nextSource, meta) => {
      setEntries(nextEntries);
      setSyncSource(nextSource);
      if (meta) {
        setUnsyncedIds(new Set(meta.unsyncedIds));
        logReason(meta.lastError);
      }
    });
    return unsubscribe;
  }, []);

  // Support deep link #/feedback?section=dokumentation, also when already open
  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = true;
    if (!window.location.hash.includes('section=dokumentation')) return;
    const timer = window.setTimeout(() => {
      // After "back" the page is already at its old position
      if (!wasOpen && window.scrollY > 0) return;
      document
        .getElementById('dokumentation')
        ?.scrollIntoView?.({ behavior: 'auto', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [visit]);

  const handleManualSync = async () => {
    setRetryingSync(true);
    const res = await syncPendingFeedbackToCloud();
    setRetryingSync(false);
    setSyncSource(res.source);
    setUnsyncedIds(new Set(res.unsyncedIds));
    logReason(res.lastError);
    if (res.failedCount === 0 && res.syncedCount > 0) {
      setFormNotice({
        type: 'ok',
        text: `${res.syncedCount === 1 ? '1 Eintrag' : `${res.syncedCount} Einträge`} gesendet.`,
      });
    } else if (res.failedCount > 0) {
      setFormNotice({
        type: 'err',
        text: 'Senden nicht möglich. Bitte Internet oder Werbeblocker prüfen und noch einmal versuchen.',
      });
    }
  };

  const areaOptions = useMemo(() => {
    if (teams.length === 0) return AREA_OPTIONS;
    const base = [
      'Allgemein',
      'Live',
      'Spielplan',
      'Spielbericht / PDF',
      'Live-Scoring',
      'Teams',
    ];
    const teamLabels = sortTeamsCanonical(teams).map((t) => t.name);
    return [...base, ...teamLabels];
  }, [teams]);

  const publicEntries = useMemo(
    () => entries.filter((e) => e.status !== 'archived'),
    [entries],
  );

  const openCount = useMemo(
    () => publicEntries.filter((e) => e.status === 'open').length,
    [publicEntries],
  );

  const doneCount = useMemo(
    () => publicEntries.filter((e) => e.status === 'done').length,
    [publicEntries],
  );

  const filteredEntries = useMemo(() => {
    return publicEntries.filter((e) => {
      if (filter === 'all') return true;
      if (filter === 'open') return e.status === 'open';
      if (filter === 'done') return e.status === 'done';
      return e.category === filter;
    });
  }, [publicEntries, filter]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormNotice(null);
    setInvalidField(null);

    const now = Date.now();
    if (now < cooldownUntil) {
      setFormNotice({
        type: 'err',
        text: 'Bitte kurz warten, bevor du einen weiteren Eintrag absendest.',
      });
      return;
    }

    if (!authorName.trim()) {
      setInvalidField('author');
      setFormNotice({ type: 'err', text: 'Bitte deinen Namen eingeben.' });
      authorInputRef.current?.focus();
      return;
    }
    if (message.trim().length < 3) {
      setInvalidField('message');
      setFormNotice({
        type: 'err',
        text: 'Bitte schreibe mindestens 3 Zeichen Feedback.',
      });
      messageInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const result = await submitFeedback({
      authorName,
      category,
      area,
      message,
    });
    setSubmitting(false);

    if (!result.ok || !result.entry) {
      setFormNotice({
        type: 'err',
        text: result.error ?? 'Feedback konnte nicht gespeichert werden.',
      });
      return;
    }

    setEntries((prev) =>
      prev.some((x) => x.id === result.entry!.id)
        ? prev
        : [result.entry!, ...prev],
    );
    if (result.source) {
      setSyncSource(result.source);
    }
    if (result.source === 'live') {
      setUnsyncedIds((prev) => {
        const next = new Set(prev);
        next.delete(result.entry!.id);
        return next;
      });
    } else if (isCloudMode) {
      setUnsyncedIds((prev) => new Set(prev).add(result.entry!.id));
      logReason(result.syncError);
    }
    setMessage('');
    setCooldownUntil(Date.now() + COOLDOWN_MS);
    setFormNotice({
      type: isCloudMode && result.source !== 'live' ? 'err' : 'ok',
      text:
        result.source === 'live'
          ? 'Vielen Dank! Dein Feedback ist jetzt für alle sichtbar.'
          : result.source === 'rules_needed'
            ? 'Nur auf diesem Gerät gespeichert. Das Feedback-Board nimmt gerade keine Einträge an.'
            : isCloudMode
              ? 'Nur auf diesem Gerät gespeichert. Bitte Internet oder Werbeblocker prüfen und dann „Jetzt synchronisieren“ antippen.'
              : 'Vielen Dank! Dein Feedback wurde lokal gespeichert.',
    });
  };

  const handleStatusToggle = async (
    entry: FeedbackEntry,
    nextStatus: 'open' | 'done' | 'archived',
  ) => {
    const res = await updateFeedbackStatus(entry, nextStatus);
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? res.entry : e)));
    setSyncSource(res.source);
  };

  const handleCopyForChat = async () => {
    const md = formatOpenFeedbackForChat(publicEntries);
    if (!(await copyText(md, 'Offenes Feedback kopieren:'))) return;
    setCopiedChat(true);
    window.setTimeout(() => setCopiedChat(false), 2200);
  };

  return (
    <div className="court court--lined">
      <header className="page-head">
        <div>
          <h1 className="t-h1">Feedback</h1>
          <p className="t-quiet">
            Teile Fehler, Ideen oder Wünsche zu BVM Liga.
          </p>
        </div>
        <StatusTag kind={syncSource === 'live' ? 'win' : 'plain'}>
          {syncLabel(syncSource)}
        </StatusTag>
      </header>

      <div className="court-split">
        <div>
          <section className="court-section" aria-labelledby="feedback-form-title">
            <SectionHead id="feedback-form-title" title="Nachricht schreiben" />
            <form
              noValidate
              onSubmit={(e) => void handleSubmit(e)}
              className="feedback-form"
            >
              {syncSource === 'rules_needed' && (
                <div role="alert">
                  <Notice kind="error" title="Feedback-Board nicht verbunden">
                    <p>
                      Das Feedback-Board nimmt gerade keine Einträge an. Neue
                      Einträge bleiben so lange auf diesem Gerät.
                      {isUnlocked &&
                        ' Für den Betreiber: Bitte die Datei firestore.rules in der Firebase Console veröffentlichen.'}
                    </p>
                  </Notice>
                </div>
              )}

              <div className="field">
                <span className="field__label">Kategorie</span>
                <Chips
                  label="Kategorie wählen"
                  options={CATEGORY_OPTIONS}
                  value={category}
                  onChange={setCategory}
                  fit
                />
              </div>

              <div className="feedback-form__grid">
                <div className="field">
                  <label htmlFor="feedback-author" className="field__label">
                    Dein Name *
                  </label>
                  <input
                    ref={authorInputRef}
                    id="feedback-author"
                    type="text"
                    maxLength={60}
                    aria-required="true"
                    aria-invalid={invalidField === 'author' || undefined}
                    aria-describedby={
                      invalidField === 'author'
                        ? 'feedback-author-error'
                        : undefined
                    }
                    value={authorName}
                    onChange={(e) => {
                      setAuthorName(e.target.value);
                      if (invalidField === 'author') setInvalidField(null);
                    }}
                    placeholder="z. B. Lukas oder Max (M7)"
                    className="field__control"
                  />
                  {invalidField === 'author' && (
                    <p
                      id="feedback-author-error"
                      className="t-small font-bold"
                    >
                      Bitte deinen Namen eingeben.
                    </p>
                  )}
                </div>

                <SelectField
                  id="feedback-area"
                  label="Bereich / Team (optional)"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                >
                  {areaOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </SelectField>
              </div>

              <div className="field">
                <div className="feedback-form__label-row">
                  <label htmlFor="feedback-message" className="field__label">
                    Was können wir verbessern? *
                  </label>
                  <span className="t-fine t-quiet t-num">
                    {message.length}/1200
                  </span>
                </div>
                <textarea
                  ref={messageInputRef}
                  id="feedback-message"
                  rows={4}
                  maxLength={1200}
                  aria-required="true"
                  aria-invalid={invalidField === 'message' || undefined}
                  aria-describedby={
                    invalidField === 'message'
                      ? 'feedback-message-error'
                      : undefined
                  }
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (invalidField === 'message') setInvalidField(null);
                  }}
                  placeholder="Beschreibe kurz den Fehler, die Idee oder was dir aufgefallen ist …"
                  className="field__control feedback-form__textarea"
                />
                {invalidField === 'message' && (
                  <p
                    id="feedback-message-error"
                    className="t-small font-bold"
                  >
                    Bitte schreibe mindestens 3 Zeichen Feedback.
                  </p>
                )}
              </div>

              {formNotice && (
                <div role={formNotice.type === 'err' ? 'alert' : 'status'}>
                  <Notice
                    kind={formNotice.type === 'ok' ? 'ok' : 'error'}
                    title={formNotice.text}
                  />
                </div>
              )}

              <div className="feedback-form__foot">
                <p className="t-small t-quiet">
                  Einträge sind öffentlich für alle sichtbar, die den Link
                  nutzen.
                </p>
                <Button
                  type="submit"
                  className="feedback-form__submit"
                  disabled={submitting}
                >
                  {submitting ? 'Sende …' : 'Feedback absenden'}
                </Button>
              </div>
            </form>
          </section>

          <section
            className="court-section"
            aria-labelledby="feedback-list-title"
          >
            <SectionHead
              id="feedback-list-title"
              title="Alle Rückmeldungen"
              action={
                isUnlocked && (
                  <Button
                    kind="line"
                    icon={copiedChat ? <IconCheck /> : <IconCopy />}
                    onClick={() => void handleCopyForChat()}
                  >
                    {copiedChat ? 'Kopiert' : 'Offenes kopieren'}
                  </Button>
                )
              }
            />

            <div className="feedback-controls">
              <p className="feedback-counts">
                <b>{openCount}</b> offen, <b>{doneCount}</b> erledigt
              </p>

              <Chips
                label="Feedback filtern"
                options={FILTER_OPTIONS}
                value={filter}
                onChange={setFilter}
              />

              {isCloudMode && unsyncedIds.size > 0 && (
                <div role="status">
                  <Notice
                    kind="error"
                    title={
                      unsyncedIds.size === 1
                        ? '1 Eintrag ist nur lokal auf diesem Gerät gespeichert'
                        : `${unsyncedIds.size} Einträge sind nur lokal auf diesem Gerät gespeichert`
                    }
                  >
                    <p>Noch nicht auf anderen Geräten sichtbar.</p>
                    <Button
                      className="mt-3"
                      icon={<IconRefresh />}
                      disabled={retryingSync}
                      onClick={() => void handleManualSync()}
                    >
                      {retryingSync
                        ? 'Synchronisiere …'
                        : 'Jetzt synchronisieren'}
                    </Button>
                  </Notice>
                </div>
              )}
            </div>

            {filteredEntries.length === 0 ? (
              <EmptyState
                title={
                  publicEntries.length === 0
                    ? 'Noch kein Feedback vorhanden'
                    : 'Keine Einträge in diesem Filter'
                }
              >
                <p>
                  {publicEntries.length === 0
                    ? 'Schreibe oben die erste Idee oder Fehlermeldung.'
                    : 'Wähle oben einen anderen Filter.'}
                </p>
              </EmptyState>
            ) : (
              <ul className="feedback-list on-plate">
                {filteredEntries.map((entry) => {
                  const isDone = entry.status === 'done';
                  return (
                    <li
                      key={entry.id}
                      className="feedback-entry"
                      data-done={isDone || undefined}
                    >
                      <div className="feedback-entry__head">
                        <div className="feedback-entry__tags">
                          <span className="feedback-entry__tag">
                            {CATEGORY_LABELS[entry.category]}
                          </span>
                          {entry.area && entry.area !== 'Allgemein' && (
                            <span className="feedback-entry__tag">
                              {entry.area}
                            </span>
                          )}
                          {isDone && (
                            <span
                              className="feedback-entry__tag"
                              data-kind="done"
                            >
                              Erledigt
                            </span>
                          )}
                          {isCloudMode && unsyncedIds.has(entry.id) && (
                            <span
                              className="feedback-entry__tag"
                              data-kind="local"
                            >
                              Nur lokal
                            </span>
                          )}
                        </div>
                        <time
                          dateTime={entry.createdAt}
                          className="t-fine t-quiet t-num"
                        >
                          {formatGermanTimestamp(entry.createdAt)}
                        </time>
                      </div>

                      <p className="feedback-entry__text">{entry.message}</p>

                      <div className="feedback-entry__foot">
                        <span className="feedback-entry__author">
                          {entry.authorName}
                        </span>
                        {isUnlocked && (
                          <div className="feedback-entry__actions">
                            <Button
                              kind="line"
                              icon={isDone ? <IconUndo /> : <IconCheck />}
                              onClick={() =>
                                void handleStatusToggle(
                                  entry,
                                  isDone ? 'open' : 'done',
                                )
                              }
                            >
                              {isDone ? 'Wieder öffnen' : 'Erledigt'}
                            </Button>
                            <Button
                              kind="line"
                              icon={<IconArchive />}
                              title="Aus der öffentlichen Liste ausblenden"
                              onClick={() =>
                                void handleStatusToggle(entry, 'archived')
                              }
                            >
                              Archivieren
                            </Button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="court-side">
          <QuickHelpSection />
        </div>
      </div>
    </div>
  );
}
