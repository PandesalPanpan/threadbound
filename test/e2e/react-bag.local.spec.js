import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const dashboard = async (page) => (await page.request.get('/api/dashboard')).json();

/** Holds a command until released, like a very slow connection. */
async function hold(page, pattern) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => { await gate; await route.continue(); });
  return release;
}

test('a full Bag: wear the best, keep one safe, upgrade, and sell the spare gear in one go', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('local-login-bag').click();
  for (const sku of ['bronze-sword', 'bronze-sword', 'bronzeweave-coat', 'bronzeweave-coat', 'bronzeweave-coat', 'ashstring-bow']) expect((await page.request.post(`/api/shop/purchases/${sku}`)).ok()).toBe(true);
  await page.goto('/game?view=bag');
  const bag = page.getByTestId('screen-bag');
  const goldShown = bag.locator('.play-head .play-gold b');
  const tiles = bag.locator('.bag-grid li');
  await expect(tiles).toHaveCount(6);
  await expect(tiles.first()).toContainText('New');

  const wear = await hold(page, '**/api/items/wear-best');
  await page.getByTestId('bag-wear-best').click();
  await expect(page.getByTestId('bag-best')).toContainText('Now wearing 2 better items');
  await expect(bag.getByTestId('bag-slot-armor')).toHaveAccessibleName('Armor: Bronzeweave Coat');
  wear();
  await expect.poll(async () => (await dashboard(page)).character.equipment.weapon?.name).toBe('Bronze Sword');
  await page.getByRole('button', { name: 'Good' }).click();
  await expect(page.getByTestId('bag-best-worn')).toBeVisible();
  await expect(tiles).toHaveCount(4);

  // Lock one coat. It can no longer be sold on its own or with others.
  await tiles.filter({ hasText: 'Bronzeweave Coat' }).first().getByRole('button').click();
  const sheet = page.getByTestId('bag-item-sheet');
  await page.getByTestId('bag-lock').click();
  await expect(page.getByTestId('bag-sell-one')).toBeDisabled();
  await expect.poll(async () => (await dashboard(page)).inventory.filter((item) => item.locked).length).toBe(1);

  // An Upgrade says what it gives and costs, and shows on the tap.
  const before = (await dashboard(page)).character.gold;
  const upgrade = await hold(page, '**/api/items/*/upgrade');
  await expect(page.getByTestId('bag-upgrade')).toHaveText('Upgrade +4 Max HP for 8 Gold');
  await page.getByTestId('bag-upgrade').click();
  await expect(sheet).toContainText('Max HP+4');
  upgrade();
  await expect.poll(async () => (await dashboard(page)).character.gold).toBe(before - 8);
  await expect(page.getByTestId('bag-upgrade')).toHaveText('Fully upgraded');
  await sheet.getByRole('button', { name: 'Close' }).click();

  await page.getByTestId('bag-sell-several').click();
  await expect(tiles).toHaveCount(3);
  await page.getByTestId('bag-pick-spare').click();
  const after = await dashboard(page);
  const worn = Object.values(after.character.equipment).filter(Boolean).map((item) => item.id);
  const spare = after.inventory.filter((item) => !worn.includes(item.id) && !item.locked && item.name !== 'Ashstring Bow');
  const price = spare.reduce((sum, item) => sum + item.sellValue, 0);
  expect(spare).toHaveLength(2);
  await page.getByTestId('bag-sell-picked').click();
  const confirm = page.getByTestId('sell-confirm').getByRole('button', { name: `Sell for ${price} Gold` });

  // A refusal puts every item back, still picked.
  await page.route('**/api/items/sell', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'sale_changed', message: 'A price changed.' }) }));
  await confirm.click();
  await expect(page.getByTestId('screen-error')).toContainText('A price changed.');
  await expect(page.getByTestId('bag-sell-picked')).toHaveText(`Sell 2 for ${price} Gold`);
  await page.unroute('**/api/items/sell');

  const sell = await hold(page, '**/api/items/sell');
  await page.getByTestId('bag-sell-picked').click();
  await confirm.click();
  await expect(goldShown).toHaveText(String(after.character.gold + price));
  await expect(tiles).toHaveCount(2);
  expect((await dashboard(page)).inventory).toHaveLength(6);
  sell();
  await expect.poll(async () => (await dashboard(page)).inventory.length).toBe(4);
  expect((await dashboard(page)).character.gold).toBe(after.character.gold + price);

  await page.getByTestId('nav-home').click();
  const own = page.locator('.stream-entry[data-own]');
  await expect(own.filter({ hasText: `sold 2 items · +${price} Gold` })).toHaveCount(1);
  await expect(own.filter({ hasText: 'put on' })).toHaveCount(1);

  await page.goto('/game?view=bag');
  await expect(tiles).toHaveCount(2);
  await expect(bag.locator('.bag-grid em')).toHaveCount(0);
  await expect(bag.getByRole('button', { name: /Bronzeweave Coat.*locked/ })).toBeVisible();
  expect(await bag.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});

test('several potions are bought as one purchase with the whole price on the button', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('local-login-bag').click();
  await page.goto('/game?view=town&place=shop');
  const { character } = await dashboard(page);
  await page.getByTestId('shop-offer-single').getByRole('button').click();
  const sheet = page.getByTestId('shop-sheet');
  await sheet.getByRole('button', { name: 'One more' }).click();
  await sheet.getByRole('button', { name: 'One more' }).click();
  await sheet.getByRole('button', { name: 'Buy 3 for 15 Gold' }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => (await dashboard(page)).character.potions[0].quantity).toBe(character.potions[0].quantity + 3);
  expect((await dashboard(page)).character.gold).toBe(character.gold - 15);
  await page.getByTestId('nav-home').click();
  await expect(page.locator('.stream-entry[data-own]').filter({ hasText: 'bought 3 Minor Health Potions · −15 Gold' })).toHaveCount(1);
});
