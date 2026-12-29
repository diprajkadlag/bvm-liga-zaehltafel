import { Component, type ReactNode } from 'react';
import { Button } from '../../design/Button';
import { NumberCard } from '../../design/NumberCard';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

/**
 * Shows a message with a reload button instead of a white page when a part of
 * the app fails, for example when a page was never opened online before and the
 * device is offline now.
 */
export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    console.error('[app] Seite konnte nicht angezeigt werden:', error);
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    return (
      <div role="alert" className="grid min-h-dvh content-center gap-5 p-6">
        <span className="tie-cards" aria-hidden="true">
          <NumberCard value="–" size="l" />
          <NumberCard value="–" size="l" />
        </span>
        <div className="grid max-w-prose gap-2">
          <h1 className="t-h1">Diese Seite ist nicht da</h1>
          <p>
            {isOffline
              ? 'Du bist offline, und diese Seite ist auf dem Gerät noch nicht gespeichert. Verbinde dich mit dem Internet und lade neu.'
              : 'Lade die App neu. Das hilft fast immer.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => window.location.reload()}>Neu laden</Button>
          <Button
            kind="line"
            onClick={() => {
              window.location.hash = '#/teams';
              window.location.reload();
            }}
          >
            Zur Startseite
          </Button>
        </div>
      </div>
    );
  }
}
