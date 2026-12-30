import { mkdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { fillTheChat } from './helpers/crowd.js';
import { createPlayServer } from '../fixtures/play-contract.js';
import { expectPhoneReady, installPlayServer, signIn } from './helpers/play-mock.js';

// What a phone browser leaves once its own bars are drawn.
const SHORT_PHONES = [{ width: 390, height: 660 }, { width: 360, height: 600 }];
const ownFight = (page) => page.locator('.stream-entry[data-own]').last().getByTestId('shared-battle-surface');

async function start(page, slot, size) {
  await page.setViewportSize(size);
  await signIn(page, slot);
  await page.request.post('/api/party/leave');
  await page.evaluate(() => window.localStorage.setItem('threadbound:arena-replay-speed', '0.5'));
  await page.goto('/game');
  await expect(page.getByTestId('stream-composer')).toBeVisible();
}

/** The whole card, from the enemy's health to the controls, lies inside the chat window. */
async function expectFightInView(page) {
  await expect.poll(() => ownFight(page).evaluate((fight) => {
    const log = fight.closest('[data-testid="adventure-stream-log"]').getBoundingClientRect();
    const box = fight.getBoundingClientRect();
    return box.top >= log.top - 1 && box.bottom <= log.bottom + 1;
  })).toBe(true);
}

SHORT_PHONES.forEach((size, index) => {
  test(`a Hunt starts with the whole fight and its controls on screen at ${size.width}×${size.height}`, async ({ page }) => {
    mkdirSync('ux-review', { recursive: true });
    await start(page, index ? 'f' : 'm', size);
    await page.route('**/api/hunt', async (route) => { await new Promise((resolve) => { setTimeout(resolve, 600); }); await route.continue(); });
    const composer = page.locator('.shell-composer-wrap');
    const before = await composer.boundingBox();
    const hunt = page.getByTestId('stream-context-hunt');
    await hunt.click();

    // Waiting is said in words, shown on the pressed button, and moves nothing.
    const waiting = page.getByTestId('hunt-waiting');
    await expect(waiting).toHaveText('On the hunt…');
    await expect(waiting).toBeInViewport({ ratio: 1 });
    await expect(hunt).toHaveAttribute('aria-busy', 'true');
    expect(await composer.boundingBox()).toEqual(before);
    if (!index) await page.screenshot({ path: 'ux-review/react-waiting-short-phone.png' });

    const fight = ownFight(page);
    await expect(fight).toHaveAttribute('data-replay-state', 'playing');
    await expect(fight).toHaveAttribute('data-replay-speed', '0.5');
    await expect(fight.getByRole('button', { name: '0.5×' })).toHaveAttribute('aria-pressed', 'true');
    await expect(waiting).toHaveCount(0);
    await expect(hunt).not.toHaveAttribute('aria-busy');
    await expectFightInView(page);
    expect((await fight.locator('.theater-stage').boundingBox()).height).toBeGreaterThan(120);
    if (!index) await page.screenshot({ path: 'ux-review/react-hunt-short-phone.png' });

    await fight.getByRole('button', { name: 'Skip to battle result' }).click();
    await expect(fight.getByTestId('shared-battle-result')).toBeInViewport({ ratio: 0.95 });
  });
});

test('a lost Hunt keeps its ending to itself until the fight is over, then offers to Heal', async ({ page }) => {
  await start(page, 'n', SHORT_PHONES[0]);
  // Fights are real, so this one goes on until the Hero falls, and only the last fight reaches the phone.
  await page.route('**/api/hunt', async (route) => {
    for (let hunt = 0; hunt < 80; hunt += 1) {
      const response = await page.request.post('/api/hunt');
      const { character } = await (await page.request.get('/api/dashboard')).json();
      if (character.currentHealth === 0) { await route.fulfill({ response }); return; }
    }
    throw new Error('This Hero never lost.');
  });
  const hunt = page.getByTestId('stream-context-hunt');
  await hunt.click();
  const fight = ownFight(page);
  await expect(fight).toHaveAttribute('data-replay-state', 'playing');
  await expect(page.getByTestId('hunt-waiting')).toHaveCount(0);
  await expect(hunt).not.toHaveAttribute('aria-busy');
  await expect(page.getByTestId('stream-context-recovery')).toHaveCount(0);
  await fight.getByRole('button', { name: 'Skip to battle result' }).click();
  await expect(page.getByTestId('stream-context-recovery')).toContainText('Heal');
  await expect(hunt).toHaveCount(0);
});

test('half speed really is half, and chat and full screen share one speed', async ({ page }) => {
  await start(page, 'f', SHORT_PHONES[0]);
  await page.getByTestId('stream-context-hunt').click();
  const fight = ownFight(page);
  await expect(fight).toHaveAttribute('data-replay-state', 'playing');
  await fight.getByRole('button', { name: 'Restart battle replay' }).click();
  const rate = await fight.evaluate(async (surface) => {
    const read = () => Number(surface.dataset.replayProgress) * Number(surface.dataset.replayDurationMs);
    const from = [read(), performance.now()];
    await new Promise((resolve) => { setTimeout(resolve, 1200); });
    return (read() - from[0]) / (performance.now() - from[1]);
  });
  expect(rate).toBeGreaterThan(0.35);
  expect(rate).toBeLessThan(0.65);

  await fight.getByRole('button', { name: 'Watch full screen' }).click();
  await page.getByTestId('fight-screen').getByRole('button', { name: '2×' }).click();
  await page.getByRole('button', { name: 'Back to chat' }).first().click();
  await expect(fight).toHaveAttribute('data-replay-speed', '2');
});

test("another player's message does not pull a running fight off the screen", async ({ page, browser }) => {
  await start(page, 'm', SHORT_PHONES[0]);
  await page.getByTestId('stream-context-hunt').click();
  await expect(ownFight(page)).toHaveAttribute('data-replay-state', 'playing');
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const friend = await other.newPage();
  await signIn(friend, 'e');
  await other.request.post('/api/stream/messages', { data: { body: 'good luck in there' } });
  await expect(page.locator('.stream-entry').last()).toContainText('good luck in there');
  await expect(ownFight(page)).toHaveAttribute('data-replay-state', 'playing');
  await expectFightInView(page);
  await other.close();
});

test('a Hunt comes into view from far up the chat, and long cards open at their title', async ({ page, playwright, baseURL }) => {
  await start(page, 'm', SHORT_PHONES[0]);
  await fillTheChat(playwright, baseURL);
  await page.reload();
  const log = page.getByTestId('adventure-stream-log');
  await expect(log).toContainText('filler 31');
  const scrollUp = () => log.evaluate(async (node) => { for (let step = 0; step < 5; step += 1) { node.scrollTop -= 100; await new Promise(requestAnimationFrame); } });
  await scrollUp();
  await page.getByTestId('stream-context-hunt').click();
  await expect(ownFight(page)).toHaveAttribute('data-replay-state', 'playing');
  await expectFightInView(page);
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);

  await page.getByTestId('stream-message').fill('help');
  await page.getByTestId('stream-message').press('Enter');
  const title = page.locator('.stream-active-card h2').first();
  await expect(title).toBeInViewport();
});

