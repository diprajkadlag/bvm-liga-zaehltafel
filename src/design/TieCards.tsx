import { LeafCard, NumberCard, type CardSize, type CardTone } from './NumberCard';
import type { TieSide, TieView } from './tieView';

interface TieCardsProps {
  view: TieView;
  size?: CardSize;
  /** On a page for one day the date is known: show the time instead. */
  showTime?: boolean;
}

interface CardFace {
  value: string | number | null;
  tone: CardTone;
  faded?: boolean;
}

const sideTone = (side: TieSide): CardTone => (side.isBvm ? 'bvm' : 'stock');

/**
 * Decides what hangs on the board for the state of a match: digits, day and
 * month, a dash, or empty frames. The board and the rows both use this, so a
 * state looks the same everywhere.
 */
export function getCardFaces(view: TieView): [CardFace, CardFace] {
  switch (view.state) {
    case 'live':
    case 'played':
      return [
        { value: view.home.matches, tone: sideTone(view.home), faded: view.home.lost },
        { value: view.guest.matches, tone: sideTone(view.guest), faded: view.guest.lost },
      ];
    case 'open':
    case 'waiting':
      return [
        { value: '–', tone: sideTone(view.home) },
        { value: '–', tone: sideTone(view.guest) },
      ];
    case 'cancelled':
      return [
        { value: null, tone: 'frame' },
        { value: null, tone: 'frame' },
      ];
    case 'soon':
    case 'postponed':
      return [
        { value: view.when.day, tone: 'stock' },
        { value: view.when.month, tone: 'stock' },
      ];
  }
}

/** Two cards, one on each side of the centre line. */
export function TieCards({ view, size = 'm', showTime = false }: TieCardsProps) {
  if (showTime && (view.state === 'soon' || view.state === 'waiting')) {
    return (
      <span className="tie-cards">
        <LeafCard top={view.when.time} bottom="Uhr" size={size} wide />
      </span>
    );
  }
  const [home, guest] = getCardFaces(view);
  return (
    <span className="tie-cards">
      <NumberCard size={size} {...home} />
      <NumberCard size={size} {...guest} turnDelay={0.12} />
    </span>
  );
}
