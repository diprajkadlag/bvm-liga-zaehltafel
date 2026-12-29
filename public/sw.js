/* Service Worker for BVM Liga PWA (GitHub Pages relative-scope safe) */

// The build fills these values (see `serviceWorkerPrecache` in vite.config.ts)
const BUILD_ID = '__BUILD_ID__';
const BUILD_ASSETS = [/* __BUILD_ASSETS__ */];
const CLUB_LOGOS = [/* __CLUB_LOGOS__ */];
const PAGE_HTML = '__PAGE_HTML__';

// A second copy of this app on the same address (a test version) has its own storage
const APP_CACHE_PREFIX = `bvm-liga-${new URL(self.registration.scope).pathname}-`;
const BUILD_CACHE_PREFIX = `${APP_CACHE_PREFIX}build-`;
const BUILD_CACHE = `${BUILD_CACHE_PREFIX}${BUILD_ID}`;
// Match data and pictures belong to no build, so they stay after an update
const DATA_CACHE = `${APP_CACHE_PREFIX}data-v8`;

// In a hall with weak reception, use stored files instead of waiting longer
const PAGE_TIMEOUT_MS = 4000;
const DATA_TIMEOUT_MS = 6000;
// The app loads its files one after another. After one time-out the next files
// do not wait again, or the waiting times would add up to more than 20 seconds.
const SLOW_NETWORK_MS = 10000;
let slowUntil = 0;
// Answers just before the time-out add up, too. So a start has one time limit
// for the page and its data together, but each file gets this time at least.
const MIN_DATA_TIMEOUT_MS = 1500;
let startedAt = 0;

// One logo that never arrives must not stop the use without internet
const INSTALL_EXTRAS_TIMEOUT_MS = 10000;

const PICTURES = [
  './manifest.webmanifest',
  './club-logo.png',
  ...CLUB_LOGOS,
];

const SEASON_FILES = [
  'venues.json',
  'halls.json',
  'teams.json',
  'rosters.json',
  'standings.json',
  'ties.json',
  'comments.json',
];

function resolveScopedUrl(relPath) {
  return new URL(relPath, self.registration.scope).toString();
}

/** All files of this build or none: with a missing file the old version stays in use. */
async function storeBuild() {
  const cache = await caches.open(BUILD_CACHE);
  try {
    await Promise.all(
      BUILD_ASSETS.map(async (relPath) => {
        const url = resolveScopedUrl(relPath);
        // Built files have a hash in their name: the same name is the same file
        const known = await caches.match(url);
        await (known ? cache.put(url, known) : cache.add(url));
      }),
    );
  } catch (error) {
    // Half a build only takes space. The browser tries again at the next check.
    await caches.delete(BUILD_CACHE);
    throw error;
  }
}

async function storeDataFiles(relPaths) {
  const cache = await caches.open(DATA_CACHE);
  await Promise.allSettled(
    relPaths.map((relPath) =>
      cache.add(new Request(resolveScopedUrl(relPath), { cache: 'no-cache' })),
    ),
  );
}

async function storeActiveSeason() {
  await storeDataFiles(['./data/club-config.json', './data/seasons.json']);
  const response = await findStored(
    DATA_CACHE,
    resolveScopedUrl('./data/seasons.json'),
  );
  if (!response) return;
  const seasons = await response.json();
  const active = seasons.find((s) => s.status === 'active') ?? seasons[0];
  if (!active) return;
  await storeDataFiles(SEASON_FILES.map((file) => `./data/${active.id}/${file}`));
}

async function storePictures() {
  const cache = await caches.open(DATA_CACHE);
  await Promise.allSettled(
    PICTURES.map(async (relPath) => {
      const url = resolveScopedUrl(relPath);
      if (!(await cache.match(url))) await cache.add(url);
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    storeBuild()
      // The app also works when one of these files is missing or late
      .then(() =>
        Promise.race([
          Promise.allSettled([storeActiveSeason(), storePictures()]),
          new Promise((resolve) => setTimeout(resolve, INSTALL_EXTRAS_TIMEOUT_MS)),
        ]),
      )
      // Do not wait until all windows are closed: an installed app is rarely closed
      .then(() => self.skipWaiting()),
  );
});

async function deleteOldCaches() {
  // Other apps on the same address have their own caches: touch only our names.
  // The versions before had names without the path of the app.
  const names = (await caches.keys()).filter(
    (name) => name.startsWith(APP_CACHE_PREFIX),
  );
  // A window that is still open can need files of the version before
  const previousBuild = names
    .filter((name) => name.startsWith(BUILD_CACHE_PREFIX) && name !== BUILD_CACHE)
    .at(-1);
  const inUse = [BUILD_CACHE, DATA_CACHE, previousBuild];
  await Promise.all(
    names
      .filter((name) => !inUse.includes(name))
      .map((name) => caches.delete(name)),
  );
}

async function tellPages(message) {
  for (const page of await self.clients.matchAll({ type: 'window' })) {
    page.postMessage(message);
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    deleteOldCaches()
      .then(() => self.clients.claim())
      .then(() => tellPages({ type: 'NEW_VERSION', files: BUILD_ASSETS })),
  );
});

async function findStored(cacheName, key) {
  try {
    const cache = await caches.open(cacheName);
    return await cache.match(key);
  } catch {
    return undefined;
  }
}

async function store(cacheName, key, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response);
  } catch {
    // A full device must not stop the app: the answer of the server is still good
  }
}

