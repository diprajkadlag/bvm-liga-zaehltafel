import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import '../../design/captain.css';
import { IconButton } from '../../design/Button';
import { IconClose } from '../../design/icons';
import { useDialogA11y } from '../../design/useDialogA11y';
import { usePageStandsStill, useVisibleArea } from './useStage';

interface StageProps {
  title: ReactNode;
  /** One short line below the title, for example "Gespeichert" */
  status?: ReactNode;
  statusState?: 'idle' | 'saving' | 'saved' | 'unsaved';
  /** A control in the bar, beside the cross */
  controls?: ReactNode;
  /** The choice of the view, below the bar */
  tabs?: ReactNode;
  /** The main action, at the lower edge in reach of the thumb */
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A full screen for one job of the captain: count a game, or enter the lineup.
 * Nothing else is in reach, so a wrong tap cannot leave the job. The cross, the
 * key Escape and the "back" gesture of the phone close it.
 */
export function Stage({
  title,
  status,
  statusState = 'idle',
  controls,
  tabs,
  footer,
  onClose,
  children,
}: StageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useDialogA11y(true, stageRef, onClose);
  useVisibleArea(stageRef);
  usePageStandsStill();
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  return createPortal(
    <div
      ref={stageRef}
      className="stage"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <header className="stage__head">
        <div className="stage__bar">
          <div className="stage__title">
            <h2 id={titleId} ref={titleRef} tabIndex={-1}>
              {title}
            </h2>
            {status && (
              <p
                className="stage__status"
                data-state={statusState}
                role="status"
                aria-live="polite"
              >
                {status}
              </p>
            )}
          </div>
          {controls && <div className="stage__controls">{controls}</div>}
          <IconButton
            className="stage__close"
            label="Schließen"
            icon={<IconClose />}
            onClick={onClose}
          />
        </div>
        {tabs && <div className="stage__tabs">{tabs}</div>}
      </header>
      {children}
      {footer && (
        <footer className="stage__foot">
          <div className="stage__foot-inner">{footer}</div>
        </footer>
      )}
    </div>,
    document.body,
  );
}
