import { useEffect, useMemo, useRef, useState } from 'react';
import { useCaptainAuth } from '../../context/CaptainAuthContext';
import { useLeagueData } from '../../context/LeagueDataContext';
import { getTieView } from '../../design/tieView';
import { useNow } from '../../design/useNow';
import { summarizeTie } from '../../domain/aggregation';
import {
  buildPublicLiveMatchUrl,
  generateGuestLineupToken,
  mergeGuestLineupIntoDisciplines,
} from '../../domain/guestLineup';
import { buildReportContent } from '../../domain/matchReport';
import { createEmptyDisciplines } from '../../domain/scoring';
import { readCaptainGuestToken } from '../../services/data/firestoreAuthProof';
import {
  clearGuestLineup,
  publishGuestLineupToken,
  subscribeGuestLineup,
} from '../../services/data/guestLineupService';
import { readWaitingEntries } from '../../services/data/offlineQueue';
import { createReportFile } from '../../services/report/createReportFile';
import { getReportState, loadReport } from '../../services/report/reportStorage';
import {
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type GuestLineup,
  type Tie,
} from '../../types/domain';
import { downloadFile } from '../../utils/downloadFile';
import { buildSingleTieIcs, downloadIcsFile } from '../../utils/icsExport';
import {
  applyAutoSortToDisciplines,
  validateDisciplineLineupFromNames,
} from '../../utils/lineupRules';
import { shareOrCopyLink } from '../../utils/shareLink';

const MESSAGE_MS = 4000;

const NO_TIE = {
  disciplines: [] as DisciplineMatch[],
  opponentSlotsFromGuest: new Set<DisciplineCode>(),
};

/**
 * Everything the page of one match knows and can do. The page only decides what
 * stands where. `tie` is the stored match, `shownTie` holds also the names that
 * the guest team sent through its link.
 */
