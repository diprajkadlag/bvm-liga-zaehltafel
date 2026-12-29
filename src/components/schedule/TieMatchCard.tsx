import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { useOfficialComments } from '../../context/OfficialCommentsContext';
import { DisciplineList } from '../../design/DisciplineRow';
import {
  IconCalendarAdd,
  IconChevronDown,
  IconFeedback,
  IconFlag,
  IconPin,
} from '../../design/icons';
import { TieTag } from '../../design/StatusTag';
import { TieCards } from '../../design/TieCards';
import {
  countText,
  describeTie,
  getHallName,
  getTieView,
  type TieSide,
} from '../../design/tieView';
import { collectTieNotes } from '../../domain/tieNotes';
import { buildGoogleMapsUrl } from '../../domain/timezone';
import {
  getDisciplineOrderForTie,
  type DisciplineMatch,
  type Team,
  type Tie,
  type Venue,
} from '../../types/domain';
import { buildSingleTieIcs, downloadIcsFile } from '../../utils/icsExport';
import { TeamClubCrest } from '../brand/TeamClubCrest';
import { OfficialCommentList } from '../match/OfficialCommentList';
import { formatVenueAddressRest } from './scheduleState';

interface TieMatchCardProps {
  tie: Tie;
  team?: Team;
  venue?: Venue;
  nowMs: number;
  /** Under a day heading the date is known: show the time card for coming matches. */
  showTime?: boolean;
}

/**
 * Rich match entry for Karten and Kalender views: home left, guest right,
 * cards on the centre line, hall and full turnier.de comments below.
 */
// `memo`: a list that grows does not draw its first cards again
export const TieMatchCard = memo(function TieMatchCard({
  tie,
  team,
  venue,
  nowMs,
  showTime = true,
}: TieMatchCardProps) {
  const { clubConfig, seasonId, myTeamId, withSeasonParam } = useLeagueData();
  const { comments } = useOfficialComments();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);

  const view = useMemo(() => getTieView(tie, team, nowMs), [tie, team, nowMs]);
  const isMyTeam = myTeamId !== null && tie.teamId === myTeamId;
  const displayVenue = tie.venueOverride ?? venue;
  const playerNameMode = clubConfig?.privacy.playerNameMode ?? 'full';
  const matchTo = withSeasonParam(`/match/${tie.id}`);

  const notes = useMemo(() => collectTieNotes(tie), [tie]);
  const commentCount = comments[tie.id]?.length ?? 0;

  const orderedDisciplines = useMemo<DisciplineMatch[]>(() => {
    const order = getDisciplineOrderForTie(tie, team?.scoringFormat);
    const byCode = new Map(tie.disciplines.map((d) => [d.code, d]));
    return order
      .map((code) => byCode.get(code))
      .filter((d): d is DisciplineMatch => Boolean(d));
  }, [tie, team?.scoringFormat]);

  const hasDisciplineDetails = useMemo(
    () =>
      orderedDisciplines.some(
        (d) =>
          d.sets.length > 0 ||
          d.outcome !== 'pending' ||
          d.homePlayers.some((p) => p.trim() !== '') ||
          d.awayPlayers.some((p) => p.trim() !== ''),
      ),
    [orderedDisciplines],
  );

  const showSums =
    (view.state === 'played' || view.state === 'live') &&
    !view.summary.usesHeadlineFallback;
  const isUpcoming = view.state === 'soon' || view.state === 'postponed';

  const handleDownloadIcs = () => {
    downloadIcsFile(
      `bvm-liga-${tie.id}.ics`,
      buildSingleTieIcs({ tie, team, venue: displayVenue, seasonId }),
    );
  };

  const renderSide = (side: TieSide) => (
    <span
      className="sp-card__side"
      data-side={side.side}
      data-lost={side.lost || undefined}
    >
      <span className="sp-card__team">
        <TeamClubCrest
          teamName={side.name}
          size="xs"
          className="max-[359px]:hidden"
        />
        <span className="sp-card__team-name" lang="de">
          {side.name}
        </span>
      </span>
      {showSums && (
        <span className="sp-card__sub">
          <b>{side.sets}</b> Sätze, <b>{side.points}</b> Bälle
        </span>
      )}
    </span>
  );

  return (
    <article
      className="sp-card"
      data-state={view.state}
      data-tie-id={tie.id}
    >
      <div className="sp-card__meta">
        <span className="sp-card__league">
          {isMyTeam && <IconFlag filled />}
          <span>
            {team
              ? `${team.division}, ${tie.matchday}. Spieltag`
              : `${tie.matchday}. Spieltag`}
          </span>
        </span>
        <TieTag view={view} />
      </div>

      <Link
        to={matchTo}
        className="sp-card__matchup"
        aria-label={describeTie(view)}
      >
        {renderSide(view.home)}
        <TieCards view={view} size="m" showTime={showTime} />
        {renderSide(view.guest)}
      </Link>

      {notes.length > 0 && (
        <div className="sp-card__notes on-plate">
          {notes.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}

      <div className="sp-card__foot">
        {displayVenue ? (() => {
          const hallName = getHallName(displayVenue);
          const rest = formatVenueAddressRest(
            hallName,
            displayVenue.street,
            displayVenue.postalCode,
            displayVenue.city,
          );
          return (
            <p className="sp-card__venue">
              <strong>{hallName}</strong>
              {rest ? `, ${rest}` : ''}
            </p>
          );
        })() : (
          <p className="sp-card__venue">Spielort steht noch nicht fest</p>
        )}

        <div className="sp-card__actions">
          <Link
            to={matchTo}
            className="sp-action sp-action--primary"
          >
            {view.state === 'played' || view.state === 'live'
              ? 'Spielbericht'
              : 'Zum Spiel'}
          </Link>

          {hasDisciplineDetails && (
            <button
              type="button"
              className="sp-action"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((prev) => !prev)}
            >
              <IconChevronDown
                className={detailsOpen ? 'rotate-180' : undefined}
              />
              <span>{detailsOpen ? 'Weniger' : 'Einzelspiele'}</span>
            </button>
          )}

          {commentCount > 0 && (
            <button
              type="button"
              className="sp-action"
              aria-expanded={commentsOpen}
              onClick={() => setCommentsOpen((prev) => !prev)}
            >
              <IconFeedback />
              <span>{countText(commentCount, 'Kommentar', 'Kommentare')}</span>
            </button>
          )}

          {isUpcoming && displayVenue && (
            <a
              href={buildGoogleMapsUrl(displayVenue)}
              target="_blank"
              rel="noopener noreferrer"
              className="sp-action"
            >
              <IconPin />
              <span>Route</span>
            </a>
          )}

          {isUpcoming && (
            <button
              type="button"
              className="sp-action"
              onClick={handleDownloadIcs}
            >
              <IconCalendarAdd />
              <span>Kalender</span>
            </button>
          )}
        </div>
      </div>

      {detailsOpen && hasDisciplineDetails && (
        <div className="sp-card__expand">
          <DisciplineList
            matches={orderedDisciplines}
            playerNameMode={playerNameMode}
            label={`Einzelspiele ${tie.homeTeamName} gegen ${tie.awayTeamName}`}
          />
        </div>
      )}

      {commentsOpen && commentCount > 0 && (
        <div className="sp-card__expand">
          <OfficialCommentList tieId={tie.id} />
        </div>
      )}
    </article>
  );
});
