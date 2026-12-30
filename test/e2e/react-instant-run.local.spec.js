import { expect, test } from '@playwright/test';
import { createPlayServer } from '../fixtures/play-contract.js';
import { expectPhoneReady, installPlayServer, signIn } from './helpers/play-mock.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** Holds matching commands until released, like a very slow connection. */
async function hold(page, pattern) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => {
    if (route.request().method() === 'POST') await gate;
    await route.fallback();
  });
  return async () => { release(); await page.unroute(pattern); };
}

const refuse = (page, pattern, message) => page.route(pattern, (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'refused', message }) }), { times: 1 });
const active = async (page) => (await (await page.request.get('/api/dungeon-runs/active')).json()).run;
const settled = (page) => expect(page.locator('.run')).not.toHaveAttribute('aria-disabled', 'true');

test('a Dungeon opens room by room on the tap, and a Fight gives nothing away', async ({ page }) => {
  await signIn(page, 'dungeonsolo');
  await page.goto('/game?view=dungeon');
  await page.getByTestId('dungeon-door-frayed-hollow').click();
  const enter = await hold(page, '**/api/dungeon-runs');
  await page.getByTestId('enter-dungeon').click();
  await expect(page.getByTestId('run-going-in')).toBeVisible();
  await enter();
  await expect(page.getByTestId('run-map')).toBeVisible();

  // Refused: back to the map at once, with the reason, however slow the next look at the server is.
  await refuse(page, '**/dungeon-runs/*/move', 'The door is stuck.');
  let answerLook;
  const slowLook = new Promise((resolve) => { answerLook = resolve; });
  await page.route('**/api/dungeon-runs/active', async (route) => { await slowLook; await route.fallback(); });
  await page.getByTestId('run-go').click();
  await expect(page.getByTestId('run-error')).toContainText('The door is stuck.');
  await expect(page.getByTestId('run-map')).toBeVisible();
  const looked = page.waitForResponse('**/api/dungeon-runs/active');
  answerLook();
  await looked;
  await page.unroute('**/api/dungeon-runs/active');

  const go = await hold(page, '**/dungeon-runs/*/move');
  await page.getByTestId('run-go').click();
  await expect(page.getByTestId('run-prepare')).toBeVisible();
  expect((await active(page)).phase).toBe('map');
  const asked = [];
  page.on('request', (request) => { if (request.url().includes('/api/')) asked.push(new URL(request.url()).pathname); });
  await go();
  await expect.poll(async () => (await active(page)).phase).toBe('prepare');
  await page.waitForTimeout(500);
  expect(asked, 'the answer is all the phone needs').toEqual([]);

  const fight = await hold(page, '**/dungeon-runs/*/fight');
  await page.getByTestId('run-fight').click();
  const waiting = page.getByTestId('fight-waiting');
  await expect(waiting.locator('.is-players.theater-standee, .theater-standee.is-players').first()).toBeVisible();
  await expect(waiting.locator('.theater-result')).toHaveCount(0);
  await expect(page.getByTestId('run-battle')).toHaveCount(0);
  await fight();
  await expect(page.getByTestId('run-battle')).toBeVisible();
  await expect(waiting).toHaveCount(0);
});

test('a double tap on Go in opens the room and never starts its Fight', async ({ page }) => {
  const character = await signIn(page, 'd');
  const server = createPlayServer({ playerId: character.id });
  await installPlayServer(page, server);
  await page.goto('/game?view=dungeon&place=frayed-hollow');
  await page.getByTestId('enter-dungeon').click();
  await page.getByTestId('run-go').waitFor();
  await settled(page);
  const box = await page.getByTestId('run-go').boundingBox();
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2, { delay: 20 });
  await expect(page.getByTestId('run-prepare')).toBeVisible();
  await settled(page);
  expect(server.state.requests.some((request) => request.path.endsWith('/fight'))).toBe(false);
});

test('one tap heals the team and says first how many potions it takes', async ({ page }) => {
  const character = await signIn(page, 'd');
  const server = createPlayServer({ playerId: character.id });
  await installPlayServer(page, server);
  await page.goto('/game?view=dungeon&place=frayed-hollow');
  await page.getByTestId('enter-dungeon').click();
  await page.getByTestId('run-go').click();
  await expect(page.getByTestId('run-prepare')).toBeVisible();
  await page.getByRole('button', { name: 'Use a potion' }).click();
  const heal = page.getByTestId('run-heal-team');
  await expect(heal).toHaveText('Heal the team with 2 potions');
  const answer = await hold(page, '**/dungeon-runs/*/heal');
  await heal.click();
  await expect(page.locator('.run')).toContainText('25/26');
  await expect(heal).toHaveCount(0);
  await answer();
  await expect.poll(() => server.state.run.potions[0].quantity).toBe(0);
  expect(server.state.requests.filter((request) => /\/(heal|potion)$/.test(request.path))).toHaveLength(1);
  await expect(page.locator('.run')).toContainText('25/26');
  await expectPhoneReady(page, expect);
});

