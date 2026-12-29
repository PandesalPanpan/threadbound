import { test, expect } from '@playwright/test';
import { earnGoldWithWelcomeQuest } from './helpers/earn-gold.js';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const goalsOf = async (request) => (await (await request.get('/api/dashboard')).json()).dailyGoals;

/** Fights are real, so this Hero heals when low and buys a potion when out of them. */
async function huntUntilMet(page) {
  for (let hunt = 0; hunt < 60; hunt += 1) {
    for (let potion = 0; potion < 12; potion += 1) {
      const { character } = await (await page.request.get('/api/dashboard')).json();
      if (character.currentHealth >= character.maxHealth * 0.6) break;
      if (!character.potions.some((entry) => entry.quantity > 0) && !(await page.request.post('/api/shop/health-potion')).ok()) break;
      await page.request.post('/api/recovery/potion');
    }
    await page.request.post('/api/hunt');
    if ((await goalsOf(page.request)).goals[0].complete) return;
  }
  throw new Error('The Hunt goal was never met.');
}

test('three goals earn a chest that opens on the tap and pays once', async ({ page }) => {
  await signIn(page, 'goals');
  await page.goto('/game');
  const chip = page.getByTestId('goals-chip');
  await expect(chip).toHaveText('0/3');

  // A new Hero has nothing to sell and is not strong enough for a Dungeon, so the day asks for a Duel and a chat.
  expect((await goalsOf(page.request)).goals.slice(1).map((goal) => goal.kind)).toEqual(['duel', 'talk']);
  const { area } = await (await page.request.get('/api/areas')).json();
  await earnGoldWithWelcomeQuest(page.context());
  await huntUntilMet(page);
  await expect(chip).toHaveText('1/3');
  const opponent = area.towns[0].guildHall.adventurers[0];
  expect((await page.request.post(`/api/duels/${encodeURIComponent(opponent.id)}`)).ok()).toBe(true);
  await expect(chip).toHaveText('2/3');

  await chip.click();
  const goals = page.getByTestId('daily-goals');
  await expect(goals).toContainText('10 Gold, 1 Potion');
  await expectPhoneReady(page, expect);
  await page.getByTestId('daily-goal-talk').click();
  for (const { name } of area.towns[0].npcs.slice(0, 2)) {
    const told = page.waitForResponse((response) => response.url().endsWith('/interact'));
    await page.getByRole('button', { name: `Talk to ${name}` }).last().click();
    await told;
    await page.getByTestId('town-speech').getByRole('button', { name: 'Close' }).click();
  }
  await expect(page.getByTestId('town-place-quests')).toContainText('1 chest to open');

  await page.getByTestId('nav-home').click();
  await expect(chip).toHaveAccessibleName('Open your chest');
  await chip.click();
  const { character: before } = await (await page.request.get('/api/dashboard')).json();
  let answer;
  const held = new Promise((resolve) => { answer = resolve; });
  await page.route('**/api/daily-goals/chests/**', async (route) => { await held; await route.continue(); });
  const chest = page.getByTestId('goal-chest-daily');
  await chest.getByRole('button', { name: 'Open' }).click();
  await expect(chest).toHaveClass(/is-shaking/);
  await expect(chest).not.toContainText('+10 Gold');
  answer();
  await expect(chest).toContainText('+10 Gold');
  await expect(goals).toContainText('Done for today');
  await expect(goals).toContainText('1 of 4 days');
  await page.unroute('**/api/daily-goals/chests/**');

  // Racing taps from another tab get the same answer and no more Gold.
  const { day } = await goalsOf(page.request);
  const again = await Promise.all([1, 2, 3].map(() => page.request.post(`/api/daily-goals/chests/daily/${day}/open`)));
  for (const reply of again) expect((await reply.json()).chest.gold).toBe(10);
  const { character: after } = await (await page.request.get('/api/dashboard')).json();
  expect(after.gold - before.gold).toBe(10);

  await page.getByTestId('nav-home').click();
  await expect(chip).toHaveCount(0);
  await expect(page.locator('.stream-entry[data-own]').filter({ hasText: 'opened a Daily Chest' })).toHaveCount(1);
  expect((await page.request.post('/api/daily-goals/chests/weekly/2020-01-06/open')).status()).toBe(409);
});
