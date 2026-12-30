/*
 * Opens the game from the phone instead of from the server.
 *
 * It keeps only files that are the same for everyone: the page, its scripts and
 * the art. Player data and commands always go to the server and are never stored
 * here, apart from a note of who is signed in. The page itself is shown from the last visit while a newer one is
 * fetched, and a newer page is only kept once all of its own files are here too.
 */
const CACHE = 'threadbound-v1';
const PAGES = new Set(['/game', '/codex']);
const PAGE_KEY = '/game';
const SIGN_IN = '/auth/threaded';
const NOTE = '/signed-in';
const BUILD = '/react-battle/assets/';
const KEEP_FIRST = [BUILD, '/assets/runtime/', '/icons/'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

const buildFiles = (html) => [...new Set(html.match(/\/react-battle\/assets\/[\w.-]+/g) || [])];

/** Stores a newer page together with its files. Returns true when it replaced an older one. */
async function keepPage(response) {
  // A signed-out visit is redirected away; that answer must never stand in for the game.
  if (!response.ok || response.redirected || !(response.headers.get('content-type') || '').includes('text/html')) return false;
  const html = await response.clone().text();
  const files = buildFiles(html);
  if (!files.length) return false;
  const cache = await caches.open(CACHE);
  const before = await cache.match(PAGE_KEY);
  if (before && await before.text() === html) return false;
  await Promise.all(files.map(async (file) => { if (!await cache.match(file)) await cache.add(file); }));
  await cache.put(PAGE_KEY, response);
  const wanted = new Set(files);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith(BUILD) && /\.(?:js|css)$/.test(pathname) && !wanted.has(pathname)) await cache.delete(request);
  }
  return Boolean(before);
}

async function openPage(event) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(PAGE_KEY);
  if (!kept) {
    const response = await fetch(event.request);
    if (response.ok && !response.redirected) event.waitUntil(keepPage(response.clone()).catch(() => {}));
    return response;
  }
  event.waitUntil(lookForNewer());
  return kept;
}

async function lookForNewer() {
  try {
    const response = await fetch(PAGE_KEY, { credentials: 'same-origin', cache: 'no-cache' });
    if (await keepPage(response)) for (const client of await self.clients.matchAll()) client.postMessage({ type: 'new-version' });
  } catch { /* Without a connection there is nothing newer to find. */ }
}

// A game that stays open asks when its server came back, which is when it may have been updated.
self.addEventListener('message', (event) => { if (event.data?.type === 'look-for-newer') event.waitUntil(lookForNewer()); });

/** Opens the kept game for the person Threaded's link names, if they are the one signed in here. */
async function enterFromThreaded(event, user) {
  const cache = await caches.open(CACHE);
  const note = await (await cache.match(NOTE))?.json().catch(() => null);
  if (note && note.user === user && note.until > Date.now() && await cache.match(PAGE_KEY)) return Response.redirect(`${PAGE_KEY}?player=${encodeURIComponent(note.player)}`, 302);
  return fetch(event.request);
}

async function keptFirst(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok && response.status === 200) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

/** The art list is the same for everyone, so the last one is used while the next one loads. */
async function keptWhileLoading(event) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(event.request);
  // Asked past the browser's own copy: after an update that one still names pictures that are gone.
  const next = fetch(event.request, { cache: 'no-cache' }).then(async (response) => {
    if (response.ok) await cache.put(event.request, response.clone());
    return response;
  });
  if (!kept) return next;
  event.waitUntil(next.catch(() => {}));
  return kept;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (PAGES.has(url.pathname)) event.respondWith(openPage(event));
    else if (url.pathname === SIGN_IN && url.searchParams.has('user')) event.respondWith(enterFromThreaded(event, url.searchParams.get('user')));
  } else if (KEEP_FIRST.some((prefix) => url.pathname.startsWith(prefix))) event.respondWith(keptFirst(request));
  else if (url.pathname === '/api/visual-assets') event.respondWith(keptWhileLoading(event));
});
