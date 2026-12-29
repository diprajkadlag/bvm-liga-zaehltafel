import type { ReactNode } from 'react';
import { Button } from './Button';
import { NumberCard } from './NumberCard';

function StateFrame({
  cards,
  title,
  children,
  action,
  role,
  titleTag: Title = 'p',
}: {
  cards: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  role?: 'alert' | 'status';
  titleTag?: 'p' | 'h1';
}) {
  return (
    <div className="state" role={role}>
      <span className="tie-cards" aria-hidden="true">
        {cards}
      </span>
      <div className="state__text">
        <Title className="t-h3">{title}</Title>
        {children && <div className="t-quiet">{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** Nothing to show here. The text says why, and the action says what to do. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <StateFrame
      cards={
        <>
          <NumberCard tone="frame" />
          <NumberCard tone="frame" />
        </>
      }
      title={title}
      action={action}
    >
      {children}
    </StateFrame>
  );
}

/** Something failed. The text says what happened, the button tries again. */
export function ErrorState({
  title = 'Spieldaten konnten nicht geladen werden',
  detail,
  onRetry,
  wholePage = false,
}: {
  title?: ReactNode;
  detail?: ReactNode;
  onRetry?: () => void;
  /** Nothing else is on the page: the title becomes its main heading */
  wholePage?: boolean;
}) {
  return (
    <StateFrame
      role="alert"
      titleTag={wholePage ? 'h1' : 'p'}
      cards={
        <>
          <NumberCard value="–" />
          <NumberCard value="–" />
        </>
      }
      title={title}
      action={onRetry && <Button onClick={onRetry}>Erneut versuchen</Button>}
    >
      <p>
        {detail ??
          'Meistens hilft ein neuer Versuch. Bleibt die Meldung, schreib uns bitte über „Feedback & More“.'}
      </p>
    </StateFrame>
  );
}

/** Blank cards on the board while the data is on its way. Nothing moves. */
export function LoadingState() {
  return (
    <div role="status" className="min-h-dvh">
      <span className="visually-hidden">Spieldaten werden geladen</span>
      <div className="match-board" aria-hidden="true">
        <div className="match-board__names">
          <div className="match-board__name min-h-14" data-side="home" />
          <div className="match-board__name min-h-14" data-side="guest" />
        </div>
        <div className="match-board__body">
          <div className="match-board__court">
            <div className="match-board__half" data-side="home">
              <NumberCard size="xl" rings />
            </div>
            <div className="match-board__half" data-side="guest">
              <NumberCard size="xl" rings />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
