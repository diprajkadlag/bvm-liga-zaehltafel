import type { ReactNode } from 'react';
import { IconAlert, IconCheck } from './icons';

/**
 * A message on a light plate. The icon and the words carry the meaning, never a
 * colour alone: `ok` has a tick, `error` a warning sign, `info` no icon.
 */
export function Notice({
  kind = 'info',
  title,
  children,
  className = '',
}: {
  kind?: 'ok' | 'error' | 'info';
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`notice on-plate ${className}`}>
      {kind === 'ok' && <IconCheck />}
      {kind === 'error' && <IconAlert />}
      <div className="min-w-0 flex-1">
        <p className="notice__title">{title}</p>
        {children && <div className="notice__text">{children}</div>}
      </div>
    </div>
  );
}
