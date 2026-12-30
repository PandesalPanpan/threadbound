import { test, expect } from '@playwright/test';

test('the Codex shows what a player has beaten, opens a page over the list, and Back returns to it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('local-login-d').click();
  const hunt = await (await page.request.post('/api/hunt')).json();
  await page.goto('/codex');

  await expect(page.getByTestId('codex-status')).not.toHaveText('Loading…');
  await expect(page.getByTestId('codex-search')).toBeVisible();
  await expect(page.getByTestId('codex-entry').first()).toBeVisible();
  await expect(page.getByTestId('codex-goal-enemies')).toContainText(/\d+ of \d+/);
  await expect(page.getByTestId('codex-detail')).toHaveCount(0);

  await page.getByTestId('codex-goal-enemies').click();
  await expect(page.getByTestId('codex-tab-enemies')).toHaveAttribute('aria-pressed', 'true');
  // More monsters than one page holds: the rest wait behind one tap.
  await page.getByRole('button', { name: /^Show more/ }).click();
  await expect(page.locator('[data-testid="codex-entry"][data-entry-id="thread-wolf"]')).toContainText(/Not beaten yet|Beaten ×/);
  if (hunt.hunt.victory) await expect(page.locator(`[data-testid="codex-entry"][data-entry-id="${hunt.hunt.enemy.id}"]`)).toContainText('Beaten ×');

  // One word finds it, without asking the server again.
  const asked = [];
  page.on('request', (request) => { if (request.url().includes('/api/codex')) asked.push(request.url()); });
  await page.getByTestId('codex-search').fill('wisp');
  await expect(page.getByTestId('codex-entry').first()).toContainText(/wisp/i);
  await page.getByTestId('codex-entry').first().click();
  await expect(page.getByTestId('codex-detail')).toBeVisible();
  await expect(page.getByTestId('codex-detail-title')).toContainText(/wisp/i);
  await expect(page.getByTestId('codex-mechanics')).toContainText('HP');
  await expect(page).toHaveURL(/\/codex#enemies\//);
  const link = page.url();
  await page.screenshot({ path: 'ux-review/react-codex-mobile.png' });
  await page.goBack();
  await expect(page.getByTestId('codex-detail')).toHaveCount(0);
  await expect(page.getByTestId('codex-search')).toHaveValue('wisp');
  expect(asked).toEqual([]);
  await page.getByTestId('codex-search').fill('zzzz');
  await expect(page.getByTestId('codex-empty')).toBeVisible();

  // A link to one page opens that page, and its Back button leads to the list.
  await page.goto('/game');
  await page.goto(link);
  await expect(page.getByTestId('codex-detail-title')).toContainText(/wisp/i);
  await page.getByTestId('codex-back').click();
  await expect(page.getByTestId('codex-detail')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.setViewportSize({ width: 1440, height: 960 });
  await expect(page.getByRole('navigation', { name: 'Threadbound' })).toBeVisible();
  await expect(page.getByTestId('codex-detail')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  await page.screenshot({ path: 'ux-review/react-codex-desktop.png' });
});

test('the words on "Open Codex" sit in the middle of the button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('local-login-d').click();
  await page.getByTestId('stream-message').fill('codex');
  await page.getByTestId('stream-message').press('Enter');
  const button = page.getByRole('link', { name: /Open Codex/ });
  await expect(button).toBeVisible();
  const off = await button.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const words = range.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return Math.abs((words.top + words.bottom) / 2 - (box.top + box.bottom) / 2);
  });
  expect(off).toBeLessThanOrEqual(1.5);
});
