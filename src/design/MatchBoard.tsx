import type { ReactNode } from 'react';
import { TeamClubCrest } from '../components/brand/TeamClubCrest';
import { LeafCard, NumberCard, type CardTone } from './NumberCard';
import { getCardFaces } from './TieCards';
import { describeTie, type TieSide, type TieView } from './tieView';

interface BoardCard {
  value: string | number | null;
  tone?: CardTone;
  faded?: boolean;
}

interface BoardProps {
  /** Text at the top left, for example the league */
  head?: ReactNode;
  /** A tag at the top right, for example "Live" */
  tag?: ReactNode;
  /** Text above the left and the right card */
  names: [ReactNode, ReactNode];
  /** This side lost: its name is not bold */
  lost?: [boolean, boolean];
  /** Two cards, or one wide card with a time */
  cards: [BoardCard, BoardCard] | { top: string; bottom: string };
  /** Small lines below the cards, for example sets and points */
  sums?: [ReactNode, ReactNode];
  /** Time, hall and buttons. On a wide board they stand beside the cards. */
  facts?: ReactNode;
  live?: boolean;
  /** One sentence with the content of the cards for screen readers */
  label: string;
}

/**
 * The big Zähltafel. Two cards hang on the service line, the centre line
 * separates home and guest. One board per page. Its cards turn once when the
 * page opens, and later only when a value changes.
 */
export function Board({
  head,
  tag,
  names,
  lost = [false, false],
  cards,
  sums,
  facts,
  live = false,
  label,
}: BoardProps) {
  return (
    <div className="match-board" data-state={live ? 'live' : undefined}>
      {(head || tag) && (
        <div className="match-board__head">
          <span className="min-w-0">{head}</span>
          {tag}
        </div>
      )}
      <div className="match-board__names">
        <div className="match-board__name" data-side="home" data-lost={lost[0] || undefined}>
          {names[0]}
        </div>
        <div className="match-board__name" data-side="guest" data-lost={lost[1] || undefined}>
          {names[1]}
        </div>
      </div>
      <div className="match-board__body">
        <div className="match-board__court">
          <p className="visually-hidden">{label}</p>
          {Array.isArray(cards) ? (
            <>
              <div className="match-board__half" data-side="home">
                <NumberCard {...cards[0]} size="xl" rings turnOnLoad turnDelay={0.25} />
                {sums && <div className="match-board__sums">{sums[0]}</div>}
              </div>
              <div className="match-board__half" data-side="guest">
                <NumberCard {...cards[1]} size="xl" rings turnOnLoad turnDelay={0.4} />
                {sums && <div className="match-board__sums">{sums[1]}</div>}
              </div>
            </>
          ) : (
            <div className="match-board__wide">
              <LeafCard top={cards.top} bottom={cards.bottom} size="xl" rings wide />
            </div>
          )}
        </div>
        {facts && <div className="match-board__facts">{facts}</div>}
      </div>
    </div>
  );
}

function BoardName({ side }: { side: TieSide }) {
  return (
    <>
      <TeamClubCrest teamName={side.name} size="sm" />
      <span>{side.name}</span>
    </>
  );
}

function Sums({ side }: { side: TieSide }) {
  return (
    <>
      <b>{side.sets}</b> Sätze
      <br />
      <b>{side.points}</b> Bälle
    </>
  );
}

interface MatchBoardProps {
  view: TieView;
  head?: ReactNode;
  tag?: ReactNode;
  facts?: ReactNode;
  /** The match is today: show the time, not the date. */
  showTime?: boolean;
}

/** The big board for one match. */
export function MatchBoard({ view, head, tag, facts, showTime = false }: MatchBoardProps) {
  const counted =
    (view.state === 'live' || view.state === 'played') &&
    !view.summary.usesHeadlineFallback;
  return (
    <Board
      head={head}
      tag={tag}
      names={[
        <BoardName key="home" side={view.home} />,
        <BoardName key="guest" side={view.guest} />,
      ]}
      lost={[view.home.lost, view.guest.lost]}
      cards={
        showTime && view.state === 'soon'
          ? { top: view.when.time, bottom: 'Uhr' }
          : getCardFaces(view)
      }
      sums={
        counted
          ? [
              <Sums key="home" side={view.home} />,
              <Sums key="guest" side={view.guest} />,
            ]
          : undefined
      }
      facts={facts}
      live={view.state === 'live'}
      label={describeTie(view)}
    />
  );
}
