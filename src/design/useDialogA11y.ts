import { useEffect, useRef, type RefObject } from 'react';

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
  if (typeof window === 'undefined' || isRemovingEntries) return;
  const current = countDialogEntries();
  const wanted = openDialogs.length;
  if (current > wanted) {
    isRemovingEntries = true;
    window.history.go(wanted - current);
    return;
  }
  if (current === 0 && wanted > 0) {
    scrollModeOfPage ??= window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
  } else if (wanted === 0 && scrollModeOfPage !== null) {
    window.history.scrollRestoration = scrollModeOfPage;
    scrollModeOfPage = null;
  }
  for (let count = current + 1; count <= wanted; count++) {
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
  window.setTimeout(syncHistoryEntries, 0);
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', handlePopState);
}

/**
 * Accessibility hook for dialogs and full-screen stages without `motion`:
 * saves/restores focus, moves focus inside on open, traps Tab/Shift+Tab, and
 * closes only the topmost dialog on Escape or the phone's back key.
 */
export function useDialogA11y(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const dialog: OpenDialog = { close: () => onCloseRef.current() };
    openDialogs.push(dialog);
    window.setTimeout(syncHistoryEntries, 0);
    const prevActive =
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement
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
      if (
        prevActive &&
        typeof prevActive.focus === 'function' &&
        prevActive.isConnected
      ) {
        prevActive.focus();
      }
    };
  }, [open, containerRef]);
}
