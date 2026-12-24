import { test, expect } from '@playwright/test';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

// Plays against the real server, whose sweep takes the first fight within seconds.
test('Auto-Hunt goes out, fights while the player is away, and reports back', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'r');
  await page.goto('/game');
  await page.getByTestId('stream-context-auto-hunt').click();
  await expect(page.getByTestId('screen-auto-hunt')).toBeVisible();
  await expectPhoneReady(page, expect);
  await page.getByTestId('auto-maxMinutes-480').click();
  await page.getByTestId('auto-lowHpAction-stop').click();
  await page.getByTestId('auto-start').click();
  await expect(page.getByTestId('auto-time')).toHaveText(/^(8:00:00|7:59:\d\d)$/);

  // Leave the game completely, then come back.
  await page.goto('about:blank');
  await expect.poll(async () => (await (await context.request.get('/api/auto-hunt')).json()).autoHunt.totals.fights, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.goto('/game');
  await expect(page.getByTestId('resume-auto-hunt')).toContainText('won');
  await expect(page.getByTestId('stream-context-hunt')).toHaveCount(0);
  await page.getByTestId('nav-team').click();
  await expect(page.getByTestId('team-locked')).toContainText('Auto-hunting');
  await page.goBack();

  await page.getByTestId('resume-auto-hunt').click();
  await expect(page.getByTestId('auto-progress')).toContainText(/\d\/\d/);
  await expectPhoneReady(page, expect);
  await page.getByTestId('auto-stop').click();
  await expect(page.getByTestId('auto-result')).toContainText('You called them back');
  await expect(page.getByTestId('auto-lowHpAction-stop')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('adventure-stream-log')).toContainText('Auto-Hunt ended');
  await expect(page.getByTestId('resume-bar')).toHaveCount(0);
  await expect(page.getByTestId('stream-context-hunt')).toBeVisible();
});
