import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CaptainToolbar } from '../components/captain/CaptainToolbar';
import { CourtScorerDrawer } from '../components/captain/CourtScorerDrawer';
import { LineupWizardModal } from '../components/captain/LineupWizardModal';
import { OpponentLineupShareModal } from '../components/captain/OpponentLineupShareModal';
import { DataErrorCard } from '../components/layout/DataErrorCard';
import { useTodayKey } from '../components/live/useTodayKey';
import { CaptainHints } from '../components/match/CaptainHints';
import { GameList } from '../components/match/GameList';
import {
  describeCloseness,
  describeProgress,
  getGameView,
  getHeadline,
  hasContent,
} from '../components/match/gameView';
import { describeTableEffect, GroupTable } from '../components/match/GroupTable';
import { MatchHead } from '../components/match/MatchHead';
import { MatchPlace } from '../components/match/MatchPlace';
import {
  OfficialCommentList,
  useOfficialMatchUrl,
} from '../components/match/OfficialCommentList';
import { OpponentLineupPanel } from '../components/match/OpponentLineupPanel';
import { RunningGames } from '../components/match/RunningGames';
import { useMatch } from '../components/match/useMatch';
import { MatchReportModal } from '../components/report/MatchReportModal';
import { useCaptainAuth } from '../context/CaptainAuthContext';
import { useLeagueData } from '../context/LeagueDataContext';
import { useOfficialComments } from '../context/OfficialCommentsContext';
import { Button, ExternalButton, LinkButton } from '../design/Button';
import { IconDownload, IconExternal, IconLock } from '../design/icons';
import '../design/match.css';
import { MatchBoard } from '../design/MatchBoard';
import { MatchList, MatchRow } from '../design/MatchRow';
import { Notice } from '../design/Notice';
import { NumberCard } from '../design/NumberCard';
import { SectionHead } from '../design/SectionHead';
import { LoadingState } from '../design/States';
import { StatusTag } from '../design/StatusTag';
import { getHallName, getTieView } from '../design/tieView';
import type { DisciplineCode } from '../types/domain';

/** Page of one match. `?guestLineup=…` opens it for the guest team. */
export function MatchDetailPage() {
  const { tieId = '' } = useParams<{ tieId: string }>();
  const { loading, error, reload, ties, withSeasonParam } = useLeagueData();

  if (loading) return <LoadingState />;
  if (error) {
    return (
      <div className="court court--lined">
        <DataErrorCard message={error} onRetry={() => void reload()} />
      </div>
    );
  }
  if (!ties.some((tie) => tie.id === tieId)) {
    return (
      <div className="court court--lined">
        <div className="state">
          <span className="tie-cards" aria-hidden="true">
            <NumberCard tone="frame" />
            <NumberCard tone="frame" />
          </span>
          <div className="state__text">
            <h1 className="t-h1">Dieses Spiel gibt es nicht</h1>
            <p className="t-quiet">
              Der Link ist falsch, oder der Verband hat das Spiel gelöscht.
            </p>
          </div>
          <LinkButton to={withSeasonParam('/spielplan')}>Zum Spielplan</LinkButton>
        </div>
      </div>
    );
  }
  // A link to the other leg opens the same page: the key starts it anew
  return <MatchPage key={tieId} tieId={tieId} />;
}

type OpenDialog = 'lineup' | 'guest-link' | null;

