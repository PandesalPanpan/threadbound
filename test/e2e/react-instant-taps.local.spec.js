import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function start(page, slot, query = '') {
  await page.goto('/');
  await page.getByTestId(`local-login-${slot}`).click();
  await page.goto(`/game${query}`);
  await expect(page.getByTestId('nav-town')).toBeVisible();
}

/** Holds matching commands until released, like a very slow connection. */
async function hold(page, pattern) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => {
    if (route.request().method() === 'POST') await gate;
    await route.continue();
  });
  return release;
}

const gold = async (page) => (await (await page.request.get('/api/dashboard')).json()).character.gold;

test('a Hunt sets off on the tap, and gives nothing away', async ({ page }) => {
  await start(page, 'x');
  // Everyone shares the chat, so only this player's fights count.
  const fights = page.locator('.stream-entry[data-own]').getByTestId('stream-hunt-rich-card');
  await page.getByTestId('stream-context-hunt').click();
  await expect(fights).toHaveCount(1);
  await page.request.post('/api/recovery/potion');
  await page.reload();
  const release = await hold(page, '**/api/hunt');
  await page.getByTestId('stream-context-hunt').click();
  await expect(page.getByTestId('hunt-waiting')).toHaveText('On the hunt…');
  await expect(page.getByTestId('hunt-waiting')).toBeInViewport({ ratio: 0.9 });
  await expect(fights).toHaveCount(1);
  release();
  await expect(fights).toHaveCount(2);
  await expect(page.getByTestId('hunt-waiting')).toHaveCount(0);
});

test('buying, banking and equipping show on the tap, and a refusal puts everything back', async ({ page }) => {
  await start(page, 'u', '?view=town&place=bank');
  const before = await gold(page);
  expect(before).toBeGreaterThanOrEqual(12);
  const balance = page.locator('.town-balance');
  const release = await hold(page, '**/api/shop/purchases/bank-deposit-3');
  await page.getByLabel('How much Gold?').fill('3');
  await page.getByRole('button', { name: 'Put in' }).click();
  await expect(balance).toContainText(String(before - 3));
  expect(await gold(page)).toBe(before);
  release();
  await expect.poll(() => gold(page)).toBe(before - 3);
  await expect(balance).toContainText(String(before - 3));

  await page.route('**/api/shop/purchases/bank-deposit-2', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'bank_closed', message: 'The Bank is closed.' }) }));
  await page.getByLabel('How much Gold?').fill('2');
  await page.getByRole('button', { name: 'Put in' }).click();
  await expect(page.getByTestId('screen-error')).toContainText('The Bank is closed.');
  await expect(balance).toContainText(String(before - 3));
  await expect(page.getByLabel('How much Gold?')).toHaveValue('2');

  await page.goto('/game?view=town&place=shop');
  const buy = await hold(page, '**/api/shop/purchases/bronze-sword');
  await page.getByTestId('shop-offer-bronze-sword').getByRole('button').click();
  await page.getByTestId('shop-sheet').getByRole('button', { name: /^Buy for/ }).click();
  await expect(page.getByTestId('shop-sheet')).toHaveCount(0);
  buy();
  await expect.poll(() => gold(page)).toBeLessThan(before - 3);

  await page.getByTestId('nav-bag').click();
  await page.getByTestId('screen-bag').getByRole('button', { name: /Bronze Sword/ }).last().click();
  const worn = page.locator('.bag-worn').getByRole('button', { name: 'Weapon: Bronze Sword' });
  const equip = await hold(page, '**/api/items/*/equip');
  await page.getByTestId('bag-item-sheet').getByRole('button', { name: 'Equip' }).click();
  await expect(worn).toBeVisible();
  equip();
  await expect.poll(async () => (await (await page.request.get('/api/dashboard')).json()).character.equipment.weapon?.name).toBe('Bronze Sword');
  await expect(worn).toBeVisible();
});

test('cards the phone already knows open without waiting for the server', async ({ page }) => {
  await start(page, 'x');
  await expect(page.getByTestId('stream-connection')).toHaveClass(/is-live/);
  await page.route(/\/api\/(?:areas|quests|shop|stream\/messages)/, () => {});
  for (const [word, card] of [['area', 'area-rich-card'], ['quest', 'quest-rich-card']]) {
    await page.getByTestId('stream-message').fill(word);
    await page.getByTestId('stream-send').click();
    await expect(page.getByTestId(card)).toBeVisible({ timeout: 1500 });
  }
});