export function useMatch(tieId: string, guestToken: string | null) {
  const {
    clubConfig,
    seasonId,
    isArchivedSeason,
    adapterMode,
    syncStatus,
    ties,
    teams,
    teamsById,
    venuesById,
    rostersByTeamId,
    saveTie,
    saveDiscipline,
    resetTie,
  } = useLeagueData();
  const { isUnlocked } = useCaptainAuth();
  const nowMs = useNow();

  const [guestLineup, setGuestLineup] = useState<GuestLineup | null>(null);
  const [isReportOpen, setReportOpen] = useState(false);
  const [isPdfBusy, setPdfBusy] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const messageTimer = useRef(0);
  const copiedTimer = useRef(0);

  useEffect(
    () => () => {
      window.clearTimeout(messageTimer.current);
      window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  const say = (text: string) => {
    window.clearTimeout(messageTimer.current);
    setMessage(text);
    messageTimer.current = window.setTimeout(() => setMessage(null), MESSAGE_MS);
  };

  const tie = useMemo(() => ties.find((t) => t.id === tieId), [ties, tieId]);
  const hasTie = tie !== undefined;

  useEffect(() => {
    if (!hasTie) {
      setGuestLineup(null);
      return;
    }
    return subscribeGuestLineup(seasonId, tieId, setGuestLineup);
  }, [seasonId, tieId, hasTie]);

  const team = tie ? teamsById.get(tie.teamId) : undefined;
  const venue = tie ? venuesById.get(tie.venueId) : undefined;
  const nameMode = clubConfig?.privacy.playerNameMode ?? 'full';
  const order = useMemo(
    () => getDisciplineOrderForTie(tie ?? [], team?.scoringFormat),
    [tie, team?.scoringFormat],
  );
  const scoringFormat = team?.scoringFormat ?? (order.length === 6 ? 'nrw-6-21' : 'nrw-8-21');

  const { disciplines, opponentSlotsFromGuest } = useMemo(() => {
    if (!tie) return NO_TIE;
    const complete = createEmptyDisciplines(scoringFormat).map(
      (empty) => tie.disciplines.find((d) => d.code === empty.code) ?? empty,
    );
    return mergeGuestLineupIntoDisciplines(complete, guestLineup, tie.isHome, tie.status);
  }, [tie, scoringFormat, guestLineup]);

  const shownTie = useMemo(() => tie && { ...tie, disciplines }, [tie, disciplines]);
  const view = useMemo(
    () => shownTie && getTieView(shownTie, team, nowMs),
    [shownTie, team, nowMs],
  );

  // A captain can change this match, but not in the archive and not as a guest
  const canEdit = isUnlocked && !isArchivedSeason && !guestToken;

  // Halls often have no network. Loading the PDF library early puts it into
  // the offline storage before the captain needs it.
  useEffect(() => {
    if (canEdit) void import('jspdf').catch(() => {});
  }, [canEdit]);

  // Read again when the report dialog closes: it can hold new signatures
  const reportState = useMemo(
    () =>
      shownTie && !isReportOpen
        ? getReportState({
            tie: shownTie,
            team,
            venue,
            rosters: rostersByTeamId.values(),
          })
        : ('open' as const),
    [shownTie, team, venue, rostersByTeamId, isReportOpen],
  );

  // Not after the end of a match or when cancelled: nobody can change its lineup
  const isLineupChecked =
    tie?.status !== 'completed' && tie?.status !== 'cancelled';

  const lineupCheck = useMemo(() => {
    if (!tie || !team || !isLineupChecked) return null;
    return validateDisciplineLineupFromNames(
      disciplines,
      tie.isHome,
      team.number,
      team.id,
      rostersByTeamId,
      teams,
    );
  }, [tie, team, isLineupChecked, disciplines, rostersByTeamId, teams]);

  const sortedDisciplines = useMemo(
    () =>
      tie && team && isLineupChecked
        ? applyAutoSortToDisciplines(
            disciplines,
            tie.isHome,
            team.id,
            rostersByTeamId,
            teams,
          )
        : disciplines,
    [tie, team, isLineupChecked, disciplines, rostersByTeamId, teams],
  );

  if (!tie || !shownTie || !view) return null;

  const bvmPlayers = tie.isHome ? 'homePlayers' : 'awayPlayers';
  const opponentPlayers = tie.isHome ? 'awayPlayers' : 'homePlayers';
  const isGuestLinkOpen = Boolean(tie.guestLineupEnabled || tie.guestLineupToken);
  const guestShareToken =
    tie.guestLineupToken ?? readCaptainGuestToken(seasonId, tie.id);
  const isGuestOpen =
    !isArchivedSeason && tie.status !== 'completed' && tie.status !== 'cancelled';
  const isValidGuest =
    isGuestOpen &&
    guestToken !== null &&
    (adapterMode === 'firebase'
      ? isGuestLinkOpen && guestToken.length >= 8
      : Boolean(tie.guestLineupToken) && guestToken === tie.guestLineupToken);
  // Before the first answer of the database nobody knows if the link is open
  const isGuestLinkUnknown =
    isGuestOpen &&
    adapterMode === 'firebase' &&
    !isGuestLinkOpen &&
    syncStatus !== 'synced_live';
  const isGuestLinkWaiting = readWaitingEntries(seasonId).some(
    (entry) => entry.field === 'guestLink' && entry.match.id === tie.id,
  );

  const isDecided = summarizeTie(shownTie).decidedDisciplines === order.length;

  // The result comes from turnier.de, and no captain corrected it in the app
  const isOfficialResult = tie.status === 'completed' && !tie.lockedByCaptain;

  const share = async () => {
    const score =
      view.state === 'played' || view.state === 'live'
        ? `, ${view.home.matches}:${view.guest.matches}`
        : '';
    const result = await shareOrCopyLink(
      `${tie.homeTeamName} gegen ${tie.awayTeamName}${score}`,
      buildPublicLiveMatchUrl(tie.id, seasonId),
    );
    if (result !== 'copied') return;
    setLinkCopied(true);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setLinkCopied(false), 3000);
    say('Live-Link kopiert — nur zum Zuschauen (ohne Bearbeitung).');
  };

  const saveCalendar = () => {
    const file = `bvm-liga-${tie.id}.ics`;
    downloadIcsFile(file, buildSingleTieIcs({ tie, team, venue, seasonId }));
    say(`Download gestartet: ${file}`);
  };

  const savePdf = async () => {
    setPdfBusy(true);
    setMessage(null);
    try {
      const content = buildReportContent({
        tie: shownTie,
        team,
        venue,
        rosters: rostersByTeamId.values(),
        nameMode,
      });
      const file = await createReportFile(tie, content);
      downloadFile(file, file.name);
      say(`Download gestartet: ${file.name}`);
    } catch {
      say(
        'Das PDF konnte nicht erstellt werden. Bitte mit Internet noch einmal versuchen.',
      );
    } finally {
      setPdfBusy(false);
    }
  };

  // A captain signs the report first. A signed report is saved as it is.
  const openReport = () => {
    if (canEdit || loadReport(tie.id).signed) setReportOpen(true);
    else void savePdf();
  };

  /** Creates the link for the guest team if there is none. Returns `false` if cancelled. */
  const prepareGuestLink = async (): Promise<boolean> => {
    if (isGuestLinkOpen && guestShareToken) return true;
    if (
      isGuestLinkOpen &&
      !window.confirm(
        'Ein anderes Handy hat schon einen Gegner-Link erstellt. Ein neuer Link macht den alten ungültig. Neuen Link erstellen?',
      )
    ) {
      return false;
    }
    const token = guestShareToken ?? generateGuestLineupToken();
    await Promise.all([
      publishGuestLineupToken(seasonId, tie.id, token),
      saveTie({
        ...shownTie,
        guestLineupToken: adapterMode === 'firebase' ? undefined : token,
        guestLineupEnabled: true,
      }),
    ]);
    return true;
  };

  const revokeGuestLink = async () => {
    const [isClosed] = await Promise.all([
      publishGuestLineupToken(seasonId, tie.id, null),
      saveTie({ ...shownTie, guestLineupToken: null, guestLineupEnabled: false }),
    ]);
    say(
      isClosed
        ? 'Gegner-Link gesperrt — Änderungen durch Gegner gestoppt.'
        : 'Der Gegner-Link ist noch offen. Er wird gesperrt, sobald dieses Handy senden kann (Internet und richtige Team-PIN nötig).',
    );
  };

  const clearOpponentNames = async () => {
    const now = new Date().toISOString();
    const hasGuestNames = opponentSlotsFromGuest.size > 0;
    const cleared = disciplines.map((d) =>
      hasGuestNames && !opponentSlotsFromGuest.has(d.code)
        ? d
        : { ...d, [opponentPlayers]: d[opponentPlayers].map(() => ''), updatedAt: now },
    );
    setGuestLineup(null);
    await Promise.all([
      clearGuestLineup(seasonId, tie),
      saveTie({ ...tie, disciplines: cleared }),
    ]);
    say('Gegner-Aufstellung geleert.');
  };

  const resetMatch = async (): Promise<boolean> => {
    if ((await resetTie(tie.id)) === 'sync_error') return false;
    setGuestLineup(null);
    await Promise.all([
      clearGuestLineup(seasonId, tie),
      publishGuestLineupToken(seasonId, tie.id, null),
    ]);
    return true;
  };

  /** A finished match closes the link for the guest team. */
  const updateTie = async (next: Tie) => {
    if (next.status === 'completed' && isGuestLinkOpen) {
      await Promise.all([
        publishGuestLineupToken(seasonId, tie.id, null),
        saveTie({ ...next, guestLineupToken: null, guestLineupEnabled: false }),
      ]);
      return;
    }
    await saveTie(next);
  };

  const canSortLineup = sortedDisciplines !== disciplines;
  const sortLineup = async () => {
    if (!team || !canSortLineup) return;
    await saveTie({
      ...tie,
      disciplines: sortedDisciplines,
    });
    say('Doppel und Einzel nach der Rangliste sortiert.');
  };

  /** Gives false when the captain does not want to change an official lineup. */
  const saveLineup = async (next: DisciplineMatch[]): Promise<false | void> => {
    if (
      isOfficialResult &&
      next.some((d) => !disciplines.includes(d)) &&
      !window.confirm(
        'Diese Aufstellung kommt von turnier.de. Trotzdem hier ändern?',
      )
    ) {
      return false;
    }
    const { status } = await saveTie({ ...tie, disciplines: next });
    if (status !== 'sync_error') {
      say('Aufstellung gespeichert.');
    }
  };

  /** Gives a short text for the counter when the point is not safe yet. */
  const saveGame = async (next: DisciplineMatch): Promise<string | void> => {
    const { status } = await saveDiscipline(shownTie, next.code, next);
    if (status !== 'sync_error') return;
    return adapterMode === 'local' ? 'Noch nicht gespeichert' : 'Noch nicht gesendet';
  };

  return {
    tie,
    shownTie,
    view,
    team,
    venue,
    hall: tie.venueOverride ?? venue,
    adapterMode,
    nameMode,
    nowMs,
    disciplines,
    canEdit,
    isOfficialResult,
    isLineupChecked,
    message,
    linkCopied,
    isPdfBusy,
    isReportOpen,
    setReportOpen,
    share,
    saveCalendar,
    openReport,
    guest: {
      lineup: guestLineup,
      setLineup: setGuestLineup,
      isValid: isValidGuest,
      isLinkUnknown: isGuestLinkUnknown,
      isWaiting: isGuestLinkWaiting,
      shareToken: guestShareToken,
      isLinkActive: isGuestLinkOpen,
      slots: opponentSlotsFromGuest,
    },
    captain: {
      filledLineupCount: disciplines.filter((d) =>
        d[bvmPlayers].every((name) => name.trim().length > 0),
      ).length,
      lineupCheck,
      report: isDecided ? reportState : null,
      isStillPlanned:
        tie.status === 'scheduled' &&
        disciplines.some((d) => d.sets.length > 0 || d.outcome !== 'pending'),
      goLive: () => void saveTie({ ...shownTie, status: 'live' }),
      sortLineup: canSortLineup ? () => void sortLineup() : undefined,
      saveLineup,
      saveGame,
      prepareGuestLink,
      revokeGuestLink,
      clearOpponentNames,
      resetMatch,
      updateTie,
    },
  };
}
