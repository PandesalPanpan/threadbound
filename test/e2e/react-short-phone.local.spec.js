import { mkdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { signIn } from './helpers/play-mock.js';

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
    await expect(page.getByTestId('stream-busy')).toHaveText('Finding a fight…');
    expect((await page.getByTestId('stream-busy').boundingBox()).height).toBeGreaterThanOrEqual(40);
    await expect(hunt).toHaveAttribute('aria-busy', 'true');
    expect(await composer.boundingBox()).toEqual(before);
    await expect(page.getByTestId('stream-busy')).toHaveCSS('opacity', '1');
    if (!index) await page.screenshot({ path: 'ux-review/react-waiting-short-phone.png' });

    const fight = ownFight(page);
    await expect(fight).toHaveAttribute('data-replay-state', 'playing');
    await expect(fight).toHaveAttribute('data-replay-speed', '0.5');
    await expect(fight.getByRole('button', { name: '0.5×' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('stream-busy')).toHaveCount(0);
    await expect(hunt).not.toHaveAttribute('aria-busy');
    await expectFightInView(page);
    expect((await fight.locator('.theater-stage').boundingBox()).height).toBeGreaterThan(120);
    if (!index) await page.screenshot({ path: 'ux-review/react-hunt-short-phone.png' });

    await fight.getByRole('button', { name: 'Skip to battle result' }).click();
    await expect(fight.getByTestId('shared-battle-result')).toBeInViewport({ ratio: 0.95 });
  });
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
