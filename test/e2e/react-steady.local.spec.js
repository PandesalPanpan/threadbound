import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

/** Notes where things are painted, frame by frame, so a jump that is gone again after one frame still counts. */
async function watch(page, watched) {
  await page.evaluate((selectors) => {
    const seen = {};
    const painted = new MessageChannel();
    painted.port1.onmessage = () => {
      if (window.steadyWatch !== seen) return;
      for (const [name, selector] of Object.entries(selectors)) {
        const node = [...document.querySelectorAll(selector)].filter((candidate) => candidate.offsetParent).at(-1);
        if (node) (seen[name] ||= new Set()).add(Math.round(node.getBoundingClientRect().top));
      }
      requestAnimationFrame(() => painted.port2.postMessage(0));
    };
    window.steadyWatch = seen;
    requestAnimationFrame(() => painted.port2.postMessage(0));
  }, watched);
}

/** How far each thing moved, in pixels, since `watch`. */
const moved = (page) => page.evaluate(() => {
  const seen = window.steadyWatch;
  window.steadyWatch = null;
  return Object.fromEntries(Object.entries(seen).map(([name, tops]) => [name, Math.max(...tops) - Math.min(...tops)]));
});

const steady = (distances, names) => {
  expect(Object.keys(distances).sort()).toEqual([...names].sort());
  for (const [name, distance] of Object.entries(distances)) expect(distance, `${name} moved`).toBeLessThanOrEqual(2);
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('local-login-games').click();
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  const { blackjack: { round } } = await (await page.request.get('/api/gambling')).json();
  if (round) await page.request.post(`/api/gambling/blackjack/${round.id}/stand`, { headers: { 'Idempotency-Key': `steady-clear-${round.id}` } });
  await page.reload();
  await expect(page.getByTestId('stream-connection')).toHaveClass(/is-live/);
  // As far away as a real server.
  await page.route('**/api/**', async (route) => { await new Promise((resolve) => setTimeout(resolve, 150)); await route.continue().catch(() => {}); });
});

const say = async (page, words) => {
  await page.getByTestId('stream-message').fill(words);
  await page.getByTestId('stream-send').click();
};

test('the Blackjack table and its buttons stay put through whole hands', async ({ page }) => {
  await say(page, 'blackjack 1');
  const table = page.locator('.stream-entry[data-own] .shell-blackjack-surface').last();
  const button = (name) => table.getByTestId(`shared-blackjack-${name}`);
  await expect(button('stand').or(button('play'))).toBeEnabled();
  await page.waitForTimeout(600);
  const played = new Set();
  await watch(page, { table: '.shell-blackjack-hands', buttons: '.shell-blackjack-surface .shell-card-actions .shell-button', composer: '.shell-composer' });
  for (let tap = 0; tap < 12 && !(tap >= 7 && played.size === 3); tap += 1) {
    const name = await button('play').count() ? 'play' : played.has('hit') ? 'stand' : 'hit';
    const before = await table.getAttribute('data-round-id');
    await button(name).click();
    played.add(name);
    // The answer brings a new card, a result, or a new hand.
    await expect(page.getByTestId('stream-busy')).toHaveCount(0);
    if (name === 'play') await expect(table).not.toHaveAttribute('data-round-id', before);
    await expect(button('stand').or(button('play'))).toBeEnabled();
    // Long enough for the check that follows each play, which used to bring the Resume bar.
    await page.waitForTimeout(450);
    await expect(page.getByTestId('resume-bar')).toHaveCount(0);
  }
  steady(await moved(page), ['table', 'buttons', 'composer']);
  expect(played.has('play')).toBe(true);
  if (await button('stand').count()) await button('stand').click();
});

test('Coinflip and Slots keep their buttons in place while they play', async ({ page }) => {
  await say(page, 'coinflip');
  const panel = page.getByTestId('gambling-rich-card');
  await expect(panel.getByTestId('coinflip-heads')).toBeEnabled();
  await page.waitForTimeout(400);
  await watch(page, { heads: '[data-testid=coinflip-heads]', stage: '[data-testid=game-stage]', composer: '.shell-composer' });
  for (let play = 0; play < 2; play += 1) {
    await panel.getByTestId('coinflip-heads').click();
    await expect(panel.getByTestId('gambling-last-result')).toHaveCount(0);
    await expect(panel.getByTestId('gambling-last-result')).toBeVisible();
    await expect(panel.getByTestId('coinflip-heads')).toBeEnabled();
  }
  steady(await moved(page), ['heads', 'stage', 'composer']);

  await panel.getByTestId('game-slots').click();
  await page.waitForTimeout(400);
  await watch(page, { spin: '[data-testid=slots-spin]', stage: '[data-testid=game-stage]' });
  await panel.getByTestId('slots-spin').click();
  await expect(panel.getByTestId('gambling-last-result')).toBeVisible();
  await expect(panel.getByTestId('slots-spin')).toBeEnabled();
  steady(await moved(page), ['spin', 'stage']);
});

test('typing a command does not push the chat box', async ({ page }) => {
  await watch(page, { composer: '.shell-composer' });
  await page.getByTestId('stream-message').pressSequentially('hun', { delay: 60 });
  await expect(page.getByTestId('stream-suggestions')).toBeVisible();
  const hint = await page.getByTestId('stream-suggestions').getByRole('button').first().boundingBox();
  expect(hint.height).toBeGreaterThanOrEqual(44);
  await page.getByTestId('stream-message').fill('');
  await expect(page.getByTestId('stream-suggestions')).toHaveCount(0);
  steady(await moved(page), ['composer']);
});
