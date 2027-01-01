import { test, expect } from '@playwright/test';
import { earnGoldWithWelcomeQuest } from './helpers/earn-gold.js';
import { signIn } from './helpers/play-mock.js';

const PHONE = { width: 390, height: 844 };
const health = (page) => page.getByTestId('game-shell-health');
const composer = (page) => page.getByTestId('stream-message');

async function command(page, text) {
  await composer(page).fill(text);
  await composer(page).press('Enter');
}

async function open(page, slot, query = '') {
  await page.setViewportSize(PHONE);
  const character = await signIn(page, slot);
  await page.request.post('/api/party/leave');
  await page.goto(`/game${query}`);
  await expect(composer(page).or(page.getByTestId('screen-bag'))).toBeVisible();
  return character;
}

/** Loses some HP, so there is something to heal. */
async function getHurt(page) {
  for (let hunt = 0; hunt < 6; hunt += 1) {
    const { character } = await (await page.request.get('/api/dashboard')).json();
    if (character.currentHealth < character.maxHealth && character.currentHealth > 0) return character;
    await page.request.post('/api/hunt');
  }
  throw new Error('The Hero was never hurt.');
}

test('a potion heals on the tap, long before the server answers, and the server confirms it', async ({ page }) => {
  await open(page, 's');
  const before = await getHurt(page);
  await page.goto('/game?view=bag');
  await expect(page.getByTestId('screen-bag')).toContainText(`${before.currentHealth}/${before.maxHealth} HP`);
  let answer;
  const answered = new Promise((resolve) => { answer = resolve; });
  await page.route('**/api/recovery/potion', async (route) => { await answered; await route.continue(); });
  const potion = before.potions.find((entry) => entry.quantity > 0);
  const expected = Math.min(before.maxHealth, before.currentHealth + potion.heal);
  await page.getByTestId('screen-bag').getByRole('button', { name: 'Drink' }).first().click();
  await expect(page.getByTestId('screen-bag')).toContainText(`${expected}/${before.maxHealth} HP`, { timeout: 1000 });
  expect((await (await page.request.get('/api/dashboard')).json()).character.currentHealth).toBeLessThan(expected);
  const reply = page.waitForResponse('**/api/recovery/potion');
  answer();
  await reply;
  await expect.poll(async () => (await (await page.request.get('/api/dashboard')).json()).character.currentHealth).toBeGreaterThanOrEqual(expected);
  await expect(page.getByTestId('screen-bag')).toContainText(`/${before.maxHealth} HP`);
});

test('a potion the server refuses gives the HP back and says why', async ({ page }) => {
  await open(page, 't');
  const before = await getHurt(page);
  await page.goto('/game?view=bag');
  await page.route('**/api/recovery/potion', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'no_potion', message: 'That potion is gone.' }) });
  });
  await page.getByTestId('screen-bag').getByRole('button', { name: 'Drink' }).first().click();
  await expect(page.getByText('That potion is gone.').filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId('screen-bag')).toContainText(`${before.currentHealth}/${before.maxHealth} HP`);
});

test('Coinflip and Slots move from the tap and stop on the server\'s result', async ({ page }) => {
  await open(page, 'u');
  await command(page, 'coinflip');
  const stage = page.getByTestId('game-stage');
  let answer;
  const answered = new Promise((resolve) => { answer = resolve; });
  await page.route('**/api/gambling/coinflip', async (route) => { await answered; await route.continue(); }, { times: 1 });
  await page.getByTestId('coinflip-heads').click();
  await expect(stage.locator('.game-coin.is-turning')).toBeVisible();
  await expect(page.getByTestId('gambling-last-result')).toHaveCount(0);
  const reply = page.waitForResponse('**/api/gambling/coinflip');
  answer();
  const { coinflip } = await (await reply).json();
  await expect(page.getByTestId('gambling-last-result')).toContainText(`Landed ${coinflip.flip.result}`);
  await expect(stage).toHaveClass(coinflip.flip.payoutGold > 0 ? /is-win/ : /^game-stage$/);

  await page.getByTestId('game-slots').click();
  for (let spin = 0; spin < 3; spin += 1) {
    const spun = page.waitForResponse('**/api/gambling/slots');
    await page.getByTestId('slots-spin').click();
    const { slots } = await (await spun).json();
    await expect(stage).toHaveAttribute('data-settled', 'true');
    await expect(stage.getByRole('img')).toHaveAccessibleName(slots.spin.reels.join(', '));
    // A pair only returns the wager, so it is not dressed up as a win.
    const won = slots.spin.payoutGold > slots.spin.wager;
    if (won) await expect(stage).toHaveClass(/is-win/); else await expect(stage).not.toHaveClass(/is-win/);
  }
});

