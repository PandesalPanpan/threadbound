import { spawn } from 'node:child_process';
import { test, expect } from '@playwright/test';

// This journey needs a real sign-in with Threaded, which the rest of this suite does without.
const offset = Number(process.env.THREADBOUND_E2E_PORT_OFFSET || 0);
const THREADED = `http://127.0.0.1:${4500 + offset}`;
const GAME = `http://127.0.0.1:${3500 + offset}`;
const servers = [];

test.use({ baseURL: GAME, serviceWorkers: 'allow', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeAll(async () => {
  const start = (file, env) => servers.push(spawn(process.execPath, [file], { stdio: 'ignore', env: { ...process.env, ...env } }));
  start('test/e2e/fake-threaded.js', { FAKE_THREADED_PORT: String(4500 + offset) });
  start('src/server.js', { NODE_ENV: 'test', PORT: String(3500 + offset), SESSION_SECRET: 'threadbound-threaded-entry-e2e-secret', THREADBOUND_DB_PATH: ':memory:', THREADBOUND_AUTH_MODE: 'threaded', THREADBOUND_LEGACY_GAME: '0', THREADBOUND_LEGACY_CODEX: '0', THREADBOUND_HONEY: '0', THREADED_BASE_URL: THREADED, THREADED_CLIENT_ID: 'threadbound-e2e', THREADED_REDIRECT_URI: `${GAME}/oauth/callback` });
  for (const address of [THREADED, GAME]) await expect.poll(async () => (await fetch(`${address}/health`).catch(() => null))?.ok, { timeout: 15_000 }).toBe(true);
});
test.afterAll(() => { for (const server of servers) server.kill(); });

const noted = (page) => page.evaluate(async () => (await (await (await caches.open('threadbound-v1')).match('/signed-in'))?.json())?.user || null);

async function signInFully(page) {
  await page.getByRole('button', { name: 'Authorize Threadbound' }).click();
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  const { threaded_user: user } = await (await page.request.get('/connected')).json();
  return String(user.id);
}

test('after the first sign-in, Threaded\'s link opens the game from the phone', async ({ page, context }) => {
  await page.goto('/auth/threaded?user=1');
  await expect(page).toHaveURL(new RegExp(`^${THREADED}/oauth/authorize`));
  const user = await signInFully(page);
  // The next opening keeps the page on the phone, as for any visit.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto('/game');
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  await expect.poll(() => noted(page)).toBe(user);
  await expect.poll(() => page.evaluate(async () => Boolean(await (await caches.open('threadbound-v1')).match('/game')))).toBe(true);
  await page.goto('/game?view=town');
  await expect(page.getByTestId('world')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(localStorage.getItem('threadbound.snapshot')))).toBe(true);

  const visited = [];
  page.on('framenavigated', (frame) => visited.push(frame.url()));
  await page.goto(`/auth/threaded?user=${user}`);
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  expect(visited.filter((url) => url.startsWith(THREADED))).toEqual([]);
  await expect(page).toHaveURL(`${GAME}/game`);

  // Neither server is needed to draw the last screen.
  await context.setOffline(true);
  await page.goto(`/auth/threaded?user=${user}`);
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  await context.setOffline(false);

  // Someone else on this phone gets their own sign-in, and their own game.
  await page.goto('/auth/threaded?user=someone-else');
  await expect(page).toHaveURL(new RegExp(`^${THREADED}/oauth/authorize`));
  const other = await signInFully(page);
  expect(other).not.toBe(user);
  await expect.poll(() => noted(page)).toBe(other);

  // An ended session signs in again instead of leaving the player at the front door.
  // It ends on the server: a late answer would put a cleared cookie back.
  await page.request.post('/disconnect');
  await page.goto(`/auth/threaded?user=${other}`);
  await expect(page).toHaveURL(new RegExp(`^${THREADED}/oauth/authorize`));
  await signInFully(page);

  // Signing out forgets who was here.
  await page.evaluate(() => { const form = document.createElement('form'); form.method = 'post'; form.action = '/disconnect'; document.body.append(form); form.submit(); });
  await expect(page.getByTestId('threaded-login')).toBeVisible();
  await expect.poll(() => noted(page)).toBe(null);
});
