import { useOfficialComments } from '../../context/OfficialCommentsContext';
import { ExternalButton } from '../../design/Button';
import { IconExternal } from '../../design/icons';
import { getDateParts } from '../../design/tieView';

/** The page of a match on turnier.de, `null` when the number is not known */
export function useOfficialMatchUrl(tieId: string): string | null {
  const { matchUrl } = useOfficialComments();
  const matchNumber = /-m(\d+)$/.exec(tieId)?.[1];
  return matchUrl && matchNumber ? `${matchUrl}${matchNumber}` : null;
}

/** All comments below a match on turnier.de in full length, newest first. */
export function OfficialCommentList({
  tieId,
  hideLink = false,
}: {
  tieId: string;
  /** The link to turnier.de already stands beside the heading */
  hideLink?: boolean;
}) {
  const { comments } = useOfficialComments();
  const url = useOfficialMatchUrl(tieId);

  return (
    <div className="comments on-plate">
      <ol className="comments__list">
        {(comments[tieId] ?? []).map((comment) => {
          const { full, time } = getDateParts(comment.postedAt);
          return (
            <li key={`${comment.postedAt}-${comment.text}`}>
              <p className="comments__author">{comment.author}</p>
              <time dateTime={comment.postedAt} className="t-small t-quiet">
                {full}, {time}&nbsp;Uhr
              </time>
              <p className="comments__text" lang="de">
                {comment.text}
              </p>
            </li>
          );
        })}
      </ol>
      {url && !hideLink && (
        <ExternalButton href={url} icon={<IconExternal />} className="mt-4">
          Spiel auf turnier.de
        </ExternalButton>
      )}
    </div>
  );
}
