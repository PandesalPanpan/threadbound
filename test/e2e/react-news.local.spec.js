import { test, expect } from '@playwright/test';
import { expectNoticeUnderWideScreen, expectPhoneReady, signIn } from './helpers/play-mock.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('an update is announced once, and can be read again from the Profile and chat', async ({ page }, info) => {
  await signIn(page, 'news');
  await page.goto('/game');
  await expect(page.getByTestId('stream-message')).toBeVisible();
  // Nothing is news to a new player.
  await expect(page.getByTestId('news-call')).toHaveCount(0);

  // Somebody who has played hears of it once.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('played')) return;
    sessionStorage.setItem('played', 'yes');
    const kept = JSON.parse(localStorage.getItem('threadbound.snapshot'));
    kept.dashboard.character.level = 4;
    localStorage.setItem('threadbound.snapshot', JSON.stringify(kept));
    localStorage.removeItem('threadbound.news');
  });
  await page.reload();
  const call = page.getByTestId('news-call');
  await expect(call).toBeVisible();
  await expectPhoneReady(page, expect);
  await call.evaluate((node) => Promise.all(node.getAnimations().map((motion) => motion.finished)));
  await page.screenshot({ path: info.outputPath('news-call.png') });
  await expectNoticeUnderWideScreen(page, expect, call);
  await call.getByTestId('news-open').click();
  await expect(page.getByTestId('news-list').getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expectPhoneReady(page, expect);
  await page.screenshot({ path: info.outputPath('news.png') });
  await page.goto('/game');
  await expect(page.getByTestId('stream-message')).toBeVisible();
  await expect(call).toHaveCount(0);

  await page.getByTestId('stream-message').fill('news');
  await page.getByTestId('stream-send').click();
  await expect(page.getByTestId('news-list')).toBeVisible();
  await page.goto('/game?view=profile');
  await page.getByTestId('profile-news').click();
  await expect(page.getByTestId('news-list')).toBeVisible();
});

test('a game that stayed open learns of a newer version and offers it', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'allow' });
  const page = await context.newPage();
  await signIn(page, 'news');
  await page.goto('/game');
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  // The next visit is the first one the phone keeps.
  await page.reload();
  await expect.poll(() => page.evaluate(async () => Boolean(await (await caches.open('threadbound-v1')).match('/game')))).toBe(true);
  await page.getByTestId('stream-message').click();
  await expect(page.getByTestId('new-version')).toHaveCount(0);
  // What the phone kept is now older than what the server has.
  await page.evaluate(async () => {
    const cache = await caches.open('threadbound-v1');
    const kept = await cache.match('/game');
    await cache.put('/game', new Response(`${await kept.text()}<!-- older -->`, { headers: { 'content-type': 'text/html' } }));
    navigator.serviceWorker.controller.postMessage({ type: 'look-for-newer' });
  });
  await expect(page.getByTestId('new-version')).toBeVisible();
  await page.getByTestId('new-version').getByRole('button', { name: 'Use it now' }).click();
  await expect(page.getByTestId('stream-message')).toBeVisible();
  await expect(page.getByTestId('new-version')).toHaveCount(0);
  await context.close();
});
