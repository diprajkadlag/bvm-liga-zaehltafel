/**
 * Resolves a project-relative static asset path against Vite's `BASE_URL`
 * (defaults to `./`). Works cleanly across GitHub Pages subpaths
 * (`/bvm-liga/`) and root custom domains (`https://liga.1-bv-muelheim.de/`).
 */
export function assetUrl(
  relativePath: string,
  baseUrl: string = import.meta.env.BASE_URL,
): string {
  const rawBase = baseUrl || './';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const normalizedPath = relativePath.replace(/^(?:\.\/|\/+)+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

/**
 * Resolves a project-relative path into an absolute URL for `fetch()`,
 * `ServiceWorkerContainer.register()`, and `jsPDF` same-origin asset loading.
 */
export function resolveFetchUrl(
  relativePath: string,
  baseUrl: string = import.meta.env.BASE_URL,
): string {
  const path = assetUrl(relativePath, baseUrl);
  const baseHref =
    typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : typeof window !== 'undefined' && window.location?.href
        ? window.location.href
        : 'http://localhost/';
  return new URL(path, baseHref).toString();
}
