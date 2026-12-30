import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fillTheChat } from './helpers/crowd.js';

const SHOTS = 'test-results/play-fixes';
test.use({ viewport: { width: 390, height: 844 } });
test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

async function login(page, slot) {
  await page.goto('/');
  await page.getByTestId(`local-login-${slot}`).click();
  await page.goto('/game');
  await expect(page.getByTestId('stream-composer')).toBeVisible();
}

async function command(page, value) {
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  await page.getByTestId('stream-message').fill(value);
  await page.getByTestId('stream-message').press('Enter');
}

/** Deals over HTTP until a hand stays open (a natural 21 resolves at once). */
async function openHand(request, wager = 1) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await request.post('/api/gambling/blackjack', { headers: { 'Idempotency-Key': `play-fixes-${Date.now()}-${attempt}` }, data: { wager } });
    const { round } = (await response.json()).blackjack;
    if (round.status === 'active') return round;
  }
  throw new Error('No Blackjack hand stayed open.');
}

const gold = async (page) => (await (await page.request.get('/api/dashboard')).json()).character.gold;

async function expectInView(page, locator) {
  await expect(locator).toBeVisible();
  await expect.poll(async () => {
    const box = await locator.boundingBox();
    const bar = await page.locator('.shell-composer-wrap').boundingBox();
    return Boolean(box && bar && box.y >= 0 && box.y + box.height <= bar.y + 1);
  }).toBe(true);
}

