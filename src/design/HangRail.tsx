import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export interface HangRailItem {
  key: string;
  /** What the card means, for screen readers: "BVM 7, Kreisliga Nord 1" */
  label: string;
  /** A `NumberCard` or `LeafCard` with `rings` */
  card: ReactNode;
  to: string;
  current: boolean;
  /** Draws a line before this card: a new group starts here */
  startsGroup?: boolean;
}

/**
 * The choice at the top of a page. The cards hang on the line below the header.
 * The chosen card is larger and hangs lower. The rail scrolls sideways and
 * starts with the chosen card in the middle.
 */
export function HangRail({
  label,
  items,
}: {
  label: string;
  items: HangRailItem[];
}) {
  const railRef = useRef<HTMLUListElement>(null);
  const currentKey = items.find((item) => item.current)?.key;

  useLayoutEffect(() => {
    const rail = railRef.current;
    const card = rail?.querySelector<HTMLElement>('[aria-current]');
    if (!rail || !card) return;
    const railBox = rail.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    rail.scrollLeft +=
      cardBox.left - railBox.left - (railBox.width - cardBox.width) / 2;
  }, [currentKey, items.length]);

  return (
    <nav aria-label={label} className="hang-rail-box">
      <ul className="hang-rail" ref={railRef}>
        {items.map((item) => (
          <li
            key={item.key}
            className="hang-rail__item"
            data-group={item.startsGroup || undefined}
          >
            <Link
              to={item.to}
              replace
              className="hang-rail__card"
              aria-label={item.label}
              aria-current={item.current ? 'true' : undefined}
            >
              {item.card}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
