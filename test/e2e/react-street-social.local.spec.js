import { test, expect } from '@playwright/test';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const heroAt = (page) => page.locator('.world__hero').evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).m41);

test('two players talk, wave, and dance in the street', async ({ browser }) => {
  const contexts = [await browser.newContext(phone), await browser.newContext(phone)];
  const [wren, finn] = await Promise.all(contexts.map((context) => context.newPage()));
  const wrenId = (await signIn(wren, 'social')).id;
  const finnId = (await signIn(finn, 'socialmate')).id;
  await wren.goto('/game?view=town');
  await finn.goto('/game?view=town');
  const finnOnWrens = wren.getByTestId(`neighbour-${finnId}`);
  const wrenOnFinns = finn.getByTestId(`neighbour-${wrenId}`);
  await expect(finnOnWrens).toBeVisible();
  await expect(wrenOnFinns).toBeVisible();

  // Saying something shows over your own Hero before the server has answered, and over it on the other phone after.
  let letGo;
  const held = new Promise((resolve) => { letGo = resolve; });
  await finn.route('**/api/stream/messages', async (route) => { await held; await route.continue(); });
  await finn.getByTestId('street-say').click();
  await finn.getByTestId('street-words').fill('<b>help</b> me');
  await finn.getByTestId('street-send').click();
  await expect(finn.locator('.world__hero .act__over')).toHaveText('<b>help</b> me');
  await expect(finn.getByTestId('street-words')).toHaveValue('');
  await expectPhoneReady(finn, expect);
  await expect(finnOnWrens.locator('.act__over')).toHaveCount(0);
  // Players of the test before this one stay for a moment after they close the game. Their leaving would be drawn too.
  await expect(wren.locator('.world__other')).toHaveCount(1, { timeout: 10_000 });
  // One bubble draws one Hero. The street stays as it is.
  await wren.evaluate(() => { window.drawn = []; new MutationObserver((changes) => window.drawn.push(...changes.map(({ target }) => Boolean(target.closest?.('.act'))))).observe(document.querySelector('.world__land'), { childList: true, subtree: true, attributes: true }); });
  letGo();
  await expect(finnOnWrens.locator('.act__over')).toHaveText('<b>help</b> me');
  expect(await wren.evaluate(() => window.drawn.every(Boolean))).toBe(true);
  await wren.getByTestId('nav-home').click();
  await expect(wren.locator('.stream-entry').filter({ hasText: '<b>help</b> me' }).last()).toBeVisible();
  await wren.getByTestId('nav-town').click();

  // Refused words come back to be sent again.
  await finn.unroute('**/api/stream/messages');
  await finn.route('**/api/stream/messages', (route) => route.fulfill({ status: 503, json: { error: 'down', message: 'Not right now.' } }));
  await finn.getByTestId('street-words').fill('second try');
  await finn.getByTestId('street-send').click();
  await expect(finn.getByTestId('street-bar').getByRole('alert')).toHaveText('Not right now.');
  await expect(finn.getByTestId('street-words')).toHaveValue('second try');
  await expect(finn.locator('.world__hero .act__over')).toHaveCount(0);
  await finn.getByRole('button', { name: 'Stop talking' }).click();

  // An emote is a picture only: here at once, there a moment later, and never in the chat.
  const posts = [];
  finn.on('request', (request) => { if (request.method() === 'POST') posts.push(new URL(request.url()).pathname); });
  const danced = expect(finnOnWrens.locator('[data-emote="dance"]')).toBeVisible();
  await finn.getByTestId('emote-dance').click();
  await expect(finn.locator('.world__hero [data-emote="dance"]')).toBeVisible();
  await danced;
  expect(posts).toEqual(['/api/street/emote']);
  await expect(finn.locator('.world__hero [data-emote]')).toHaveCount(0);

  // Waving at someone walks up to them, and tells them it was for them.
  await finn.getByTestId('way-dungeons').click();
  await expect.poll(() => heroAt(finn)).toBeLessThan(400);
  await wrenOnFinns.click();
  const waved = expect(finnOnWrens.locator('.act__over')).toHaveText('waves at you');
  await finn.getByTestId('neighbour-wave').click();
  await expect(finn.getByTestId('neighbour-sheet')).toHaveCount(0);
  await expect(finn.locator('.world__hero [data-emote="wave"]')).toBeVisible();
  await waved;
  expect(await heroAt(finn)).toBeGreaterThan(400);
  await Promise.all(contexts.map((context) => context.close()));
});

test('the ends of the street are one tap away, and the Hero is where you left them', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page, 'social');
  await page.goto('/game?view=town');
  await expect(page.getByTestId('way-hunt')).toBeVisible();
  await expectPhoneReady(page, expect);
  await page.getByTestId('way-dungeons').click();
  await expect(page.getByTestId('world-gate-frayed-hollow')).toBeInViewport({ ratio: 0.8 });
  await expect(page.getByTestId('way-dungeons')).toBeHidden();

  // The Codex is a page of its own, and still leads back to its own door.
  await page.getByTestId('world-codex').click();
  await page.waitForURL('**/codex');
  await page.goBack();
  await expect.poll(() => heroAt(page)).toBeCloseTo(1595, 0);

  // Whoever looked further along the street comes back to their Hero to see it cheer.
  await page.locator('.world__scroll').evaluate((node) => node.scrollTo(0, 0));
  await expect(page.locator('.world__hero')).not.toBeInViewport();
  await page.getByTestId('emote-cheer').click();
  await expect(page.locator('.world__hero')).toBeInViewport();

  // The Hero stops beside the Hunt sign, so it can be read and tapped again.
  await page.getByTestId('way-hunt').click();
  await expect(page.getByTestId('nav-home')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('nav-town').click();
  const [hero, sign] = await Promise.all([page.locator('.world__hero > b').boundingBox(), page.locator('.world__spot.is-field .world__sign').boundingBox()]);
  expect(hero.x + hero.width).toBeLessThan(sign.x);
});

test('with reduced motion words and emotes are simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, 'social');
  await page.goto('/game?view=town');
  await page.getByTestId('emote-laugh').click();
  await expect(page.locator('.world__hero [data-emote="laugh"]')).toBeVisible();
  expect(await page.locator('.world__hero .act').evaluate((node) => node.getAnimations({ subtree: true }).filter((animation) => animation.animationName?.startsWith('act-')).length)).toBe(0);
});
