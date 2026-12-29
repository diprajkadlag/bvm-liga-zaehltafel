import { useEffect, useRef, type RefObject } from 'react';
import { useIsPresent } from 'motion/react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.offsetParent !== null,
  );
}

interface OpenDialog {
  close: () => void;
}

// Open dialogs, the newest one last. Only the newest one reacts to keys, so
// Escape closes one dialog and not the dialog below it as well.
const openDialogs: OpenDialog[] = [];

// Each open dialog has an entry of its own in the history of the browser. So the
// back key of a phone closes the newest dialog, and the page stays.
const DIALOG_COUNT = 'openDialogs';
let isRemovingEntries = false;
let scrollModeOfPage: ScrollRestoration | null = null;

function countDialogEntries(): number {
  const count: unknown = window.history.state?.[DIALOG_COUNT];
  return typeof count === 'number' ? count : 0;
}

function syncHistoryEntries(): void {
  // A test can end before this timer
  if (typeof window === 'undefined' || isRemovingEntries) return;
  const current = countDialogEntries();
  const wanted = openDialogs.length;
  if (current > wanted) {
    isRemovingEntries = true;
    window.history.go(wanted - current);
    return;
  }
  if (current === 0 && wanted > 0) {
    // Without this the browser scrolls the page when the dialog closes
    scrollModeOfPage ??= window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
  } else if (wanted === 0 && scrollModeOfPage !== null) {
    window.history.scrollRestoration = scrollModeOfPage;
    scrollModeOfPage = null;
  }
  for (let count = current + 1; count <= wanted; count++) {
    // The rest of the state stays, so the router still sees the same page
    window.history.pushState(
      { ...window.history.state, [DIALOG_COUNT]: count },
      '',
    );
  }
}

function handlePopState(): void {
  if (isRemovingEntries) {
    isRemovingEntries = false;
  } else {
    const closing = openDialogs.slice(countDialogEntries()).reverse();
    for (const dialog of closing) dialog.close();
  }
  // A dialog can ask first and stay open. Then it gets its entry back.
  window.setTimeout(syncHistoryEntries, 0);
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', handlePopState);
}

/**
 * Shared accessibility hook for modals and drawers:
 * - Saves previously focused element and restores it on close.
 * - Moves focus into the dialog on open (first focusable or dialog container).
 * - Traps Tab / Shift+Tab inside `containerRef`.
 * - Calls `onClose` when Escape or the back key of the phone is pressed.
 *   `onClose` can ask first and keep the dialog open.
 */
export function useDialogA11y(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  // Callers may pass a new function on every render. Keeping it in a ref stops
  // the effect below from restarting while a user types: a restart would move
  // the focus out of the input after each character.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // A dialog that is only on the screen for its closing animation counts as closed
  const isPresent = useIsPresent();
  const active = open && isPresent;

  useEffect(() => {
    if (!active) return;
    const dialog: OpenDialog = { close: () => onCloseRef.current() };
    openDialogs.push(dialog);
    window.setTimeout(syncHistoryEntries, 0);
    const prevActive =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const focusInitial = () => {
      const container = containerRef.current;
      if (!container) return;
      if (container.contains(document.activeElement)) return;
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0]!.focus();
      } else {
        if (!container.hasAttribute('tabindex')) {
          container.setAttribute('tabindex', '-1');
        }
        container.focus();
      }
    };

    const raf = window.requestAnimationFrame(focusInitial);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (openDialogs.at(-1) !== dialog) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        dialog.close();
        return;
      }
      if (e.key !== 'Tab') return;
      const container = containerRef.current;
      if (!container) return;
      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        e.preventDefault();
        container.focus();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !container.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !container.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      window.setTimeout(syncHistoryEntries, 0);
      window.cancelAnimationFrame(raf);
      document.removeEventListener('keydown', handleKeyDown, true);
      if (prevActive && typeof prevActive.focus === 'function' && prevActive.isConnected) {
        prevActive.focus();
      }
    };
  }, [active, containerRef]);
}