/** Loads a file and stores it for the next time, also when the answer comes late. */
function loadAndStore(event, cacheName, key = event.request) {
  const download = fetch(event.request).then((response) => {
    if (response.ok) event.waitUntil(store(cacheName, key, response.clone()));
    return response;
  });
  event.waitUntil(download.catch(() => undefined));
  return download;
}

/**
 * Newest version from the network. The stored copy is the answer when the
 * network fails, the server reports an error, or the time is over.
 */
async function networkFirst(network, stored, timeoutMs) {
  if (!stored) return network;
  const isSlow = Date.now() < slowUntil;
  let timer;
  const answer = await Promise.race([
    network.then(
      (response) =>
        response.ok || response.type === 'opaqueredirect' ? response : stored,
      () => stored,
    ),
    new Promise((resolve) => {
      timer = setTimeout(
        () => {
          if (!isSlow) slowUntil = Date.now() + SLOW_NETWORK_MS;
          resolve(stored);
        },
        isSlow ? 0 : timeoutMs,
      );
    }),
  ]);
  clearTimeout(timer);
  return answer;
}

/**
 * Loads all files of the release that is on the server. With weak reception its
 * small page arrives, but its scripts do not, and the screen would stay white.
 */
async function loadRelease(html) {
  if (html === PAGE_HTML) return;
  // This file of a release has its page and the names of its files
  const response = await fetch(resolveScopedUrl('./sw.js'), { cache: 'no-cache' });
  const source = await response.text();
  if (!source.includes(JSON.stringify(html))) {
    throw new Error('The server does not have the complete release yet');
  }
  const relPaths = JSON.parse(source.match(/BUILD_ASSETS = (\[.*\]);/)[1]);
  await Promise.all(
    relPaths.map(async (relPath) => {
      const url = resolveScopedUrl(relPath);
      if (await caches.match(url)) return;
      const file = await fetch(url);
      if (!file.ok) throw new Error(`${relPath} is missing`);
      // Not only the start of the file must arrive, also when it cannot be stored
      await file.clone().blob();
      await store(BUILD_CACHE, url, file);
    }),
  );
}

/**
 * The server has the latest release. The stored page always belongs to this
 * build, so it never asks for script files that are not on the device.
 */
function getPage(request) {
  startedAt = Date.now();
  // "manual": the browser itself follows a redirect, e.g. after a move to another address
  const network = fetch(request.url, {
    cache: 'no-cache',
    redirect: 'manual',
  }).then(async (response) => {
    if (response.ok) await loadRelease(await response.clone().text());
    return response;
  });
  const stored = new Response(PAGE_HTML, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
  return networkFirst(network, stored, PAGE_TIMEOUT_MS);
}

async function getData(event, url) {
  // One copy per file, also when the address has a query string
  const key = url.origin + url.pathname;
  const network = loadAndStore(event, DATA_CACHE, key);
  const stored = await findStored(DATA_CACHE, key);
  const sinceStart = Date.now() - startedAt;
  const timeoutMs =
    sinceStart < SLOW_NETWORK_MS
      ? Math.max(DATA_TIMEOUT_MS - sinceStart, MIN_DATA_TIMEOUT_MS)
      : DATA_TIMEOUT_MS;
  const answer = await networkFirst(network, stored, timeoutMs);
  // The page then knows that its data can be old, and asks again soon
  if (answer === stored) event.waitUntil(tellPages({ type: 'STORED_DATA' }));
  return answer;
}

// A page asks for a script of a version that no longer exists, so it loads the
// new version. The time stamp stops an endless loop (see `reloadOnNewVersion.ts`).
const RELOAD_SCRIPT = `
  const key = 'bvm_zaehl_version_reload_at';
  if (Date.now() - Number(sessionStorage.getItem(key)) < 60_000) {
    throw new Error('Script file not found');
  }
  sessionStorage.setItem(key, String(Date.now()));
  location.reload();
  await new Promise(() => undefined);
`;

async function getBuiltFile(event) {
  // Search all builds: an open window of the version before asks for its old files
  const stored = await caches.match(event.request).catch(() => undefined);
  if (stored) return stored;
  const response = await loadAndStore(event, BUILD_CACHE);
  if (response.status !== 404 || event.request.destination !== 'script') {
    return response;
  }
  return new Response(RELOAD_SCRIPT, {
    headers: { 'Content-Type': 'text/javascript' },
  });
}

async function getPicture(event) {
  // Show the stored picture at once and refresh it for the next visit
  const network = loadAndStore(event, DATA_CACHE);
  return (await findStored(DATA_CACHE, event.request)) ?? network;
}

function offlineResponse() {
  return new Response('Offline — Datei nicht zwischengespeichert.', {
    status: 503,
    statusText: 'Service Unavailable',
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Only handle files of this app; bypass external APIs (Firebase, Google Maps, etc.)
  if (
    request.method !== 'GET' ||
    !request.url.startsWith(self.registration.scope)
  ) {
    return;
  }

  const url = new URL(request.url);
  const address = url.origin + url.pathname;
  let answer;
  if (request.mode === 'navigate') {
    // The app has one page. A picture or an old link without "#" goes to the server.
    const isAppPage =
      address === self.registration.scope ||
      address === resolveScopedUrl('./index.html');
    if (!isAppPage) return;
    answer = getPage(request);
  } else if (url.pathname.includes('/data/') && url.pathname.endsWith('.json')) {
    answer = getData(event, url);
  } else if (url.pathname.includes('/assets/')) {
    answer = getBuiltFile(event);
  } else {
    answer = getPicture(event);
  }
  event.respondWith(answer.catch(offlineResponse));
});
