import type { ReactNode } from 'react';
import { getStateWord, type TieView } from './tieView';

/** A word on a small plate. Light = win, yellow = live, outline = the rest. */
export function StatusTag({
  kind = 'plain',
  children,
}: {
  kind?: 'win' | 'live' | 'plain';
  children: ReactNode;
}) {
  return (
    <span className="status-tag" data-kind={kind}>
      {children}
    </span>
  );
}

/** The tag for the state of a match */
export function TieTag({ view }: { view: TieView }) {
  const kind =
    view.state === 'live' ? 'live' : view.result === 'Sieg' ? 'win' : 'plain';
  return <StatusTag kind={kind}>{getStateWord(view)}</StatusTag>;
}
