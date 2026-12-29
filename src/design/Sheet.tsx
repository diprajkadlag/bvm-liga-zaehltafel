import type { ReactNode } from 'react';

/**
 * A light ground for long text. It also carries the pages that still show parts
 * of the old design: remove the sheet when you rebuild such a page.
 */
export function Sheet({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`sheet on-plate ${className}`}>{children}</div>;
}
