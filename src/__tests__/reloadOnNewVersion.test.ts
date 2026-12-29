import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claimVersionReload,
  reloadOnNewVersion,
} from '../services/pwa/reloadOnNewVersion';

const NOW = new Date('2027-01-16T17:00:00+01:00').getTime();
const MINUTE = 60_000;

const setOnline = (onLine: boolean) =>
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(onLine);

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('Permission for one automatic reload', () => {
  it('allows one reload in a minute, so the app never reloads in a loop', () => {
    expect(claimVersionReload(NOW)).toBe(true);
    expect(claimVersionReload(NOW + 1)).toBe(false);
    expect(claimVersionReload(NOW + MINUTE - 1)).toBe(false);
    // The next release some time later can reload again
    expect(claimVersionReload(NOW + MINUTE)).toBe(true);
  });

  it('does not reload without internet and does not use up the permission', () => {
    setOnline(false);
    expect(claimVersionReload(NOW)).toBe(false);
    setOnline(true);
    expect(claimVersionReload(NOW)).toBe(true);
  });

  it('does not reload when the browser blocks the storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Test', 'SecurityError');
    });
    expect(claimVersionReload(NOW)).toBe(false);
  });
});

describe('A page file of the old release is gone', () => {
  const reload = vi.fn();

  beforeAll(() => {
    // jsdom does not let a test replace location.reload itself
    vi.stubGlobal('location', { ...window.location, reload });
    reloadOnNewVersion();
  });
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => reload.mockClear());

  /** Vite sends this event when it cannot load a file. */
  function failToLoad(): Event {
    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);
    return event;
  }

  it('reloads the app once and shows no error', () => {
    expect(failToLoad().defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('lets the error page appear when the reload did not help', () => {
    failToLoad();
    expect(failToLoad().defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('lets the error page appear at once when the device is offline', () => {
    setOnline(false);
    expect(failToLoad().defaultPrevented).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
