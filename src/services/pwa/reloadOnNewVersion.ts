const RELOAD_STAMP_KEY = 'bvm_zaehl_version_reload_at';
const MIN_RELOAD_GAP_MS = 60_000;

/**
 * True when one automatic reload is useful: the device is online and the app
 * did not reload for this reason in the last minute. The time stamp stops an
 * endless reload loop.
 */
export function claimVersionReload(nowMs: number = Date.now()): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    const last = Number(sessionStorage.getItem(RELOAD_STAMP_KEY) ?? 0);
    if (nowMs - last < MIN_RELOAD_GAP_MS) return false;
    sessionStorage.setItem(RELOAD_STAMP_KEY, String(nowMs));
    return true;
  } catch {
    // Without storage a loop cannot be excluded, so do not reload
    return false;
  }
}

/**
 * After a new release the old script files are gone from the server. A tab that
 * is still open then fails when it opens another page. One reload gets the new
 * version, and the address keeps the page that the user wanted.
 */
export function reloadOnNewVersion(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    if (!claimVersionReload()) return;
    event.preventDefault();
    window.location.reload();
  });
}
