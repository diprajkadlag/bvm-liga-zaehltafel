import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { IconCheck, IconChevronDown, IconShare } from '../../design/icons';

/** The way back, one sentence that says what happened, then the date and the league. */
export function MatchHead({
  backTo,
  backLabel,
  title,
  tag,
  when,
  league,
  linkCopied,
  onShare,
}: {
  backTo: string;
  backLabel: string;
  title: string;
  tag?: ReactNode;
  when?: string;
  league: string;
  linkCopied: boolean;
  onShare: () => void;
}) {
  return (
    <header className="page-head match-head">
      <div className="match-head__bar no-print">
        <Link to={backTo} className="text-btn">
          <IconChevronDown className="rotate-90" />
          <span>{backLabel}</span>
        </Link>
        <button type="button" className="text-btn" onClick={onShare}>
          {linkCopied ? <IconCheck /> : <IconShare />}
          <span>{linkCopied ? 'Link kopiert' : 'Teilen'}</span>
        </button>
      </div>
      <div className="match-head__line">
        <h1 className="t-h1">{title}</h1>
        {tag}
      </div>
      <div className="match-head__meta">
        {when && <p>{when}</p>}
        <p className={when ? 't-quiet' : undefined}>{league}</p>
      </div>
    </header>
  );
}
