import { test, expect } from '@playwright/test';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const post = (context, path, data = {}) => context.request.post(path, { data, headers: { 'Idempotency-Key': `e2e-${Date.now()}-${Math.random()}` } });

async function hireSomeone(context) {
  const { fighters, roster } = await (await context.request.get('/api/team')).json();
  if (fighters.length > 1) return;
  const free = roster.offers.find((offer) => offer.price === 0 && !offer.hired);
  expect((await post(context, '/api/team/hire', { offerId: free.id })).ok()).toBe(true);
}

test('two players bring the boss down together: one attack moves both phones, and both open a chest', async ({ browser }, info) => {
  const contexts = [await browser.newContext(phone), await browser.newContext({ ...phone, viewport: { width: 360, height: 740 } })];
  const [ada, ben] = await Promise.all(contexts.map((context) => context.newPage()));
  await signIn(ada, 'raid');
  await signIn(ben, 'raidmate');
  await Promise.all(contexts.map(hireSomeone));
  const shot = (page, name) => page.screenshot({ path: info.outputPath(`${name}.png`) });

  // It stands in the street and at the top of the list.
  await ada.goto('/game?view=town');
  await expect(ada.getByTestId('world-raid')).toBeInViewport();
  await expect(ada.getByTestId('town-place-raid')).toContainText('3 attacks left today');
  await expectPhoneReady(ada, expect);
  await ada.waitForTimeout(600);
  await shot(ada, 'street');
  // Its name stays clear of the buttons over the street, also on a short phone.
  for (const [width, height] of [[360, 640], [390, 844]]) {
    await ada.setViewportSize({ width, height });
    const [sign, ways] = await Promise.all(['.world__giant-sign', '.world__ways'].map((part) => ada.locator(part).boundingBox()));
    expect(sign.y).toBeGreaterThanOrEqual(ways.y + ways.height);
    await shot(ada, `street-${width}`);
  }
  await ben.goto('/game?view=raid');
  await expect(ben.getByTestId('raid-hp')).toBeVisible();
  const before = await ben.getByTestId('raid-hp').textContent();
  await expectPhoneReady(ben, expect);
  await ben.waitForTimeout(400);
  await shot(ben, 'boss-fresh-360');

  await ada.getByTestId('world-raid').click({ position: { x: 115, y: 60 } });
  await expect(ada.getByTestId('screen-raid')).toBeVisible();

  // Ben's phone only hears about it. It asks the server for nothing.
  const asked = [];
  ben.on('request', (request) => { if (request.url().includes('/api/')) asked.push(request.url()); });
  await ada.getByTestId('raid-attack').click();
  const fight = ada.getByTestId('raid-fight');
  await expect(fight).toBeVisible();
  await expect(ben.getByTestId('raid-hp')).not.toHaveText(before);
  await expect(ben.getByTestId('raid-hit')).toContainText('Ada Stormfield');
  await expect(ben.getByTestId('raid-helpers')).toContainText('Ada Stormfield');
  await shot(ben, 'friend-hits');
  expect(asked).toEqual([]);
  await ada.waitForTimeout(2500);
  await shot(ada, 'fight');
  await fight.getByRole('button', { name: /skip/i }).click();
  await expect(fight.getByTestId('shared-battle-result')).toContainText(/−\d+ HP/);
  await expect(fight.getByTestId('shared-battle-result')).toContainText(/\+\d+ Gold, \+\d+ XP/);
  await ada.waitForTimeout(900);
  await shot(ada, 'result');
  await ada.getByTestId('raid-done').click();
  await expect(ada.locator('.raid-dock')).toContainText('2 of 3 attacks left today');
  await expectPhoneReady(ada, expect);
  await ada.waitForTimeout(400);
  await shot(ada, 'boss-after');
  await ada.locator('.raid-helpers').scrollIntoViewIfNeeded();
  await shot(ada, 'boss-after-low');

  // The rest of the day's attacks bring it down.
  const { raid } = await (await contexts[0].request.get('/api/raid')).json();
  let down = false;
  for (let i = 0; i < 5 && !down; i += 1) down = (await (await post(contexts[i % 2 ? 0 : 1], `/api/raid/${raid.id}/attack`)).json()).raid.down;
  expect(down).toBe(true);

  for (const page of [ada, ben]) {
    const chest = page.getByTestId(`raid-chest-${raid.id}`);
    await expect(chest).toBeVisible();
    await expect(page.getByText(/Next boss in/)).toBeVisible();
    await page.locator('.play-screen').evaluate((node) => node.scrollTo(0, 0));
    await shot(page, `down-${page === ada ? 'ada' : 'ben'}`);
    await chest.getByRole('button', { name: 'Open' }).click();
    await expect(chest).toContainText(/\+\d+ Gold/);
    await expect(chest).toContainText('in your Bag');
    await expectPhoneReady(page, expect);
  }
  await shot(ada, 'chest');
  await ada.goto('/game?view=town');
  await expect(ada.getByTestId('town-place-raid')).toContainText('The next boss comes tomorrow');
  await ada.waitForTimeout(500);
  await shot(ada, 'street-down');
  await ada.goto('/game');
  await expect(ada.locator('.stream-entry', { hasText: 'fell to 2 players!' })).toHaveCount(1);
  await Promise.all(contexts.map((context) => context.close()));
});
