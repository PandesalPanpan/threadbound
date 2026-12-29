import { test, expect } from '@playwright/test';
import { createPlayServer } from '../fixtures/play-contract.js';
import { installPlayServer, signIn } from './helpers/play-mock.js';

const PHONE = { width: 390, height: 660 };
const composer = (page) => page.getByTestId('stream-message');
const ownFight = (page) => page.locator('.stream-entry[data-own]').last().getByTestId('shared-battle-surface');

async function start(page, slot, query = '') {
  await page.setViewportSize(PHONE);
  const character = await signIn(page, slot);
  await page.request.post('/api/party/leave');
  await page.goto(`/game${query}`);
  await expect(page.locator('.play-frame')).toBeVisible();
  return character;
}

test('a game that does not answer at first opens by itself once it does', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page, 'e');
  await page.route('**/api/dashboard', (route) => route.abort());
  await page.goto('/game');
  await expect(page.getByTestId('stream-error')).toContainText('Trying again');
  await page.unroute('**/api/dashboard');
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  await expect(page.getByTestId('stream-error')).toHaveCount(0);
});

test('a message that did not send goes back in the box, and sending twice posts once', async ({ page }) => {
  await start(page, 'e');
  await page.route('**/api/stream/messages', (route) => route.abort());
  await composer(page).fill('typed on the bus');
  await composer(page).press('Enter');
  await expect(page.getByTestId('stream-error')).toBeVisible();
  await expect(composer(page)).toHaveValue('typed on the bus');
  await page.unroute('**/api/stream/messages');

  let posts = 0;
  await page.route('**/api/stream/messages', async (route) => { posts += 1; await new Promise((resolve) => { setTimeout(resolve, 400); }); await route.continue(); });
  await composer(page).press('Enter');
  await expect(page.getByTestId('stream-busy')).toHaveText('Sending…');
  await composer(page).fill('second tap');
  await composer(page).press('Enter');
  await expect(page.locator('.stream-entry').last()).toContainText('typed on the bus');
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  expect(posts).toBe(1);
  // What could not go yet is still there to send.
  await expect(composer(page)).toHaveValue('second tap');
});

test('asking a friend to hunt is talking, not hunting', async ({ page }) => {
  await start(page, 'e');
  const hunts = [];
  page.on('request', (request) => { if (request.url().endsWith('/api/hunt')) hunts.push(request.url()); });
  await composer(page).fill('hunt with me?');
  await composer(page).press('Enter');
  await expect(page.locator('.stream-entry').last()).toContainText('hunt with me?');
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  expect(hunts).toEqual([]);
  await composer(page).fill('hunt');
  await composer(page).press('Enter');
  await expect.poll(() => hunts.length).toBe(1);
});

test('a slow old answer never replaces a newer one', async ({ page }) => {
  await start(page, 'e');
  const health = page.getByTestId('game-shell-health');
  await expect(health).toBeVisible();
  // The answers from opening the game are not the ones this is about.
  await page.waitForLoadState('networkidle');
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  let held;
  const holding = new Promise((resolve) => { held = resolve; });
  await page.route('**/api/dashboard', async (route) => {
    const response = await route.fetch();
    const old = await response.json();
    held();
    await released;
    await route.fulfill({ response, json: { ...old, character: { ...old.character, currentHealth: 0, displayName: 'Old answer' } } });
  }, { times: 1 });
  void returnToPage(page);
  await holding;
  const viewed = page.waitForResponse('**/api/stream/inventory-view');
  await composer(page).fill('inventory');
  await composer(page).press('Enter');
  await viewed;
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  const late = page.waitForResponse('**/api/dashboard');
  release();
  await late;
  await page.waitForTimeout(300);
  expect(await health.innerText()).not.toMatch(/^\s*0\//);
});

test('after a Hunt the chat is topped up, not downloaded again', async ({ page }) => {
  await start(page, 'e');
  await expect(page.getByTestId('stream-connection')).toHaveClass(/is-live/);
  await page.waitForLoadState('networkidle');
  const before = await page.locator('.stream-entry').count();
  const limits = [];
  page.on('request', (request) => { const url = new URL(request.url()); if (url.pathname === '/api/stream') limits.push(url.searchParams.get('limit')); });
  await page.getByTestId('stream-context-hunt').click();
  await expect(ownFight(page)).toHaveAttribute('data-replay-state', 'playing');
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  await expect.poll(() => [...new Set(limits)]).toEqual(['5']);
  expect(await page.locator('.stream-entry').count()).toBeGreaterThanOrEqual(Math.min(30, before + 1));
});

/** Coming back to the page asks the server for the latest at once. */
async function returnToPage(page) {
  await page.waitForTimeout(2100);
  const answered = page.waitForResponse('**/api/dashboard');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  return answered;
}

/** Two background refreshes come and go while the fight is paused. */
async function expectStaysPaused(page, fight) {
  await fight.getByRole('button', { name: 'Pause battle replay' }).click();
  await expect(fight.getByRole('button', { name: 'Play battle replay' })).toBeVisible();
  const at = await fight.getAttribute('data-replay-progress');
  for (let round = 0; round < 2; round += 1) await returnToPage(page);
  await page.waitForTimeout(400);
  await expect(fight.getByRole('button', { name: 'Play battle replay' })).toBeVisible();
  expect(await fight.getAttribute('data-replay-progress')).toBe(at);
}

test('a paused fight stays paused where it was, in chat and in a Dungeon', async ({ page }) => {
  const character = await start(page, 'e');
  await page.getByTestId('stream-context-hunt').click();
  await expect(ownFight(page)).toHaveAttribute('data-replay-state', 'playing');
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  await expectStaysPaused(page, ownFight(page));

  await installPlayServer(page, createPlayServer({ playerId: character.id, heroName: character.displayName }));
  await page.goto('/game?view=dungeon');
  await page.getByTestId('dungeon-door-frayed-hollow').click();
  await page.getByTestId('enter-dungeon').click();
  await page.getByTestId('run-node-a2').click();
  await page.getByTestId('run-go').click();
  await page.getByTestId('run-fight').click();
  const fight = page.getByTestId('run-battle').getByTestId('shared-battle-surface');
  await expect(fight).toHaveAttribute('data-replay-state', 'playing');
  await expectStaysPaused(page, fight);
});

test('a refusal is said on the open sheet, and does not follow you to the next screen', async ({ page }) => {
  await start(page, 'e', '?view=town&place=shop');
  await page.route('**/api/shop/purchases/**', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'insufficient_gold', message: 'You need more Gold.' }) }));
  await page.route('**/api/shop', async (route) => {
    const response = await route.fetch();
    const shop = await response.json();
    await route.fulfill({ response, json: { ...shop, offers: shop.offers.map((offer) => ({ ...offer, cost: 0, available: true })) } });
  });
  await page.reload();
  await page.locator('[data-testid^="shop-offer-"] button').first().click();
  const sheet = page.getByTestId('shop-sheet');
  await sheet.getByRole('button', { name: /^Buy for/ }).click();
  await expect(sheet.getByTestId('sheet-error')).toContainText('You need more Gold.');
  await expect(sheet.getByTestId('sheet-error')).toBeInViewport({ ratio: 1 });
  await sheet.getByRole('button', { name: 'Close' }).first().click();
  await page.getByTestId('nav-team').click();
  await expect(page.getByRole('heading', { name: 'Team' }).first()).toBeVisible();
  await expect(page.getByTestId('screen-error')).toHaveCount(0);
});
