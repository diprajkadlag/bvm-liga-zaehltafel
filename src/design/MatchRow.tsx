import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { StatusTag } from './StatusTag';
import { TieCards } from './TieCards';
import {
  describeTie,
  getStateWord,
  splitLeague,
  type TieSide,
  type TieView,
} from './tieView';

/** Draws the centre line through all matches of a list. */
export function MatchList({
  children,
  label,
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <ul className="match-list" aria-label={label}>
      {children}
    </ul>
  );
}

interface MatchRowProps {
  view: TieView;
  /** Address of the match page, with the season parameter */
  to: string;
  /**
   * `team`: all rows belong to one team, so the date stands with the opponent.
   * `day`: all rows belong to one day, so the league and the time are shown.
   */
  context: 'team' | 'day';
}

/** One match in a list: home left, guest right, the cards on the centre line. */
export function MatchRow({ view, to, context }: MatchRowProps) {
  const { state, when } = view;

  const league = splitLeague(view.team?.division ?? '');

  const opponentMeta =
    context === 'day' ? (
      <>
        {league.name}
        <span className="max-sm:hidden"> {league.group}</span>
      </>
    ) : state === 'soon' || state === 'postponed' ? (
      `${when.weekdayLong}, ${when.time} Uhr`
    ) : (
      when.short
    );

  const renderSide = (side: TieSide) => (
    <span
      className="match-row__side"
      data-side={side.side}
      data-lost={side.lost || undefined}
    >
      <span className="match-row__name">{side.label}</span>
      {side.isBvm ? (
        state === 'live' ? (
          <span>
            <StatusTag kind="live">Live</StatusTag>
          </span>
        ) : (
          <span
            className="match-row__meta"
            data-strong={view.result === 'Sieg' || undefined}
          >
            {getStateWord(view)}
          </span>
        )
      ) : (
        <span className="match-row__meta">{opponentMeta}</span>
      )}
    </span>
  );

  return (
    <li className="match-row" data-state={state}>
      <Link to={to} className="match-row__link" aria-label={describeTie(view)}>
        {renderSide(view.home)}
        <TieCards view={view} showTime={context === 'day'} />
        {renderSide(view.guest)}
      </Link>
    </li>
  );
}
