import { resolveFetchUrl } from '../../utils/assetUrl';
import { showNewVersionHint } from './newVersionHint';
import { onWorkerMessage } from './workerMessages';

/** True when the script that runs here is not one of the files of a version. */
export function isOtherVersion(
  files: string[],
  ownScriptUrl: string = import.meta.url,
): boolean {
  const ownFile = new URL(ownScriptUrl).pathname.split('/').at(-1)!;
  return !files.some((file) => file.endsWith(`/${ownFile}`));
}

/**
 * Registers the PWA Service Worker strictly in production builds using
 * `resolveFetchUrl` so both GitHub Pages subpaths (`/bvm-liga/`) and root
 * custom domains (`liga.1-bv-muelheim.de/`) work cleanly.
 *
 * A new version takes over by itself as soon as all its files are stored. The
 * next start or reload shows it. A page that is still open gets a hint.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  onWorkerMessage((message) => {
    // A page that was opened after the release is new already
    if (message.type === 'NEW_VERSION' && isOtherVersion(message.files)) {
      showNewVersionHint();
    }
  });

  window.addEventListener('load', () => {
    const swUrl = resolveFetchUrl('sw.js');
    navigator.serviceWorker
      .register(swUrl)
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void reg.update().catch(() => {
              // Ignore offline update check errors
            });
          }
        });
      })
      .catch(() => {
        // Fail silently in private/restricted browsers where SW registration is blocked
      });
  });
}
