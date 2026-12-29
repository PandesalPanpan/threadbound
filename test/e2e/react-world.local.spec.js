import { test, expect } from '@playwright/test';
import { createPlayServer } from '../fixtures/play-contract.js';
import { expectPhoneReady, installPlayServer, signIn } from './helpers/play-mock.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const heroAt = (page) => page.locator('.world__hero').evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).m41);

test('Town is a place: doors, people, the road, and the map answer on the tap', async ({ page }) => {
  await signIn(page, 'y');
  await page.goto('/game?view=town');
  const world = page.getByTestId('world');
  await expect(world).toHaveAttribute('data-area', '1');
  for (const spot of ['gate-frayed-hollow', 'gate-brightbell-trial', 'travel', 'bank', 'quests', 'shop', 'smith', 'heal', 'games', 'leaderboard', 'codex', 'field', 'npc-mae-bramble']) await expect(page.getByTestId(`world-${spot}`)).toBeVisible();
  await expectPhoneReady(page, expect);

  // Walking is only on the phone: it asks the server for nothing. Others in the street are told where, when there are any.
  const asked = [];
  page.on('request', (request) => { const { pathname } = new URL(request.url()); if (pathname.startsWith('/api/') && pathname !== '/api/street/walk') asked.push(request.url()); });
  const before = await heroAt(page);
  await world.locator('.world__land').click({ position: { x: 660, y: 330 } });
  await expect.poll(() => heroAt(page)).toBeCloseTo(660, 0);
  expect(before).not.toBeCloseTo(660, 0);
  expect(asked).toEqual([]);

  await page.getByTestId('world-shop').click();
  await expect(page.getByTestId('town-shop')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Town' }).click();
  await expect.poll(() => heroAt(page)).toBeCloseTo(880, 0);

  await page.getByTestId('world-npc-mae-bramble').click();
  await expect(page.getByTestId('town-speech').locator('blockquote')).not.toBeEmpty();
  await page.keyboard.press('Escape');

  await page.getByTestId('world-travel').click();
  await expect(page.getByTestId('town-travel')).toContainText('Emberglass Orchard');
  await expect(page.getByTestId('town-travel').locator('.is-locked')).toContainText('Clear Brightbell Parade Trial');
  await page.getByRole('button', { name: 'Back to Town' }).click();
  await page.getByTestId('world-gate-frayed-hollow').click();
  await expect(page.getByTestId('enter-dungeon')).toContainText('Enter Frayed Hollow');
});

test('with reduced motion the Hero is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, 'y');
  await page.goto('/game?view=town');
  await page.getByTestId('world-bank').click();
  await expect(page.getByTestId('town-bank')).toBeVisible();
});

test('two players enter the Dungeon that opens the next Area', async ({ browser }) => {
  const [leaderContext, partnerContext] = await Promise.all([browser.newContext(), browser.newContext()]);
  const [leader, partner] = await Promise.all([leaderContext.newPage(), partnerContext.newPage()]);
  await signIn(leader, 'y');
  await signIn(partner, 'z');
  for (const context of [leaderContext, partnerContext]) await context.request.post('/api/party/leave');

  await leader.goto('/game?view=dungeon');
  await expect(leader.getByTestId('dungeon-door-emberglass-procession')).toBeDisabled();
  await expect(leader.getByTestId('dungeon-door-emberglass-procession')).toContainText('Reach Emberglass Orchard first');
  await expect(leader.getByTestId('dungeon-door-brightbell-trial')).toContainText('Opens Emberglass Orchard');
  await leader.getByTestId('dungeon-door-brightbell-trial').click();
  await expect(leader.getByTestId('enter-blocked')).toHaveText('This Dungeon takes two players. Form a party first.');
  await expect(leader.getByTestId('enter-dungeon')).toBeDisabled();
  await leader.getByTestId('enter-fix').click();
  await expect(leader.getByTestId('party-rich-card').or(leader.getByTestId('stream-command-card')).last()).toBeVisible();

  const { party } = await (await leaderContext.request.post('/api/party/create')).json();
  expect((await partnerContext.request.post('/api/party/join', { data: { joinCode: party.joinCode } })).ok()).toBe(true);
  expect((await partnerContext.request.post('/api/party/ready', { data: { ready: true } })).ok()).toBe(true);
  await leader.goto('/game?view=dungeon&place=brightbell-trial');
  await expect(leader.getByTestId('enter-opens')).toHaveText('Win to open Emberglass Orchard');
  await expect(leader.getByTestId('enter-party')).toContainText('go in together');
  await leader.getByTestId('enter-dungeon').click();
  await partner.goto('/game?view=dungeon');
  for (const page of [leader, partner]) {
    await expect(page.getByTestId('run-map')).toContainText('Brightbell Parade Trial');
    await expect(page.locator('.run-node')).not.toHaveCount(0);
  }
  await leader.getByTestId('run-leave').click();
  await leader.getByTestId('leave-confirm').getByRole('button', { name: 'Leave with loot' }).click();
  await expect(leader.getByTestId('run-end')).toBeVisible();
  await expect(leader.getByTestId('run-opened')).toHaveCount(0);
  for (const context of [leaderContext, partnerContext]) { await context.request.post('/api/party/leave'); await context.close(); }
});

test('clearing the gate shows the new Area and goes straight there', async ({ page }) => {
  const character = await signIn(page, 'y');
  const server = createPlayServer({ playerId: character.id, heroName: character.displayName });
  await installPlayServer(page, server);
  let travelled = null;
  await page.route('**/api/areas/*/travel', (route) => { travelled = route.request().url(); return route.fulfill({ json: {} }); });
  await page.goto('/game?view=dungeon&place=frayed-hollow');
  await page.getByTestId('enter-dungeon').click();
  await expect(page.getByTestId('run-map')).toBeVisible();
  Object.assign(server.state.run, { status: 'won', phase: 'finished', openedArea: { number: 2, name: 'Emberglass Orchard' }, version: 9 });
  await page.reload();
  await expect(page.getByTestId('run-opened')).toContainText('Emberglass Orchard');
  await expectPhoneReady(page, expect);
  await page.getByTestId('run-travel').click();
  await expect(page.getByTestId('world')).toBeVisible();
  expect(travelled).toMatch(/\/api\/areas\/2\/travel$/);
});

test('a short phone still shows the whole Hero', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await signIn(page, 'y');
  await page.goto('/game?view=town');
  const [street, tag] = await Promise.all([page.getByTestId('world').boundingBox(), page.locator('.world__hero > b').boundingBox()]);
  expect(tag.y + tag.height).toBeLessThanOrEqual(street.y + street.height);
  await expectPhoneReady(page, expect);
});