test('Hunts won in a row are counted, and every fifth opens a chest', async ({ page }) => {
  await open(page, 'v');
  await earnGoldWithWelcomeQuest(page.context());
  // Fights are real, so this Hero is played with care: heal when low, and buy a potion when out of them.
  const mend = async () => {
    for (let potion = 0; potion < 12; potion += 1) {
      const { character } = await (await page.request.get('/api/dashboard')).json();
      if (character.currentHealth >= character.maxHealth * 0.6) return;
      if (!character.potions.some((entry) => entry.quantity > 0) && !(await page.request.post('/api/shop/health-potion')).ok()) return;
      await page.request.post('/api/recovery/potion');
    }
  };
  const huntUntil = async (wins) => {
    for (let hunt = 0; hunt < 60; hunt += 1) {
      await mend();
      const { hunt: fight } = await (await page.request.post('/api/hunt')).json();
      if (fight?.streak?.current === wins) return fight;
    }
    throw new Error(`Never won ${wins} in a row.`);
  };
  expect((await huntUntil(4)).chest).toBeNull();
  // Below half HP the button warns about that instead of naming the chest.
  await mend();
  await page.reload();
  const hunt = page.getByTestId('stream-context-hunt');
  await expect(hunt).toContainText('Win for a chest');
  await expect(hunt.locator('.streak-pips .is-won')).toHaveCount(4);

  const { chest } = await huntUntil(5);
  await page.reload();
  // The chest opens once the fight has played.
  await expect(page.getByTestId('hunt-chest').last()).toContainText(chest.name, { timeout: 20_000 });
  await expect(page.getByTestId('hunt-chest').last()).toContainText(`+${chest.gold} Gold`);
  await expect(hunt.locator('.streak-pips .is-won')).toHaveCount(0);
});

test('a different player signing in from another tab replaces everything on the screen', async ({ page }) => {
  const first = await open(page, 'x');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('threadbound.snapshot'))).toContain(first.id);
  await page.request.post('/auth/local', { form: { slot: 's' } });
  const { character } = await (await page.request.get('/api/dashboard')).json();
  expect(character.id).not.toBe(first.id);
  await page.reload();
  // Only public lists such as the Leaderboard may still name the first player.
  await page.waitForFunction((id) => JSON.parse(localStorage.getItem('threadbound.snapshot') || '{}').dashboard?.character.id === id, character.id);
  expect(await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('threadbound.snapshot')).entries))).not.toContain(first.id);
  await page.goto('/game?view=profile');
  await expect(page.getByTestId('screen-profile')).toContainText(character.displayName);
});

test.describe('the installed app', () => {
  test.use({ serviceWorkers: 'allow' });

  test('opens from the phone with the last known game, then catches up, and forgets it on sign-out', async ({ page, context }) => {
    const character = await open(page, 'w');
    const manifest = await (await page.request.get('/manifest.webmanifest')).json();
    expect(manifest.start_url).toBe('/game');
    for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBe(true);
    await page.evaluate(() => navigator.serviceWorker.ready);
    // The first page was fetched before the worker existed. The second visit fills it.
    await page.reload();
    await expect(composer(page)).toBeVisible();
    await expect.poll(() => page.evaluate(async () => Boolean(await caches.match('/game')))).toBe(true);
    await expect.poll(() => page.evaluate(() => Boolean(localStorage.getItem('threadbound.snapshot')))).toBe(true);
    const stored = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).map((request) => new URL(request.url).pathname));
    expect(stored.filter((path) => path.startsWith('/api/') && path !== '/api/visual-assets')).toEqual([]);

    // No server at all: the game still draws, and says it is trying.
    await context.setOffline(true);
    await page.reload();
    await expect(health(page)).toBeVisible();
    await expect(page.getByTestId('stream-error')).toContainText('Trying again');
    await context.setOffline(false);
    await expect(page.getByTestId('stream-error')).toHaveCount(0, { timeout: 10_000 });

    // Back from Threaded: the same player keeps the screen, another player never sees it.
    await page.goto(`/game?player=${character.id}`);
    await expect(health(page)).toBeVisible();
    await expect(page).toHaveURL(/\/game$/);
    expect(await page.evaluate(() => Boolean(localStorage.getItem('threadbound.snapshot')))).toBe(true);
    await page.route('**/api/dashboard', (route) => route.abort());
    await page.goto('/game?player=someone-else');
    await expect(page).toHaveURL(/\/game$/);
    expect(await page.evaluate(() => localStorage.getItem('threadbound.snapshot'))).toBeNull();
    await expect(health(page)).toHaveCount(0);
    await page.unroute('**/api/dashboard');

    // Signed out elsewhere: the page comes from the phone, but the player lands on the sign-in page.
    // An open page would notice by itself and leave, so this one is closed first.
    await page.goto('about:blank');
    await page.request.post('/disconnect');
    await page.goto('/game');
    await expect(page.getByTestId('local-login-a')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('threadbound.snapshot'))).toBeNull();
    expect(character.id).toBeTruthy();
  });
});
