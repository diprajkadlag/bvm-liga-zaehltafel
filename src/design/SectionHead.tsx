import type { ReactNode } from 'react';

/** The heading of a section with at most one action beside it. */
export function SectionHead({
  title,
  id,
  action,
  level = 2,
}: {
  title: ReactNode;
  id?: string;
  action?: ReactNode;
  level?: 2 | 3;
}) {
  const Tag = level === 2 ? 'h2' : 'h3';
  return (
    <div className="section-head">
      <Tag id={id} className={level === 2 ? 't-h2' : 't-h3'}>
        {title}
      </Tag>
      {action}
    </div>
  );
}