test('an open Blackjack hand survives Hunts, 30 newer entries, reload, and logout', async ({ page, playwright, baseURL }) => {
  await login(page, 'o');
  await expect(page.getByTestId('resume-bar')).toHaveCount(0);
  const round = await openHand(page.request, 5);
  await page.reload();
  const resume = page.getByTestId('resume-blackjack');
  // The hand is on the table. The bar offers it only once something else covers it.
  await expect(page.getByTestId('shared-blackjack-hit')).toBeVisible();
  await expect(resume).toHaveCount(0);

  await page.getByTestId('stream-context-hunt').click();
  await expect(page.getByTestId('stream-busy')).toHaveCount(0);
  await expect(resume).toContainText('5 Gold bet');
  await expect(page.getByTestId('resume-blackjack-time')).toHaveText(/^(10:00|9:\d\d)$/);
  await fillTheChat(playwright, baseURL);
  await page.reload();
  await expect(page.getByTestId('shared-blackjack-hit')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/resume-bar.png` });

  await resume.click();
  await expectInView(page, page.getByTestId('resume-blackjack-hit'));
  await expect(page.getByTestId('resume-blackjack-active')).toHaveAttribute('data-round-id', round.id);
  await expect(page.locator('.blackjack-time').last()).toContainText('Stands automatically in');
  await page.screenshot({ path: `${SHOTS}/resumed-hand.png` });

  // Signing out and in again keeps the hand.
  await page.context().clearCookies();
  await login(page, 'o');
  await resume.click();
  await expectInView(page, page.getByTestId('resume-blackjack-stand'));

  // Typing the command and dealing again both lead back to the same hand, not to an error.
  await page.reload();
  await command(page, 'blackjack');
  await expect(page.getByTestId('resume-blackjack-active')).toHaveAttribute('data-round-id', round.id);
  await page.reload();
  await command(page, 'blackjack 5');
  await expect(page.getByTestId('resume-blackjack-active')).toHaveAttribute('data-round-id', round.id);
  await expect(page.getByTestId('stream-error')).toHaveCount(0);

  await page.getByTestId('resume-blackjack-stand').click();
  await expect(page.getByTestId('resume-bar')).toHaveCount(0);
  const result = page.getByTestId('shared-blackjack-result').last();
  await expectInView(page, result.getByTestId('shared-blackjack-play'));
  await expect(result.getByTestId('shared-blackjack-play')).toHaveText('Deal again · 5 Gold');
  await page.screenshot({ path: `${SHOTS}/hand-result.png` });
  expect((await (await page.request.get('/api/resume')).json()).items).toEqual([]);
});

test('two tabs, double taps, and a reload mid-deal never play a hand twice', async ({ page, context }) => {
  await login(page, 'o');
  const before = await gold(page);
  const other = await context.newPage();
  await other.setViewportSize({ width: 390, height: 844 });
  await openHand(page.request, 1);
  await page.reload();
  await other.goto('/game');
  await command(page, 'blackjack');
  await command(other, 'blackjack');
  await expect(other.getByTestId('resume-blackjack-stand')).toBeVisible();

  let stands = 0;
  page.on('request', (request) => { if (request.url().endsWith('/stand')) stands += 1; });
  await page.getByTestId('resume-blackjack-stand').dblclick();
  await expect(page.getByTestId('resume-bar')).toHaveCount(0);
  expect(stands).toBe(1);
  // The other tab drops the finished hand and offers a new deal instead.
  await expect(other.getByTestId('resume-bar')).toHaveCount(0);
  await expect(other.getByTestId('resume-blackjack-active')).toHaveCount(0);
  await expect(other.getByTestId('blackjack-deal')).toBeVisible();
  await other.close();
  expect(Math.abs((await gold(page)) - before)).toBeLessThanOrEqual(31);

  // The server deals but the page reloads before it hears back.
  let delivered;
  const reached = new Promise((resolve) => { delivered = resolve; });
  await page.route('**/api/gambling/blackjack', async (route) => {
    await route.fetch();
    delivered();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.abort().catch(() => {});
  });
  await command(page, 'blackjack 1');
  await reached;
  await page.unroute('**/api/gambling/blackjack', { behavior: 'ignoreErrors' }).catch(() => {});
  await page.reload();
  const open = (await (await page.request.get('/api/gambling')).json()).blackjack.round;
  if (open) {
    await command(page, 'blackjack');
    await expect(page.getByTestId('resume-blackjack-active')).toHaveAttribute('data-round-id', open.id);
    await page.getByTestId('resume-blackjack-stand').click();
    await expect(page.getByTestId('resume-blackjack-active')).toHaveCount(0);
  }
  await expect(page.getByTestId('resume-bar')).toHaveCount(0);
});

test('all three Gold games can be played without typing', async ({ page }) => {
  await login(page, 'p');
  await page.getByTestId('stream-message').fill('gambling');
  await page.getByTestId('stream-send').click();
  const panel = page.getByTestId('gambling-rich-card');
  await panel.getByTestId('game-coinflip').click();
  await panel.getByTestId('wager-chip-5').click();
  await expect(panel.getByTestId('coinflip-tails')).toHaveText('Tails · 5 Gold');
  await expectInView(page, panel.getByTestId('coinflip-tails'));
  await page.screenshot({ path: `${SHOTS}/coinflip.png` });
  let start = await gold(page);
  await panel.getByTestId('coinflip-heads').click();
  await expect(panel.getByTestId('gambling-last-result')).toHaveText(/Landed (heads|tails)[+−]5 Gold/);
  expect(Math.abs((await gold(page)) - start)).toBe(5);
  await expect(panel.getByTestId('wager-chip-5')).toHaveAttribute('aria-pressed', 'true');

  await panel.getByTestId('game-slots').click();
  await panel.getByTestId('wager-custom').fill('3');
  await panel.getByTestId('slots-spin').click();
  await expect(panel.getByTestId('gambling-last-result')).toBeVisible();
  await expect(panel.getByTestId('slots-spin')).toHaveText('Spin again · 3 Gold');
  await expectInView(page, panel.getByTestId('slots-spin'));
  await page.screenshot({ path: `${SHOTS}/slots.png` });

  // More than the player carries is refused before it is sent.
  start = await gold(page);
  await panel.getByTestId('wager-custom').fill('99999');
  await expect(panel.getByTestId('slots-spin')).toBeDisabled();
  await expect(panel.getByTestId('wager-problem')).toHaveText(`You only have ${start} Gold.`);
  await command(page, 'slots 99999');
  await expect(page.getByTestId('stream-error')).toBeVisible();
  const composer = await page.getByTestId('stream-composer').boundingBox();
  const toast = await page.getByTestId('stream-error').boundingBox();
  expect(toast.y + toast.height).toBeLessThan(composer.y);
  await page.screenshot({ path: `${SHOTS}/error-toast.png` });
  expect(await gold(page)).toBe(start);

  await command(page, 'blackjack');
  await panel.getByTestId('wager-chip-10').click();
  await panel.getByTestId('blackjack-deal').click();
  const table = page.locator('[data-testid="shared-blackjack-active"], [data-testid="shared-blackjack-result"]').last();
  await expect(table).toBeVisible();
  await expect(panel).toHaveCount(0);
  const stand = table.getByTestId('shared-blackjack-stand');
  if (await stand.count()) { await expectInView(page, stand); await page.screenshot({ path: `${SHOTS}/dealt-hand.png` }); await stand.click(); }
  await expect(page.getByTestId('shared-blackjack-change-wager').last()).toBeVisible();
  await page.getByTestId('shared-blackjack-change-wager').last().click();
  await expect(panel.getByTestId('blackjack-deal')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('a wounded player gets Heal and a countdown, and cannot enter a Dungeon at 0 HP', async ({ page }) => {
  let wounded = true;
  await page.route('**/api/dashboard', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (wounded) {
      body.character.currentHealth = 0;
      body.character.healthRecovery = { nextHealthInSeconds: 12, fullHealthInSeconds: 600 };
      for (const entry of body.simpleLoop.dungeonReadiness) for (const member of entry.members) Object.assign(member, { currentHealth: 0, canEnter: false, ready: false });
    }
    await route.fulfill({ response, json: body });
  });
  await page.route('**/api/hunt', (route) => route.fulfill({ status: 409, json: { error: 'too_wounded_to_hunt', message: 'You are too wounded to Hunt.' } }));
  await login(page, 'l');
  await expect(page.getByTestId('stream-context-recovery')).toBeVisible();
  await command(page, 'hunt');
  const card = page.getByTestId('recovery-card');
  await expect(card).toContainText('Too wounded to Hunt');
  await expect(card.getByTestId('recovery-ready-in')).toHaveText(/^Can Hunt in 0:(1[0-2]|0\d)$/);
  await expect(page.getByTestId('stream-error')).toHaveCount(0);
  await expectInView(page, card.getByTestId('recovery-heal'));
  await expect(card.getByTestId('recovery-continue')).toBeDisabled();
  await page.screenshot({ path: `${SHOTS}/recovery.png` });

  await command(page, 'dungeon');
  await page.locator('.shell-dungeon-choice').first().click();
  await expect(page.getByTestId('dungeon-readiness')).toHaveText('You have 0 HP. Heal before entering.');
  await expect(page.locator('[data-testid^="dungeon-start-"]')).toBeDisabled();
  await page.locator('[data-testid^="dungeon-start-"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/dungeon-blocked.png` });
  await page.getByTestId('dungeon-recover').click();
  await expect(card).toBeVisible();
  wounded = false;
  await expect(card.getByTestId('recovery-continue')).toBeEnabled({ timeout: 8000 });
  // A dashboard poll may still be in flight when the page closes.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('home page hero text is not clipped at 390px', async ({ page }) => {
  await page.goto('/');
  await page.screenshot({ path: `${SHOTS}/home.png` });
  const gaps = await page.evaluate(() => {
    const hero = document.querySelector('.page-hero');
    const range = document.createRange();
    return [...hero.querySelectorAll('.eyebrow, h1, p')].map((node) => {
      range.selectNodeContents(node);
      return { left: range.getBoundingClientRect().left, heroLeft: hero.getBoundingClientRect().left, clips: getComputedStyle(hero).overflowX !== 'visible' };
    });
  });
  for (const gap of gaps) {
    expect(gap.left).toBeGreaterThanOrEqual(8);
    if (gap.clips) expect(gap.left - gap.heroLeft).toBeGreaterThanOrEqual(8);
  }
});
