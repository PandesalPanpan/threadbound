import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { SQLiteArcManifestRepository } from '../src/infrastructure/SQLiteArcManifestRepository.js';
import { SQLiteCodexRepository } from '../src/infrastructure/SQLiteCodexRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { ThreadedGateway } from '../src/threaded/ThreadedGateway.js';

async function withApp({ honeyEnabled = false, secureCookies = true } = {}, run) {
  const calls = [];
  const threadedGateway = new ThreadedGateway({
    baseUrl: 'https://threaded.example',
    clientId: 'threadbound',
    redirectUri: 'https://threadbound.example/oauth/callback',
    fetchImpl: async (url) => {
      const { pathname } = new URL(url);
      calls.push(pathname);
      const body = pathname === '/oauth/token' ? { access_token: 'token-1' }
        : pathname.endsWith('/me') ? { data: { id: '7', display_name: 'Mika', avatar_url: null } }
          : pathname.endsWith('/wallet') ? { data: { currency: 'honey', balance: 9 } }
            : null;
      return new Response(JSON.stringify(body || { message: 'Not found' }), { status: body ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
    },
  });
  const repository = new SQLiteGameRepository({ filename: ':memory:' });
  const app = createApp({
    config: { authMode: 'threaded', sessionSecret: 'hosted-sign-in-test-secret', secureCookies, threaded: { honeyEnabled } },
    threadedGateway,
    repository,
    codexRepository: new SQLiteCodexRepository({ database: repository.db }),
    manifestRepository: new SQLiteArcManifestRepository({ database: repository.db }),
  });
  const server = await new Promise((resolve) => { const started = app.listen(0, '127.0.0.1', () => resolve(started)); });
  const headers = { 'X-Forwarded-Proto': 'https' };
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const get = (path, cookie, options = {}) => fetch(`${baseUrl}${path}`, { redirect: 'manual', ...options, headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}), ...options.headers } });
  try {
    await run({ get, calls });
  } finally {
    app.locals.realtimeHub.close();
    await new Promise((resolve) => server.close(resolve));
    repository.close();
  }
}

async function signIn(get) {
  const start = await get('/auth/threaded');
  const cookie = start.headers.get('set-cookie');
  const page = await start.text();
  const authorize = new URL(JSON.parse(page.match(/location\.replace\((".*?")\)/)[1]));
  const finish = await get(`/oauth/callback?code=abc&state=${authorize.searchParams.get('state')}`, cookie?.split(';', 1)[0]);
  return { authorize, cookie, finish, page, session: (finish.headers.get('set-cookie') || cookie).split(';', 1)[0] };
}

test('hosted sign-in asks Threaded only for the profile and opens the game', async () => {
  await withApp({}, async ({ get, calls }) => {
    const { authorize, cookie, finish, session } = await signIn(get);
    assert.equal(authorize.searchParams.get('scope'), 'profile:read');
    assert.match(cookie, /Secure/);
    assert.match(cookie, /HttpOnly/);
    assert.equal(finish.status, 302);
    assert.match(finish.headers.get('location'), /^\/game\?player=[\w%-]+$/);
    assert.deepEqual(calls, ['/oauth/token', '/api/v1/integrations/me']);

    const connected = await (await get('/connected', session)).json();
    assert.equal(connected.identity.display_name, 'Mika');

    const purchase = await get('/api/honey/purchases/training-cache', session, { method: 'POST', headers: { 'Idempotency-Key': 'purchase-0001' } });
    assert.equal(purchase.status, 409);
    assert.equal((await purchase.json()).error, 'threaded_wallet_unavailable');
    assert.equal(calls.length, 2);
  });
});

test('Honey access is requested only when it is turned on', async () => {
  await withApp({ honeyEnabled: true }, async ({ get, calls }) => {
    const { authorize } = await signIn(get);
    assert.equal(authorize.searchParams.get('scope'), 'profile:read wallet:read wallet:spend');
    assert.ok(calls.includes('/api/v1/integrations/wallet'));
  });
});

test('signing in draws the splash and starts the download before asking Threaded', async () => {
  await withApp({}, async ({ get }) => {
    const { page, authorize } = await signIn(get);
    const game = await readFile(new URL('../public/react-battle/index.html', import.meta.url), 'utf8');
    assert.match(page, /<main class="splash" role="status">/);
    for (const file of new Set(game.match(/\/react-battle\/assets\/[\w.-]+/g))) assert.ok(page.includes(`href="${file}"`), file);
    // Without scripts the same address is followed by the browser itself.
    assert.equal(page.match(/content="0;url=([^"]+)"/)[1].replaceAll('&amp;', '&'), authorize.toString());
  });
});

test('the person already signed in goes straight to the game', async () => {
  await withApp({}, async ({ get, calls }) => {
    const { finish, session } = await signIn(get);
    const again = await get('/auth/threaded?user=7', session);
    assert.equal(again.status, 302);
    assert.equal(again.headers.get('location'), finish.headers.get('location'));
    assert.equal(again.headers.get('cache-control'), 'no-store');
    assert.equal(calls.length, 2, 'Threaded is not asked again');
    const { quickEntryUntil } = await (await get('/api/dashboard', session)).json();
    assert.ok(Date.parse(quickEntryUntil) > Date.now());
  });
});

test('anyone else, an unnamed visit and a guest still sign in', async () => {
  await withApp({}, async ({ get }) => {
    const { session } = await signIn(get);
    for (const [path, cookie] of [['/auth/threaded?user=8', session], ['/auth/threaded?user=', session], ['/auth/threaded', session], ['/auth/threaded?user=7', null]]) {
      const answer = await get(path, cookie);
      assert.equal(answer.status, 200, path);
      assert.match(await answer.text(), /threaded\.example\/oauth\/authorize/);
    }
  });
});

test('a week after signing in Threaded is asked again', async (t) => {
  await withApp({}, async ({ get }) => {
    const { session } = await signIn(get);
    const now = Date.now();
    t.mock.method(Date, 'now', () => now + 6.9 * 24 * 60 * 60 * 1000);
    assert.equal((await get('/auth/threaded?user=7', session)).status, 302);
    Date.now.mock.mockImplementation(() => now + 7.1 * 24 * 60 * 60 * 1000);
    assert.equal((await get('/auth/threaded?user=7', session)).status, 200);
  });
});

test('spending Honey needs a fresh sign-in every time', async () => {
  await withApp({ honeyEnabled: true }, async ({ get }) => {
    const { session } = await signIn(get);
    assert.equal((await get('/auth/threaded?user=7', session)).status, 200);
    assert.equal((await (await get('/api/dashboard', session)).json()).quickEntryUntil, null);
  });
});
