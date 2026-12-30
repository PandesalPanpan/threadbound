import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const state = async (page) => (await page.request.get('/api/gambling')).json();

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

async function say(page, words) {
  await page.getByTestId('stream-message').fill(words);
  await page.getByTestId('stream-send').click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('local-login-games').click();
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  const { blackjack: { round } } = await state(page);
  if (round) await page.request.post(`/api/gambling/blackjack/${round.id}/stand`, { headers: { 'Idempotency-Key': `games-clear-${round.id}` } });
  await page.reload();
  await expect(page.getByTestId('stream-connection')).toHaveClass(/is-live/);
});

test('the games open without waiting, and the Gold total keeps the result secret until the coin lands', async ({ page }) => {
  await page.route('**/api/gambling', (route) => route.request().method() === 'GET' ? undefined : route.continue());
  await say(page, 'coinflip');
  const panel = page.getByTestId('gambling-rich-card');
  await expect(panel.getByTestId('coinflip-heads')).toBeVisible({ timeout: 1500 });
  await page.unroute('**/api/gambling', { behavior: 'ignoreErrors' });

  const { blackjack: { carriedGold: before } } = await state(page);
  const bar = page.locator('.game-shell-currency');
  await expect(bar).toContainText(String(before));
  const release = await hold(page, '**/api/gambling/coinflip');
  await panel.getByTestId('coinflip-heads').click();
  await expect(panel.locator('.game-coin')).toHaveClass(/is-turning/);
  await expect(bar).toContainText(String(before));
  release();
  await expect(panel.getByTestId('gambling-last-result')).toHaveText(/Landed (heads|tails)[+−]1 Gold/);
  const { blackjack: { carriedGold: after } } = await state(page);
  expect(Math.abs(after - before)).toBe(1);
  await expect(bar).toContainText(String(after));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('a Blackjack card is on its way from the tap, in one trip, and never shown before the server turns it', async ({ page }) => {
  let hand = null;
  for (let attempt = 0; attempt < 12 && hand?.status !== 'active'; attempt += 1) {
    const dealt = await page.request.post('/api/gambling/blackjack', { headers: { 'Idempotency-Key': `games-deal-${Date.now()}-${attempt}` }, data: { wager: 1 } });
    expect(dealt.ok()).toBe(true);
    hand = (await dealt.json()).blackjack.round;
  }
  expect(hand.status).toBe('active');
  await page.reload();
  await expect(page.getByTestId('stream-connection')).toHaveClass(/is-live/);
  const table = page.locator('.stream-entry[data-own]').getByTestId('shared-blackjack-active');
  await expect(table).toBeVisible();
  // Playable right here, so nothing offers a way back to it.
  await expect(page.getByTestId('resume-blackjack')).toHaveCount(0);

  const asked = [];
  page.on('request', (request) => { if (new URL(request.url()).pathname.startsWith('/api/gambling')) asked.push(`${request.method()} ${new URL(request.url()).pathname.split('/').pop()}`); });
  const release = await hold(page, '**/api/gambling/blackjack/*/hit');
  await table.getByTestId('shared-blackjack-hit').click();
  const drawing = table.getByTestId('shared-blackjack-drawing');
  await expect(drawing).toHaveText('?');
  await expect(drawing).toHaveAttribute('aria-label', 'Drawing a card');
  expect(asked[0]).toBe('POST hit');
  release();
  await expect(drawing).toHaveCount(0);
  const card = page.locator('.stream-entry[data-own]').locator('[data-testid="shared-blackjack-active"], [data-testid="shared-blackjack-result"]').last();
  await expect(card.locator('[data-testid^="shared-blackjack-player-card-"]')).toHaveCount(3);
});
