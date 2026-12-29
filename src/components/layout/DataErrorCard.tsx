import { ErrorState } from '../../design/States';

/** Shown on every page when the match data did not arrive. */
export function DataErrorCard({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return <ErrorState message={message} onRetry={onRetry} wholePage />;
}
