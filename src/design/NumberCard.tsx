import { useState, type CSSProperties } from 'react';

export type CardTone = 'stock' | 'bvm' | 'live' | 'frame';
export type CardSize = 's' | 'm' | 'l' | 'xl';

interface NumberCardProps {
  /** Digits, a team code or a short word. Without a value the card is blank. */
  value?: string | number | null;
  /** `bvm` for the BVM side, `live` for a running set, `frame` for "no card". */
  tone?: CardTone;
  size?: CardSize;
  /** The side that lost: grey print. */
  faded?: boolean;
  /** Hangs on the line above. Only for large cards and for the rail. */
  rings?: boolean;
  /** Digits of a set take the size of two digits, so "21" and "8" match. */
  twoDigits?: boolean;
  /** Turns once from a blank card to the value. Only for the main board. */
  turnOnLoad?: boolean;
  /** Seconds before the card falls: home 0, guest 0.12. */
  turnDelay?: number;
  className?: string;
  style?: CSSProperties;
}

type Fit = 'one' | 'two' | 'code' | 'word' | 'long';

/** Chooses the size of the print, so that every text fills the card. */
function fitOf(text: string, twoDigits: boolean): Fit {
  if (/^\d{2}$/.test(text)) return 'two';
  if (/^\d$/.test(text)) return twoDigits ? 'two' : 'one';
  if (/^[A-Z]\d$/.test(text)) return 'code';
  if (text === '–') return 'two';
  return text.length > 3 ? 'long' : 'word';
}

/**
 * One card of the Zähltafel. When the value changes, the upper half falls over
 * the lower half. The card is a picture for the eye: the text for a screen
 * reader belongs to the parent (see `TieCards`).
 */
export function NumberCard({
  value,
  tone = 'stock',
  size = 'm',
  faded = false,
  rings = false,
  twoDigits = false,
  turnOnLoad = false,
  turnDelay = 0,
  className,
  style,
}: NumberCardProps) {
  const text = value === null || value === undefined ? '' : String(value);
  const [shown, setShown] = useState(text);
  const [turn, setTurn] = useState<{ from: string; id: number } | null>(
    turnOnLoad && text !== '' ? { from: '', id: 0 } : null,
  );

  // A new value starts a new turn from the old value
  if (shown !== text) {
    setShown(text);
    setTurn({ from: shown, id: (turn?.id ?? 0) + 1 });
  }

  return (
    <span
      className={`number-card ${className ?? ''}`}
      data-size={size}
      data-tone={tone}
      data-faded={faded || undefined}
      style={style}
      aria-hidden="true"
    >
      {rings && <CardRings />}
      <span className="number-card__face" data-fit={fitOf(text, twoDigits)}>
        {text}
      </span>
      {turn && (
        <>
          <span
            className="number-card__old"
            data-fit={fitOf(turn.from, twoDigits)}
          >
            {turn.from}
          </span>
          <span
            key={turn.id}
            className="number-card__flap"
            style={{ '--turn-delay': `${turnDelay}s` } as CSSProperties}
            onAnimationEnd={() => setTurn(null)}
          >
            <span
              className="number-card__front"
              data-fit={fitOf(turn.from, twoDigits)}
            >
              {turn.from}
            </span>
            <span
              className="number-card__back"
              data-fit={fitOf(text, twoDigits)}
            >
              {text}
            </span>
          </span>
        </>
      )}
    </span>
  );
}

function CardRings() {
  return (
    <>
      <span className="number-card__ring" />
      <span className="number-card__ring" />
    </>
  );
}

const isLongWord = (text: string) => /^\D{4,}$/.test(text);

interface LeafCardProps {
  /** Upper half, for example "19" or "17:00" */
  top: string;
  /** Lower half, for example "Dez" or "Uhr" */
  bottom: string;
  /** `live` marks a day with a running match */
  tone?: 'stock' | 'live';
  size?: CardSize;
  rings?: boolean;
  /** One wide card in the place of a pair */
  wide?: boolean;
  /** A small tab at the lower edge: my team plays on this day */
  tab?: boolean;
  className?: string;
}

/**
 * A card with one text in each half. It shows a plan (a day, a time) and never
 * a score: the digits of a score always go across the fold.
 */
export function LeafCard({
  top,
  bottom,
  tone = 'stock',
  size = 'm',
  rings = false,
  wide = false,
  tab = false,
  className,
}: LeafCardProps) {
  return (
    <span
      className={`number-card ${className ?? ''}`}
      data-size={size}
      data-tone={tone}
      data-wide={wide || undefined}
      aria-hidden="true"
    >
      {rings && <CardRings />}
      <span className="number-card__leaf">
        <span data-long={isLongWord(top) || undefined}>{top}</span>
        <span data-long={isLongWord(bottom) || undefined}>{bottom}</span>
      </span>
      {tab && <span className="number-card__tab" />}
    </span>
  );
}