test('talking is not an error, and looking in the Bag keeps the Hunt button', async ({ page }) => {
  await start(page, 'f', SHORT_PHONES[0]);
  await page.getByTestId('stream-message').fill('hello there');
  await page.getByTestId('stream-message').press('Enter');
  await expect(page.locator('.stream-entry').last()).toContainText('hello there');
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  await expect(page.getByTestId('stream-error')).toHaveCount(0);
  await expect(page.locator('.stream-active-card')).toHaveCount(0);

  await page.getByTestId('stream-message').fill('/wat');
  await page.getByTestId('stream-message').press('Enter');
  await expect(page.getByTestId('stream-error')).toContainText('Unknown command');

  const before = await page.locator('.shell-context-actions').innerText();
  await page.getByTestId('stream-message').fill('inventory');
  await page.getByTestId('stream-message').press('Enter');
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  expect(await page.locator('.shell-context-actions').innerText()).toBe(before);
});

test('on a short phone the free recruit, the potion, and the choice to Heal are all on the first screen', async ({ page }) => {
  const size = SHORT_PHONES[1];
  await page.setViewportSize(size);
  const character = await signIn(page, 'm');
  await page.goto('/game?view=team');
  await expect(page.getByRole('button', { name: /^Hire .* for free$/ }).first()).toBeInViewport({ ratio: 1 });

  await installPlayServer(page, createPlayServer({ playerId: character.id, heroName: character.displayName }));
  await page.goto('/game?view=dungeon');
  await page.getByTestId('dungeon-door-frayed-hollow').click();
  await page.getByTestId('enter-dungeon').click();
  await page.getByTestId('run-node-a2').click();
  await page.getByTestId('run-go').click();
  await expect(page.getByTestId('run-potions')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('run-fight')).toBeInViewport({ ratio: 1 });
  // The player's own back row is not hidden behind the buttons.
  const row = await page.getByTestId('formation-2-7').boundingBox();
  const dock = await page.locator('.run-prepare .play-dock').boundingBox();
  expect(row.y + row.height / 2).toBeLessThanOrEqual(dock.y);
  await expectPhoneReady(page, expect);
  await page.screenshot({ path: 'ux-review/react-prepare-short-phone.png' });
});

test('a Duel started from the Town rankings is shown, not hidden on another screen', async ({ page }) => {
  await start(page, 'f', SHORT_PHONES[0]);
  await page.goto('/game?view=town&place=leaderboard');
  await page.locator('[data-testid^="leaderboard-profile-"]').first().click();
  await expect(page.locator('.shell-leaderboard-row .shell-leaderboard-profile').first()).toBeInViewport();
  await page.locator('[data-testid^="leaderboard-duel-"]').first().click();
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  await expect(page.getByTestId('stream-duel-rich-card').last().getByTestId('shared-battle-surface')).toBeInViewport({ ratio: 0.9 });
});
