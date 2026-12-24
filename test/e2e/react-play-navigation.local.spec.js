import { test, expect } from '@playwright/test';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

const PHONE = { width: 390, height: 844 };

test('the bottom bar opens every screen, and Back returns through them', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page, 'c');
  await page.goto('/game');
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  const bar = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
  const composer = await page.getByTestId('stream-composer').boundingBox();
  expect(bar.y + bar.height).toBeLessThanOrEqual(PHONE.height);
  expect(composer.y + composer.height).toBeLessThanOrEqual(bar.y);

  for (const view of ['team', 'dungeon', 'town', 'bag']) {
    await page.getByTestId(`nav-${view}`).click();
    await expect(page).toHaveURL(new RegExp(`view=${view}`));
    await expect(page.getByTestId(`screen-${view}`)).toBeVisible();
    await expect(page.getByTestId(`nav-${view}`)).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('stream-composer')).toBeHidden();
  }
  await page.goBack();
  await expect(page.getByTestId('screen-town')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('screen-town')).toBeVisible();
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  await expect(page).toHaveURL(/\/game$/);
});

test('screens without a server say so plainly instead of inventing a team', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page, 'c');
  await page.route(/\/api\/(team|dungeon-runs\/active)$/, (route) => route.fulfill({ status: 404, contentType: 'text/html', body: '<!DOCTYPE html><pre>Cannot GET</pre>' }));
  await page.goto('/game?view=team');
  await expect(page.getByTestId('play-failure')).toContainText("Your team isn't open yet");
  await expect(page.getByTestId('play-failure')).not.toContainText('<');
  await page.goto('/game?view=dungeon');
  await expect(page.getByTestId('play-failure')).toContainText("The Dungeon isn't open yet");
  await page.unroute(/\/api\/(team|dungeon-runs\/active)$/);
  await page.route('**/api/team', (route) => route.abort());
  await page.goto('/game?view=team');
  await expect(page.getByTestId('play-failure')).toContainText("Can't reach the game");
});

test('a Hunt plays in chat, opens full screen, fits every size, and leads to the next one', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page, 'c');
  await page.goto('/game');
  const topHealth = page.getByTestId('game-shell-health');
  const healthBefore = await topHealth.innerText();
  await page.getByTestId('stream-context-hunt').click();
  const card = page.getByTestId('stream-hunt-rich-card').last();
  const inline = card.getByTestId('shared-battle-surface');
  await expect(inline).toHaveAttribute('data-replay-state', 'playing');
  await expect(inline.locator('.theater-stage')).toBeInViewport({ ratio: 0.9 });
  await expect(inline.getByTestId('shared-battle-result')).toHaveCount(0);
  // The top bar must not give away the result.
  await expect(topHealth).toHaveText(healthBefore);
  await inline.getByRole('button', { name: 'Pause battle replay' }).click();
  const before = Number(await inline.getAttribute('data-replay-progress'));
  await inline.getByRole('button', { name: 'Watch full screen' }).click();

  const fight = page.getByTestId('fight-screen').getByTestId('shared-battle-surface');
  await expect(fight).toBeVisible();
  await expect.poll(async () => Number(await fight.getAttribute('data-replay-progress'))).toBeGreaterThanOrEqual(before);
  for (const size of [{ width: 360, height: 740 }, { width: 1440, height: 960 }, PHONE]) {
    await page.setViewportSize(size);
    await expectPhoneReady(page, expect);
    const stage = await fight.locator('.theater-stage').boundingBox();
    expect(stage.height).toBeGreaterThan(size.height * 0.35);
    await expect.poll(async () => (await fight.locator('.theater-standee__art').first().boundingBox()).height).toBeGreaterThan(100);
  }

  // Hit numbers must stay readable in every browser and never cover the health bar they belong to.
  await fight.getByRole('button', { name: 'Restart battle replay' }).click();
  const seen = await fight.evaluate(async (root) => {
    const result = { numbers: 0, covering: 0, stroked: 0 };
    const until = performance.now() + 4000;
    while (performance.now() < until && root.dataset.replayState !== 'complete') {
      for (const number of root.querySelectorAll('.theater-number')) {
        const bar = root.querySelector(`[data-plate-for="${number.dataset.targetId}"] .theater-plate__hp`)?.getBoundingClientRect();
        const box = number.getBoundingClientRect();
        if (!bar || !box.width) continue;
        result.numbers += 1;
        if (box.top + box.height * 0.15 < bar.bottom && box.bottom > bar.top) result.covering += 1;
        if (parseFloat(getComputedStyle(number).webkitTextStrokeWidth) > 0) result.stroked += 1;
      }
      await new Promise(requestAnimationFrame);
    }
    return result;
  });
  expect(seen.numbers).toBeGreaterThan(0);
  expect(seen).toMatchObject({ covering: 0, stroked: 0 });

  // A short fight can end while it is watched, and Skip is off once it has.
  await fight.getByRole('button', { name: 'Restart battle replay' }).click();
  await fight.getByRole('button', { name: 'Skip to battle result' }).click();
  await expect(fight.getByTestId('shared-battle-result')).toBeVisible();
  const first = await fight.getAttribute('data-replay-battle-id');
  // A lost Hunt leaves the Hero at 0 HP, so the button heals before the next one.
  const next = page.getByTestId('fight-heal').or(page.getByTestId('hunt-again'));
  await expect(next).toBeVisible();
  if (await page.getByTestId('fight-heal').isVisible()) await page.getByTestId('fight-heal').click();
  await page.getByTestId('hunt-again').click();
  await expect(fight).not.toHaveAttribute('data-replay-battle-id', first);
  await expect(fight).toHaveAttribute('data-replay-state', 'playing');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fight.getByRole('button', { name: 'Restart battle replay' }).click();
  await expect(fight.locator('.theater-number').first()).toBeAttached();
  await expect(fight.locator('.theater-fx.is-shot')).toHaveCount(0);
  await expect(fight).toHaveAttribute('data-replay-state', 'complete', { timeout: 20_000 });
  await expect(fight.getByTestId('shared-battle-result')).toBeVisible();

  await page.goBack();
  await expect(page.getByTestId('stream-composer')).toBeVisible();
  await expect(page.getByTestId('stream-hunt-rich-card').last()).toBeInViewport();
});
