import { useId, useRef, type ReactNode } from 'react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { IconButton } from './Button';
import { IconClose } from './icons';

/**
 * A sheet of card stock in front of the dark hall. On a phone it stands at the
 * lower edge, in reach of the thumb. It keeps the keyboard focus and closes
 * with Escape, with the cross and with a tap beside it.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogA11y(open, sheetRef, onClose);

  if (!open) return null;
  return (
    <div className="dialog">
      <div className="dialog__shade" onClick={onClose} aria-hidden="true" />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="dialog__sheet on-plate"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="t-h2 pt-2">
            {title}
          </h2>
          <IconButton label="Schließen" icon={<IconClose />} onClick={onClose} />
        </div>
        {children}
      </div>
    </div>
  );
}
