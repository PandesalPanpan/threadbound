import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const SHOTS = 'test-results/first-steps';
test.use({ viewport: { width: 390, height: 844 } });
// A dashboard answer can still be on its way when a test ends.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'wait' }));
test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

test('a new Hero is led from the first Hunt to the first teammate, and Heal is there before it is too late', async ({ page }) => {
  let hp = null;
  await page.route('**/api/dashboard', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (hp !== null) body.character.currentHealth = hp;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  await page.getByTestId('local-login-newcomer').click();
  await page.goto('/game');
  const step = page.getByTestId('next-step');
  await expect(step).toContainText('Win your first Hunt');
  await page.screenshot({ path: `${SHOTS}/welcome.png` });

  await step.click();
  const place = await step.boundingBox();
  const fight = page.locator('[data-replay-state]').last();
  await expect(fight).toHaveAttribute('data-replay-state', 'playing');
  expect(await step.boundingBox()).toEqual(place);
  await expect(step).toContainText('Win your first Hunt');
  await fight.getByRole('button', { name: 'Skip to battle result' }).click();
  await expect(step).toContainText('Hire your first teammate');
  expect(await step.boundingBox()).toEqual(place);

  // Low on HP: Hunt stays where it was, and the third button heals.
  const hunt = page.getByTestId('stream-context-hunt');
  const before = await hunt.boundingBox();
  hp = 12;
  await page.reload();
  const heal = page.getByTestId('stream-context-heal-now');
  await expect(heal).toContainText('Heal');
  await expect(hunt).toContainText('Only 12 HP left');
  expect(await hunt.boundingBox()).toEqual(before);
  await page.screenshot({ path: `${SHOTS}/low.png` });

  // At 0 HP nothing next to Heal leads to gambling.
  hp = 0;
  await page.reload();
  await expect(page.getByTestId('stream-context-recovery')).toBeVisible();
  await expect(page.getByTestId('stream-context-gambling')).toHaveCount(0);
  await expect(page.getByTestId('stream-context-team')).toBeVisible();

  hp = null;
  await page.reload();
  await step.click();
  await page.getByRole('button', { name: /^Hire .* for free$/ }).first().click();
  await expect(page.locator('[data-testid^="fighter-tab-"]')).toHaveCount(2);
  await expect(page.locator('[data-testid^="trait-row-"]').first()).toBeVisible();
  await page.getByRole('region', { name: 'Team bonuses' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/bonuses.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