test('hiring, dismissing and gear show on the tap, and a refusal puts them back', async ({ page }) => {
  const character = await signIn(page, 'd');
  const server = createPlayServer({ playerId: character.id });
  await installPlayServer(page, server);
  await page.goto('/game?view=team');
  const tabs = page.locator('[data-testid^="fighter-tab-"]');
  await expect(tabs).toHaveCount(3);

  await refuse(page, '**/api/team/hire', 'Someone else hired them.');
  await page.getByRole('button', { name: 'Hire Bram Oxley for 40 Gold' }).click();
  await expect(page.getByText('Someone else hired them.')).toBeVisible();
  await expect(tabs).toHaveCount(3);

  const hire = await hold(page, '**/api/team/hire');
  await page.getByRole('button', { name: 'Hire Bram Oxley for 40 Gold' }).click();
  await expect(tabs).toHaveCount(4);
  await expect(tabs.last()).toContainText('Bram');
  await tabs.last().click();
  await expect(page.getByRole('button', { name: 'Dismiss', exact: true })).toBeDisabled();
  await hire();
  await expect(page.getByRole('button', { name: 'Dismiss', exact: true })).toBeEnabled();
  await expect(page.getByTestId('fighter-detail')).toContainText('Bram Oxley');

  const dismiss = await hold(page, '**/api/team/dismiss');
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await page.getByRole('button', { name: 'Dismiss Bram Oxley' }).click();
  await expect(tabs).toHaveCount(3);
  await expect(page.getByTestId('dismiss-confirm')).toHaveCount(0);
  await dismiss();

  await refuse(page, '**/api/team/unequip', 'That is stuck on.');
  await page.getByTestId('gear-weapon').click();
  await page.getByTestId('team-gear-sheet').getByRole('button', { name: 'Take off' }).click();
  // The sheet comes back with the reason and the item still in place.
  await expect(page.getByTestId('team-gear-sheet')).toContainText('Bronze Sword');
  await expect(page.getByText('That is stuck on.').first()).toBeVisible();
});

test('Auto-Hunt sets out and comes home on the tap', async ({ page }) => {
  await signIn(page, 'dungeonsolo');
  const run = await active(page);
  if (run) await page.request.post(`/api/dungeon-runs/${run.id}/leave`, { data: { version: run.version }, headers: { 'Idempotency-Key': 'leave-before-auto-hunt' } });
  await page.request.post('/api/recovery/potion');
  await page.goto('/game?view=auto-hunt');
  const start = await hold(page, '**/api/auto-hunt');
  await page.getByTestId('auto-start').click();
  await expect(page.getByTestId('auto-time')).toBeVisible();
  await start();
  await expect.poll(async () => (await (await page.request.get('/api/auto-hunt')).json()).autoHunt?.status).toMatch(/hunting|resting/);
  const stop = await hold(page, '**/api/auto-hunt/stop');
  await page.getByTestId('auto-stop').click();
  await expect(page.getByTestId('auto-start').or(page.getByTestId('auto-heal'))).toBeVisible();
  await stop();
  await expect.poll(async () => (await (await page.request.get('/api/auto-hunt')).json()).autoHunt?.status).toBe('finished');
});

test('two players tapping at the same moment both count, and each sees the other at once', async ({ browser }) => {
  const join = async (slot) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    return { context, page, character: await signIn(page, slot) };
  };
  const ada = await join('dungeon');
  const ben = await join('dungeonmate');
  const post = async ({ context }, path, data = {}) => {
    const response = await context.request.post(path, { data, headers: { 'Idempotency-Key': `co-op-${path}-${Date.now()}` } });
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  try {
    const { party } = await post(ada, '/api/party/create');
    await post(ben, '/api/party/join', { joinCode: party.joinCode });
    await post(ada, '/api/party/ready', { ready: true });
    await post(ben, '/api/party/ready', { ready: true });
    await ben.page.goto('/game?view=dungeon');
    await ada.page.goto('/game?view=dungeon&place=frayed-hollow');
    await expect(ben.page.getByTestId('dungeon-door-frayed-hollow')).toBeVisible();
    await ada.page.getByTestId('enter-dungeon').click();
    await expect(ben.page.getByTestId('run-map')).toBeVisible();
    // Only the leader chooses the way.
    await expect(ben.page.getByTestId('run-go')).toBeDisabled();
    await ada.page.getByTestId('run-go').click();
    await expect(ben.page.getByTestId('run-prepare')).toBeVisible();
    for (const { page } of [ada, ben]) await settled(page);

    await Promise.all([ada, ben].map(({ page }) => page.getByTestId('run-ready').click()));
    for (const { page } of [ada, ben]) {
      for (const { character } of [ada, ben]) await expect(page.getByTestId(`ready-${character.id}`)).toHaveClass(/is-ready/);
      await expect(page.getByTestId('run-error')).toHaveCount(0);
    }
    // Both turn on the leader at once: one Fight, and both watch it.
    await ada.page.getByTestId('run-fight').click();
    for (const { page } of [ada, ben]) await expect(page.getByTestId('run-battle')).toBeVisible();
    const seen = await Promise.all([ada, ben].map(({ page }) => active(page)));
    if (seen[0]) expect(seen[0].version).toBe(seen[1].version);
  } finally {
    await ada.context.close();
    await ben.context.close();
  }
});

test('a fight that already ended in chat still offers the next tap when it opens full screen', async ({ page }) => {
  await signIn(page, 'dungeonmate');
  const left = await active(page);
  if (left) await page.request.post(`/api/dungeon-runs/${left.id}/leave`, { data: { version: left.version }, headers: { 'Idempotency-Key': 'leave-before-full-screen' } });
  await page.request.post('/api/party/leave');
  await page.goto('/game');
  await page.getByTestId('stream-context-hunt').click();
  const card = page.locator('.stream-entry[data-own]').last();
  const skip = card.getByRole('button', { name: 'Skip to battle result' });
  await skip.click();
  await expect(skip).toBeDisabled();
  await card.getByRole('button', { name: /full screen/i }).click();
  await expect(page.getByTestId('fight-screen').getByRole('button', { name: 'Back to chat', exact: true }).last()).toBeVisible();
  await expect(page.getByTestId('hunt-again').or(page.getByTestId('fight-heal'))).toBeVisible();
});
