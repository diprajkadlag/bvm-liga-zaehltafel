import { useEffect, useLayoutEffect, type RefObject } from 'react';

/* Behaviour of a full screen for one job (see Stage.tsx). */

/**
 * Gives the screen the height that a person really sees. The keyboard of a
 * phone lies on top of the page, so without this it covers the names.
 */
export function useVisibleArea(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const view = window.visualViewport;
    const element = ref.current;
    if (!view || !element) return;
    const update = () => {
      const isZoomed = view.scale > 1.01;
      element.style.setProperty('--stage-h', isZoomed ? '100dvh' : `${view.height}px`);
      element.style.setProperty('--stage-top', isZoomed ? '0px' : `${view.offsetTop}px`);
    };
    update();
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => {
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    };
  }, [ref]);
}

/** The page behind the screen keeps its place and stays hidden/inert while a stage is open. */
export function usePageStandsStill(): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const appRoot = document.getElementById('root');
    const beforeOverflow = root.style.overflow;
    const beforeAriaHidden = appRoot?.getAttribute('aria-hidden') ?? null;
    const hadInert = appRoot?.hasAttribute('inert') ?? false;
    root.style.overflow = 'hidden';
    if (appRoot) {
      appRoot.setAttribute('inert', '');
      appRoot.setAttribute('aria-hidden', 'true');
    }
    return () => {
      root.style.overflow = beforeOverflow;
      if (appRoot) {
        if (!hadInert) appRoot.removeAttribute('inert');
        if (beforeAriaHidden === null) appRoot.removeAttribute('aria-hidden');
        else appRoot.setAttribute('aria-hidden', beforeAriaHidden);
      }
    };
  }, []);
}

/** The phone stays awake: between two rallies nobody touches it. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let isOpen = true;
    const request = async () => {
      if (!isOpen || document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock?.request('screen');
        if (isOpen) lock = next ?? null;
        else void next?.release();
      } catch {
        // Low battery, or the browser does not know this function
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      isOpen = false;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => {});
    };
  }, []);
}

/** A short buzz: in a loud hall the thumb feels that the tap counted. */
export function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not every browser allows it
  }
}
