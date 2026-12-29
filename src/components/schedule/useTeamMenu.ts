import { useEffect, useRef, useState } from 'react';

/**
 * State and keyboard of a team menu: the arrow keys move through the list, and
 * after Escape or a choice the focus is on the button of the menu again.
 */
export function useTeamMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        return;
      }
      const options = Array.from(
        rootRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [],
      );
      const current = options.findIndex((o) => o === document.activeElement);
      const last = options.length - 1;
      const next = {
        ArrowDown: Math.min(current + 1, last),
        ArrowUp: Math.max(current - 1, 0),
        Home: 0,
        End: last,
      }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      options[next]?.focus();
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return { open, setOpen, close, rootRef, buttonRef };
}