function MatchPage({ tieId }: { tieId: string }) {
  const [searchParams] = useSearchParams();
  const guestToken = searchParams.get('guestLineup');
  const {
    seasonId,
    isArchivedSeason,
    withSeasonParam,
    syncStatus,
    ties,
    teams,
    rostersByTeamId,
    standingsByTeamId,
    exportTiesJson,
    importTiesJson,
    resetLocalOverrides,
  } = useLeagueData();
  const { openPinModal, lock } = useCaptainAuth();
  const { comments } = useOfficialComments();
  const officialUrl = useOfficialMatchUrl(tieId);
  const match = useMatch(tieId, guestToken);
  const todayKey = useTodayKey();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [scoredCode, setScoredCode] = useState<DisciplineCode | null>(null);

  if (!match) return null;
  const { tie, shownTie, view, team, hall, canEdit, captain, guest, disciplines } = match;
  const { state, when } = view;
  const bvmName = team?.shortName ?? view.bvm.name;

  const games = disciplines.map((d) => getGameView(d, match.nameMode));
  const running = state === 'live' ? games.filter((g) => g.state === 'live') : [];
  const others = games.filter((g) => !running.includes(g));
  const isPlanned = state === 'soon' || state === 'postponed' || state === 'waiting';
  const isToday = when.key === todayKey;
  const showGames =
    canEdit || (state !== 'cancelled' && games.some(hasContent));
  const hasGamesSection =
    (showGames && others.length > 0) || (!showGames && isPlanned);

  const standings = standingsByTeamId.get(tie.teamId);
  const tableEffect = describeTableEffect(view, standings?.rows ?? [], isArchivedSeason);
  const otherLegs = ties
    .filter(
      (t) => t.teamId === tie.teamId && t.opponentName === tie.opponentName && t.id !== tie.id,
    )
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const ownComments = comments[tie.id] ?? [];
  const scoredGame = disciplines.find((d) => d.code === scoredCode);

  const headTag =
    state === 'live' ? (
      <StatusTag kind="live">Live</StatusTag>
    ) : state === 'open' ? (
      <StatusTag>Offen</StatusTag>
    ) : state === 'postponed' ? (
      <StatusTag>Verlegt</StatusTag>
    ) : undefined;

  const pdfButton = (
    <Button
      kind="line"
      icon={<IconDownload />}
      disabled={match.isPdfBusy}
      onClick={match.openReport}
      aria-label="Spielbericht als PDF"
    >
      {match.isPdfBusy ? 'Moment' : 'Als PDF'}
    </Button>
  );

  const facts = (() => {
    switch (state) {
      case 'soon':
      case 'waiting':
      case 'postponed':
        return (
          <>
            <p className="t-h3">
              {state === 'postponed' && 'Geplant war '}
              {when.long}, {when.time}&nbsp;Uhr
            </p>
            <MatchPlace hall={hall} main onSaveCalendar={match.saveCalendar} />
          </>
        );
      case 'live':
        return (
          <div>
            <p className="t-h3">{describeProgress(games)}</p>
            <p className="t-quiet mt-1">
              Beginn war um {when.time}&nbsp;Uhr{hall && `, ${getHallName(hall)}`}
            </p>
            {!hasGamesSection && (
              <div className="match-board__actions mt-3">{pdfButton}</div>
            )}
          </div>
        );
      case 'played':
        return (
          <div>
            <p className="t-h3">
              {tie.tieWalkover
                ? 'Das ganze Spiel zählt kampflos.'
                : view.summary.usesHeadlineFallback
                  ? view.summary.decidedDisciplines === 0
                    ? 'Offizielles Endergebnis übernommen – Einzelergebnisse noch nicht eingetragen.'
                    : 'Offizielles Endergebnis von turnier.de. Die Einzelergebnisse sind nicht vollständig oder ergeben eine andere Summe.'
                  : describeCloseness(games, view)}
            </p>
            {hall && <p className="t-quiet mt-1">{getHallName(hall)}</p>}
            {!hasGamesSection && (
              <div className="match-board__actions mt-3">{pdfButton}</div>
            )}
          </div>
        );
      case 'open':
        return (
          <div>
            <p className="t-h3">
              {view.summary.decidedDisciplines > 0
                ? `Bisher ${view.summary.decidedDisciplines === 1 ? 'ist' : 'sind'} ${view.summary.decidedDisciplines} von ${disciplines.length} Spielen eingetragen.`
                : 'Sobald der Verband oder ein Kapitän das Ergebnis einträgt, steht es hier.'}
            </p>
            {hall && <p className="t-quiet mt-1">{getHallName(hall)}</p>}
            {!hasGamesSection && (
              <div className="match-board__actions mt-3">{pdfButton}</div>
            )}
          </div>
        );
      case 'cancelled':
        return (
          <div>
            <p className="t-h3">Das Spiel zählt nicht für die Tabelle.</p>
            {hall && <p className="t-quiet mt-1">{getHallName(hall)}</p>}
            {!hasGamesSection && (
              <div className="match-board__actions mt-3">{pdfButton}</div>
            )}
          </div>
        );
    }
  })();

  const commentsSection = ownComments.length > 0 && (
    <section className="court-section" aria-labelledby="match-comments">
      <SectionHead
        id="match-comments"
        title={ownComments.length === 1 ? 'Kommentar' : 'Kommentare'}
        action={
          officialUrl && (
            <ExternalButton href={officialUrl} icon={<IconExternal />}>
              turnier.de
            </ExternalButton>
          )
        }
      />
      <OfficialCommentList tieId={tie.id} hideLink />
    </section>
  );

  const showBottomCaptain = !canEdit && !isArchivedSeason && !guestToken;
  const showStandaloneOfficial = ownComments.length === 0 && officialUrl !== null;
  const putExtrasInSide = !showGames && isPlanned;

  const otherLegsSection = otherLegs.length > 0 && (
    <section className="court-section" aria-labelledby="other-leg">
      <SectionHead
        id="other-leg"
        title={
          otherLegs.every((t) => t.scheduledAt < tie.scheduledAt)
            ? 'Hinspiel'
            : 'Rückspiel'
        }
      />
      <MatchList>
        {otherLegs.map((other) => (
          <MatchRow
            key={other.id}
            view={getTieView(other, team, match.nowMs)}
            context="team"
            to={withSeasonParam(`/match/${other.id}`)}
          />
        ))}
      </MatchList>
    </section>
  );

  const emptyLineupSection = !showGames && isPlanned && (
    <section className="court-section" aria-labelledby="no-lineup">
      <SectionHead id="no-lineup" title="Aufstellung" action={pdfButton} />
      <p className="court-pad t-quiet pb-5">
        Noch nicht bekannt. Sie steht hier, sobald ein Kapitän sie einträgt.
      </p>
    </section>
  );

  return (
    <div className="court court--lined">
      <MatchHead
        backTo={withSeasonParam(`/spielplan?team=${tie.teamId}`)}
        backLabel={`Alle Spiele von ${bvmName}`}
        title={getHeadline(view, match.nowMs)}
        tag={headTag}
        when={isPlanned ? undefined : `${when.full}, ${when.time}\u00a0Uhr`}
        league={`${team?.division ?? 'BLV-NRW'}, ${tie.matchday}. Spieltag`}
        linkCopied={match.linkCopied}
        onShare={() => void match.share()}
      />

      <div className="court-split">
        <div>
          {guestToken &&
            (guest.isLinkUnknown ? (
              <section className="court-section opponent-panel" aria-live="polite">
                <div role="status">
                  <Notice title="Gegner-Link wird geprüft">
                    <p>
                      Der Link wird geprüft. Dauert das länger, bitte die
                      Internetverbindung prüfen.
                    </p>
                  </Notice>
                </div>
              </section>
            ) : (
              <OpponentLineupPanel
                tie={tie}
                seasonId={seasonId}
                guestToken={guestToken}
                isValidToken={guest.isValid}
                existingGuestLineup={guest.lineup}
                disciplines={disciplines}
                onSubmitted={guest.setLineup}
              />
            ))}

          <section className="court-section" aria-label="Spielstand">
            <MatchBoard view={view} showTime={isToday} facts={facts} />
          </section>

          {canEdit && (
            <div className="court-section court-pad py-5">
              <CaptainToolbar
                tie={shownTie}
                filledLineupCount={captain.filledLineupCount}
                guestLinkActive={guest.isLinkActive}
                guestSubmitted={Boolean(guest.lineup)}
                onOpenLineupWizard={() => setDialog('lineup')}
                onOpenOpponentShare={() =>
                  void captain.prepareGuestLink().then((ready) => {
                    if (ready) setDialog('guest-link');
                  })
                }
                onShareLiveLink={() => void match.share()}
                onResetMatch={captain.resetMatch}
                onUpdateTie={captain.updateTie}
                onExportJson={exportTiesJson}
                onImportJson={importTiesJson}
                onResetLocal={resetLocalOverrides}
              />
            </div>
          )}
          {canEdit && (
            <CaptainHints
              report={captain.report}
              onOpenReport={() => match.setReportOpen(true)}
              isRejected={syncStatus === 'sync_error'}
              adapterMode={match.adapterMode}
              onEnterPin={() => {
                lock();
                openPinModal(tie.teamId);
              }}
              isStillPlanned={captain.isStillPlanned}
              onGoLive={captain.goLive}
              lineup={captain.lineupCheck}
              onSortLineup={captain.sortLineup}
            />
          )}

          {state !== 'played' && state !== 'live' && commentsSection}
        </div>

        <div className="court-side">
          {running.length > 0 && (
            <section className="court-section" aria-labelledby="on-court">
              <SectionHead id="on-court" title="Auf dem Feld" />
              <RunningGames games={running} onEdit={canEdit ? setScoredCode : undefined} />
            </section>
          )}

          {showGames && others.length > 0 && (
            <section className="court-section" aria-labelledby="match-games">
              <SectionHead
                id="match-games"
                title={
                  running.length > 0
                    ? 'Die anderen Spiele'
                    : isPlanned && !captain.isStillPlanned
                      ? 'Aufstellung'
                      : 'Spielbericht'
                }
                action={pdfButton}
              />
              {canEdit && (
                <p className="court-pad -mt-1 pb-3">Tippe auf ein Spiel, um es zu zählen.</p>
              )}
              {guest.slots.size > 0 && (
                <p className="court-pad t-quiet -mt-1 pb-3">
                  {tie.opponentName} hat seine Aufstellung selbst eingetragen.
                </p>
              )}
              <GameList
                games={others}
                bvmSide={view.bvm.side}
                label="Alle Spiele der Begegnung"
                onEdit={canEdit ? setScoredCode : undefined}
                sentByGuest={guest.slots}
              />
            </section>
          )}

          {standings && standings.rows.length > 0 && (
            <section className="court-section" aria-labelledby="match-table">
              <SectionHead
                id="match-table"
                title={isArchivedSeason ? 'Abschlusstabelle' : 'Tabelle'}
                action={
                  <LinkButton
                    kind="line"
                    to={withSeasonParam(`/teams?team=${tie.teamId}&tab=tabelle`)}
                  >
                    Alle Zahlen
                  </LinkButton>
                }
              />
              {tableEffect && <p className="court-pad -mt-1 pb-3">{tableEffect}</p>}
              <div className="court-pad pb-5">
                <GroupTable standings={standings} opponentName={tie.opponentName} />
              </div>
            </section>
          )}

          {putExtrasInSide && emptyLineupSection}
        </div>

        <div>
          {(state === 'played' || state === 'live') && commentsSection}

          {otherLegsSection}
          {!putExtrasInSide && emptyLineupSection}

          {!isPlanned && (
            <section className="court-section" aria-labelledby="match-hall">
              <SectionHead id="match-hall" title="Halle" />
              <div className="match-place">
                <MatchPlace hall={hall} onSaveCalendar={match.saveCalendar} />
              </div>
            </section>
          )}

          {(showBottomCaptain || showStandaloneOfficial) && (
            <div className="court-section match-foot-actions">
              {showBottomCaptain && (
                <Button kind="line" icon={<IconLock />} onClick={() => openPinModal(tie.teamId)}>
                  Live-Eingabe für Kapitäne
                </Button>
              )}
              {showStandaloneOfficial && (
                <ExternalButton href={officialUrl} icon={<IconExternal />}>
                  Spiel auf turnier.de
                </ExternalButton>
              )}
            </div>
          )}
        </div>
      </div>

      {match.message && (
        <p role="status" className="page-message on-plate">
          {match.message}
        </p>
      )}

      {scoredGame && canEdit && (
        <CourtScorerDrawer
          key={scoredGame.code}
          discipline={scoredGame}
          homeTeamName={tie.homeTeamName}
          awayTeamName={tie.awayTeamName}
          isHomeBvm={tie.isHome}
          bvmTeam={team}
          allTeams={teams}
          rostersByTeamId={rostersByTeamId}
          isOfficialResult={match.isOfficialResult}
          onSave={captain.saveGame}
          onClose={() => setScoredCode(null)}
        />
      )}

      {dialog === 'lineup' && canEdit && (
        <LineupWizardModal
          disciplines={disciplines}
          homeTeamName={tie.homeTeamName}
          awayTeamName={tie.awayTeamName}
          opponentName={tie.opponentName}
          isHomeBvm={tie.isHome}
          bvmTeam={team}
          allTeams={teams}
          rostersByTeamId={rostersByTeamId}
          opponentSlotsFromGuest={guest.slots}
          checkRules={match.isLineupChecked}
          onSaveAll={captain.saveLineup}
          onClose={() => setDialog(null)}
        />
      )}

      {/* Remarks, signatures of both captains and the PDF */}
      {match.isReportOpen && (
        <MatchReportModal
          tie={shownTie}
          team={team}
          venue={match.venue}
          rostersByTeamId={rostersByTeamId}
          onClose={() => match.setReportOpen(false)}
        />
      )}

      {dialog === 'guest-link' && canEdit && guest.shareToken && (
        <OpponentLineupShareModal
          tie={tie}
          seasonId={seasonId}
          token={guest.shareToken}
          isWaiting={guest.isWaiting}
          guestLineup={guest.lineup}
          onClearGuestLineup={captain.clearOpponentNames}
          onRevokeToken={captain.revokeGuestLink}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
