import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const STORAGE_KEY = 'bvm_zaehl_scroll_v1';

function readPlaces(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}') as Record<
      string,
      number
    >;
  } catch {
    return {};
  }
}

// Scroll position of each visited page, for the back key and for a reload
const places = readPlaces();

/** Where the reader was on this page before "back". 0 for a new visit. */
export function useSavedScrollY(): number {
  const { key, pathname } = useLocation();
  const isBack = useNavigationType() === 'POP';
  return isBack ? (places[key + pathname] ?? 0) : 0;
}

/** False while the page is still too short for this position. */
function scrollPageTo(y: number): boolean {
  if (window.scrollY !== y) window.scrollTo({ top: y, behavior: 'instant' });
  return window.scrollY >= y - 1;
}

/**
 * Does what a browser does when it opens another page: a new page starts at its
 * top, "back" returns to the old position, the keyboard and the screen reader
 * start in the new page, and the window gets its name.
 */
export function usePageChange(
  mainRef: RefObject<HTMLElement | null>,
  pageName: string,
): void {
  const { key, pathname, search } = useLocation();
  const type = useNavigationType();
  const shownRef = useRef<{
    place: string;
    pathname: string;
    search: string;
  } | null>(null);

  useLayoutEffect(() => {
    const place = key + pathname;
    const before = shownRef.current;
    shownRef.current = { place, pathname, search };
    window.history.scrollRestoration = 'manual';

    // A filter replaces the address, but the reader stays on the page
    const isOtherPage =
      before !== null &&
      before.place !== place &&
      (before.pathname !== pathname ||
        (type === 'PUSH' && before.search !== search));

    let target: number | null = null;
    if (type === 'POP' && before?.place !== place) target = places[place] ?? null;
    if (isOtherPage) target ??= 0;
    if (isOtherPage) mainRef.current?.focus({ preventScroll: true });

    const settle = () => {
      if (target !== null && scrollPageTo(target)) target = null;
    };
    const remember = () => {
      if (target === null) places[place] = window.scrollY;
    };
    settle();
    remember();

    const stop = new AbortController();
    const options = { passive: true, signal: stop.signal };
    window.addEventListener('scroll', remember, options);
    if (target !== null) {
      // The file or the data of the page are still on the way. The reader can
      // scroll in the meantime, then the old position does not matter any more.
      const observer = new ResizeObserver(settle);
      observer.observe(document.body);
      stop.signal.addEventListener('abort', () => observer.disconnect());
      for (const name of ['wheel', 'touchstart', 'keydown']) {
        window.addEventListener(name, () => (target = null), options);
      }
    }
    return () => stop.abort();
  }, [key, pathname, search, type, mainRef]);

  useEffect(() => {
    const store = () => {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(places));
      } catch {
        // Without the storage only the position after a reload is lost
      }
    };
    document.addEventListener('visibilitychange', store);
    return () => document.removeEventListener('visibilitychange', store);
  }, []);

  useEffect(() => {
    document.title = `${pageName} · BVM Liga`;
  }, [pageName]);
}

/**
 * True when the file of the next page takes long. The old page stays on the
 * screen until then, so the visitor needs a sign that the tap worked.
 */
export function useIsPageSlow(): boolean {
  const { pathname } = useLocation();
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    setIsSlow(false);
    let timer = 0;
    const check = () => {
      const [target = ''] = window.location.hash.replace(/^#?\/?/, '/').split('?');
      setIsSlow(target !== pathname);
    };
    const checkSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, 500);
    };
    document.addEventListener('click', checkSoon);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', checkSoon);
    };
  }, [pathname]);

  return isSlow;
}
