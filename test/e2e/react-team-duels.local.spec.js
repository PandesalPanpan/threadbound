import { test, expect } from '@playwright/test';
import { expectNoticeUnderWideScreen, expectPhoneReady, signIn } from './helpers/play-mock.js';

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const post = (context, path, data) => context.request.post(path, { data, headers: { 'Idempotency-Key': `e2e-${Date.now()}-${Math.random()}` } });

/** Everyone starts with a free recruit on offer, so a pair needs no Gold. */
async function hireSomeone(context) {
  const { fighters, roster } = await (await context.request.get('/api/team')).json();
  if (fighters.length > 1) return;
  const free = roster.offers.find((offer) => offer.price === 0 && !offer.hired);
  expect((await post(context, '/api/team/hire', { offerId: free.id })).ok()).toBe(true);
}

const watchToTheEnd = async (page, opponent) => {
  const card = page.getByTestId('stream-duel-rich-card').filter({ hasText: opponent }).last();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Watch full screen' }).click();
  const fight = page.getByTestId('fight-screen');
  await fight.getByRole('button', { name: /skip/i }).click();
  return fight;
};

test('two players Duel with their teams once the other says yes, and each sees it from their own side', async ({ browser }, info) => {
  const contexts = [await browser.newContext(phone), await browser.newContext(phone)];
  const [cora, dov] = await Promise.all(contexts.map((context) => context.newPage()));
  const coraId = (await signIn(cora, 'cora')).id;
  const dovId = (await signIn(dov, 'dov')).id;
  await Promise.all(contexts.map(hireSomeone));
  await dov.goto('/game?view=bag');
  await cora.goto('/game?view=town&place=leaderboard');

  // Asking is instant, and can be taken back.
  await cora.getByTestId(`duel-ask-${dovId}`).click();
  await expect(cora.getByTestId(`duel-cancel-${dovId}`)).toBeVisible();
  const call = dov.getByTestId('duel-call');
  await expect(call).toContainText('Cora Ashdown wants a Duel');
  await expectPhoneReady(dov, expect);
  await call.evaluate((node) => Promise.all(node.getAnimations().map((motion) => motion.finished)));
  await dov.screenshot({ path: info.outputPath('duel-call.png') });
  await expectNoticeUnderWideScreen(dov, expect, call);
  await dov.setViewportSize({ width: 360, height: 640 });
  await expectPhoneReady(dov, expect);
  await expect(call.getByTestId('duel-accept')).toBeInViewport({ ratio: 1 });
  await dov.screenshot({ path: info.outputPath('duel-call-small.png') });
  await dov.setViewportSize({ width: 390, height: 844 });

  // Not now: it is gone at once, and the same player cannot keep asking.
  await call.getByTestId('duel-decline').click();
  await expect(call).toHaveCount(0);
  await cora.getByTestId(`duel-ask-${dovId}`).click();
  await expect(cora.getByTestId('screen-error')).toContainText(/said not now\. Ask again in \d+ min/);
  await expect(cora.getByTestId(`duel-ask-${dovId}`)).toBeVisible();

  // Dov asks back, and Cora says yes from another screen.
  await cora.goto('/game?view=town');
  await dov.goto('/game?view=town');
  await dov.getByTestId(`neighbour-${coraId}`).click();
  await dov.getByTestId('neighbour-sheet').getByTestId(`duel-ask-${coraId}`).click();
  await dov.keyboard.press('Escape');
  await cora.getByTestId('duel-call').getByTestId('duel-accept').click();

  const corasFight = await watchToTheEnd(cora, 'Dov Reedwater');
  await expect(corasFight.locator('.theater-chip.is-players')).toHaveCount(2);
  await expect(corasFight.locator('.theater-chip.is-enemies')).toHaveCount(2);
  await expect(corasFight.locator('.theater-chip.is-players').first()).toContainText('Cora');
  await expectPhoneReady(cora, expect);
  await cora.screenshot({ path: info.outputPath('duel-own-side.png') });

  // Dov was in Town. They hear of it without being told how it went.
  const news = dov.getByTestId('duel-fought');
  await expect(news).toHaveText(/Cora Ashdown took your Duel/);
  await news.getByTestId('duel-watch').click();
  await dov.getByTestId('fight-screen').getByRole('button', { name: /skip/i }).click();
  await expect(dov.getByTestId('fight-screen').locator('.theater-chip.is-players').first()).toContainText('Dov');

  const [corasResult, dovsResult] = [corasFight, dov.getByTestId('fight-screen')].map((fight) => fight.getByTestId('shared-battle-result'));
  await expect(corasResult).toContainText(/You beat Dov Reedwater|Dov Reedwater beat you/);
  await expect(dovsResult).toContainText(/You beat Cora Ashdown|Cora Ashdown beat you/);
  expect(/You beat/.test(await corasResult.textContent())).not.toBe(/You beat/.test(await dovsResult.textContent()));
  await dov.reload();
  await expect(dov.getByTestId('duel-fought')).toHaveCount(0);
  await Promise.all(contexts.map((context) => context.close()));
});

test('a rival brings a team as big as yours', async ({ browser }, info) => {
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  await signIn(page, 'cora');
  await hireSomeone(context);
  await page.goto('/game?view=town&place=leaderboard');
  await page.getByTestId('leaderboard-duel-guild-mira').click();
  const fight = await watchToTheEnd(page, 'Mira');
  await expect(fight.locator('.theater-chip.is-players')).toHaveCount(2);
  await expect(fight.locator('.theater-chip.is-enemies')).toHaveCount(2);
  await expect(fight.getByTestId('shared-battle-result')).toContainText(/Mira/);
  await page.screenshot({ path: info.outputPath('duel-rival.png') });
  const first = page.url();
  await fight.getByTestId('duel-again').click();
  await expect(page).not.toHaveURL(first);
  await expect(page.locator('.play-screen').getByTestId('fight-screen').locator('.theater-chip.is-enemies').first()).toContainText('Mira');
  await context.close();
});
