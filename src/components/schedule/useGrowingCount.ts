import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { useSavedScrollY } from '../layout/usePageChange';

const STEP = 12;

/** Matches of one team. Such a short list is drawn in one step. */
export const SHORT_LIST = 20;

/**
 * Number of matches that a long list draws now. It starts with the matches of
 * the first screen (after "back": down to the old position) and grows in small
 * steps, so a slow phone shows the page early. Soon all matches are in the page,
 * because the search of the browser and the print need them.
 */
export function useGrowingCount(
  total: number,
  listKey: string,
  heightPerMatch: number,
): number {
  const savedY = useSavedScrollY();
  const matchesDownTo = (y: number) =>
    Math.ceil((y + window.innerHeight) / heightPerMatch);
  const [drawn, setDrawn] = useState(() => ({
    listKey,
    count: matchesDownTo(savedY),
  }));
  // Another filter gives a new list
  const count = drawn.listKey === listKey ? drawn.count : matchesDownTo(0);
  const isComplete = total <= SHORT_LIST || count >= total;

  useEffect(() => {
    if (isComplete) return;
    const timer = window.setTimeout(() =>
      setDrawn({ listKey, count: count + STEP }),
    );
    // A print does not wait for the next steps
    const drawAll = () => flushSync(() => setDrawn({ listKey, count: total }));
    window.addEventListener('beforeprint', drawAll);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeprint', drawAll);
    };
  }, [isComplete, listKey, count, total]);

  return isComplete ? total : count;
}
