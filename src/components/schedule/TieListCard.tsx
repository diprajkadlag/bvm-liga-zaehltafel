import { memo, useMemo, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { IconFlag } from '../../design/icons';
import { StatusTag } from '../../design/StatusTag';
import { TieCards } from '../../design/TieCards';
import {
  describeTie,
  getStateWord,
  getTieView,
  type TieSide,
} from '../../design/tieView';
import type { Team, Tie, Venue } from '../../types/domain';
import { TieNoteBadge } from './TieNoteBadge';

interface TieListCardProps {
  tie: Tie;
  team?: Team;
  venue?: Venue;
  nowMs: number;
  rowRef?: Ref<HTMLLIElement>;
}

/**
 * Compact single-row match for Liste view: home left, guest right,
 * score cards or date cards on the vertical centre line.
 */
// `memo`: a list that grows does not draw its first rows again
export const TieListCard = memo(function TieListCard({
  tie,
  team,
  venue,
  nowMs,
  rowRef,
}: TieListCardProps) {
  const { myTeamId, withSeasonParam } = useLeagueData();
  const view = useMemo(() => getTieView(tie, team, nowMs), [tie, team, nowMs]);
  const isMyTeam = myTeamId !== null && tie.teamId === myTeamId;
  const displayVenue = tie.venueOverride ?? venue;
  const { state, when } = view;

  const opponentMeta =
    state === 'soon' || state === 'postponed'
      ? `${when.weekday}, ${when.time} Uhr`
      : when.short;

  const renderSide = (side: TieSide) => (
    <span
      className="match-row__side"
      data-side={side.side}
      data-lost={side.lost || undefined}
    >
      <span className="match-row__name sp-team-wrap" lang="de">
        {side.label}
      </span>
      {side.isBvm ? (
        <span className="sp-list-meta-line">
          {state === 'live' ? (
            <StatusTag kind="live">Live</StatusTag>
          ) : (
            <span
              className="match-row__meta sp-list-row-flag"
              data-strong={view.result === 'Sieg' || undefined}
            >
              {isMyTeam && <IconFlag filled />}
              <span>{getStateWord(view)}</span>
            </span>
          )}
          <TieNoteBadge tie={tie} />
        </span>
      ) : (
        <span className="match-row__meta">
          {opponentMeta}
          {displayVenue?.city && (
            <span className="max-sm:hidden">, {displayVenue.city}</span>
          )}
        </span>
      )}
    </span>
  );

  return (
    <li ref={rowRef} className="match-row" data-state={state} data-tie-id={tie.id}>
      <Link
        to={withSeasonParam(`/match/${tie.id}`)}
        className="match-row__link"
        aria-label={describeTie(view)}
      >
        {renderSide(view.home)}
        <TieCards view={view} showTime={false} />
        {renderSide(view.guest)}
      </Link>
    </li>
  );
});
