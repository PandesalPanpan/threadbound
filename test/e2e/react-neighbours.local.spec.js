import { test, expect } from '@playwright/test';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const standsAt = (hero) => hero.evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).m41);

test('two players see each other in Town: one walks, they meet, one leaves', async ({ browser }) => {
  const contexts = [await browser.newContext(phone), await browser.newContext(phone)];
  const [ana, bo] = await Promise.all(contexts.map((context) => context.newPage()));
  const anaId = (await signIn(ana, 'ana')).id;
  const boId = (await signIn(bo, 'bo')).id;
  for (const context of contexts) await context.request.post('/api/party/leave');
  await ana.goto('/game?view=town');
  await bo.goto('/game?view=town');

  const boOnAnas = ana.getByTestId(`neighbour-${boId}`);
  const anaOnBos = bo.getByTestId(`neighbour-${anaId}`);
  await expect(boOnAnas).toHaveText('Bo Thornwick');
  await expect(anaOnBos).toHaveAccessibleName(/^Ana Fern, level \d+$/);
  // Players of the test before this one stay for a moment after they close the game, and Bo's tap could land on one.
  for (const page of [ana, bo]) await expect(page.getByTestId('street-count')).toHaveText('1 other here', { timeout: 10_000 });

  // Bo runs to the Games tent. Ana's street moves that one Hero, and Ana stays where she was.
  const land = ana.locator('.world__land');
  const anaStood = await standsAt(ana.locator('.world__hero'));
  await land.evaluate((node) => { node.dataset.sameStreet = 'yes'; });
  await bo.getByTestId('world-games').scrollIntoViewIfNeeded();
  await bo.locator('.world__land').click({ position: { x: 1500, y: 350 } });
  await expect.poll(() => standsAt(boOnAnas)).toBeGreaterThan(1400);
  await expect(land).toHaveAttribute('data-same-street', 'yes');
  expect(await standsAt(ana.locator('.world__hero'))).toBe(anaStood);
  await expectPhoneReady(ana, expect);

  // They meet. Ana has no party yet, so she makes one and gets the code that lets Bo in.
  await boOnAnas.click();
  const sheet = ana.getByTestId('neighbour-sheet');
  await expect(sheet.getByRole('heading', { name: 'Bo Thornwick' })).toBeVisible();
  await expect(sheet).toContainText(/Level \d+/);
  await expect(sheet.locator('.neighbour-gear')).toContainText('No Equipment yet.');
  await sheet.getByTestId('neighbour-create-party').click();
  await expect(sheet.getByTestId('neighbour-copy-code')).toBeVisible();
  const joinCode = await sheet.locator('.neighbour-party b').textContent();
  expect((await contexts[1].request.post('/api/party/join', { data: { joinCode } })).ok()).toBe(true);
  await expect(sheet).toContainText('In your party');
  await expect(sheet.getByTestId('neighbour-copy-code')).toHaveCount(0);
  await ana.keyboard.press('Escape');
  await expect(boOnAnas).toHaveClass(/is-mate/);

  // The list finds people who stand further along, and doors still open under a crowd.
  await ana.getByTestId('street-count').click();
  await expect(ana.getByTestId('street-list')).toContainText('in your party');
  await ana.keyboard.press('Escape');
  await ana.getByTestId('world-shop').click();
  await expect(ana.getByTestId('town-shop')).toBeVisible();
  await ana.getByRole('button', { name: 'Back to Town' }).click();
  await expect(boOnAnas).toBeVisible();

  for (const context of contexts) await context.request.post('/api/party/leave');
  await contexts[1].close();
  await expect(boOnAnas).toHaveCount(0);
  await contexts[0].close();
});
