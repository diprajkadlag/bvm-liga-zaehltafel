import { useOfficialComments } from '../../context/OfficialCommentsContext';
import { IconFeedback } from '../../design/icons';
import { collectTieNotes } from '../../domain/tieNotes';
import type { Tie } from '../../types/domain';

/** Number of remarks and turnier.de comments that wait on the match page. */
export function TieNoteBadge({ tie }: { tie: Tie }) {
  const { comments } = useOfficialComments();
  const count = collectTieNotes(tie).length + (comments[tie.id]?.length ?? 0);
  if (count === 0) return null;

  const label =
    count === 1
      ? '1 Kommentar oder Hinweis'
      : `${count} Kommentare und Hinweise`;
  return (
    <span className="sp-note-badge" title={label}>
      <IconFeedback />
      <span aria-hidden="true">{count}</span>
      <span className="visually-hidden">{label}</span>
    </span>
  );
}
