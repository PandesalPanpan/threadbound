import { expect, test } from '@playwright/test';
import { HuntService } from '../../src/application/HuntService.js';
import { SQLiteGameRepository } from '../../src/infrastructure/SQLiteGameRepository.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const dashboard = async (page) => (await page.request.get('/api/dashboard')).json();
const signIn = async (page, player) => {
  await page.goto('/');
  await page.getByTestId(`local-login-${player}`).click();
  return (await dashboard(page)).character;
};

/** A real golden Hunt from the same service, played here because a server only rolls one in twelve. */
function goldenHunt(playerId) {
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => playerId });
  const player = repository.getOrCreatePlayer({ threadedUserId: 'golden', displayName: 'Local Weaver Hunter' });
  const events = [];
  const rolls = [0.33];
  new HuntService({ repository, eventBus: { publish: (event) => events.push(event) }, rng: () => rolls.shift() ?? 0.5 }).hunt(player.id);
  repository.close();
  return JSON.parse(JSON.stringify(events.find((event) => event.type === 'HuntResolved')));
}

test('a golden monster is announced, looks golden, and pays on the card once the fight is over', async ({ page }) => {
  const { id } = await signIn(page, 'hunter');
  await page.goto('/game');
  const golden = goldenHunt(id);
  expect(golden.enemyName).toMatch(/^Golden /);
  let told = null;
  const swap = async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    for (const entry of payload.entries || []) {
      if (entry.eventType !== 'HuntResolved' || entry.actorPlayerId !== id || (told && told !== entry.id)) continue;
      told = entry.id;
      Object.assign(entry.metadata, golden);
    }
    await route.fulfill({ response, json: payload });
  };
  await page.route('**/api/hunt', swap);
  await page.route('**/api/stream*', swap);
  await page.routeWebSocket('**/ws*', (socket) => socket.close());
  await page.reload();
  await page.getByTestId('stream-context-hunt').click();

  const card = page.locator('.stream-entry[data-own]').getByTestId('stream-hunt-rich-card').last();
  await expect(card.getByTestId('rare-banner')).toContainText(golden.enemyName);
  await expect(card.getByTestId('shared-battle-enemy')).toHaveClass(/is-rare/);
  await expect(card.locator('.theater-standee.is-rare')).toHaveCount(1);
  await expect(card.getByTestId('rare-win')).toHaveCount(0);
  await card.getByRole('button', { name: 'Skip to battle result' }).click();
  await expect(card.getByTestId('rare-win')).toContainText('Rare: 3× Gold, 2× XP, better item');
  await expect(card.getByTestId('shared-battle-result')).toContainText(`Defeated ${golden.enemyName}`);
  await expect(card.getByTestId('hunt-loot')).toBeVisible();
  await expect(card.getByTestId('rare-banner')).toHaveCount(0);
  await expect(card.locator('.coin-burst')).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('the Bag shows a set, what one more piece gives, and what a swap would cost', async ({ page }) => {
  await signIn(page, 'sets');
  for (const sku of ['bronze-sword', 'bronzeweave-coat', 'bronzeweave-coat']) expect((await page.request.post(`/api/shop/purchases/${sku}`)).ok()).toBe(true);
  await page.goto('/game?view=bag');
  await expect(page.getByTestId('worn-sets')).toHaveCount(0);
  const before = (await dashboard(page)).character;

  await page.locator('.bag-grid li').filter({ hasText: 'Bronze Sword' }).getByRole('button').click();
  await expect(page.getByTestId('item-set')).toContainText('Guard set, 1 worn with this');
  await page.getByTestId('bag-item-sheet').getByRole('button', { name: 'Close' }).click();

  await page.getByTestId('bag-wear-best').click();
  await expect(page.getByTestId('bag-best-sets')).toContainText('+4 Max HP');
  await page.getByRole('button', { name: 'Good' }).click();
  await expect(page.getByTestId('worn-sets')).toHaveText(/Guard set\s*2 worn\s*\+4 Max HP\s*3 pieces: \+1 Defense/);
  await expect.poll(async () => (await dashboard(page)).character.maxHealth).toBe(before.maxHealth + 8);

  await page.getByTestId('bag-slot-armor').click();
  await expect(page.getByTestId('item-set')).toContainText('Guard set, 2 worn');
  await expect(page.getByTestId('item-set').locator('.is-on')).toHaveText(/2 pieces\+4 Max HP/);
  await page.getByTestId('bag-item-sheet').getByRole('button', { name: 'Close' }).click();

  await page.goto('/game?view=team');
  await expect(page.getByTestId('fighter-sets')).toContainText('Guard set');
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
