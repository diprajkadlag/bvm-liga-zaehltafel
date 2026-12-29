import { useEffect } from 'react';
import { ErrorState } from '../../design/States';

/** Shown on every page when the match data did not arrive. */
export function DataErrorCard({
  message,
  onRetry,
}: {
  /** Technical reason, only for the browser console */
  message: string;
  onRetry: () => void;
}) {
  useEffect(() => {
    console.warn('[data] Spieldaten nicht geladen:', message);
  }, [message]);

  return (
    <ErrorState
      title="Spieldaten konnten nicht geladen werden"
      detail={
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'Du bist offline und die Spieldaten sind auf dem Gerät noch nicht gespeichert.'
          : 'Meistens hilft ein neuer Versuch. Bleibt die Meldung, schreib uns bitte über „Feedback & More“.'
      }
      onRetry={onRetry}
      wholePage
    />
  );
}
