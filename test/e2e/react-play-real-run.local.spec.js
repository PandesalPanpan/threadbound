import { test, expect } from '@playwright/test';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

// The other Dungeon tests play against a stand-in. This one uses the real server from hiring to leaving.
test('a new player is warned, hires a team, fights once, and leaves the Dungeon', async ({ page, context }) => {
  const read = async (path) => (await context.request.get(path)).json();
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'q');

  await page.goto('/game?view=dungeon');
  await page.getByTestId('dungeon-door-frayed-hollow').click();
  await page.getByTestId('enter-alone').getByRole('button', { name: 'Hire someone first' }).click();
  await expect(page.getByTestId('screen-team')).toBeVisible();
  for (let hired = 1; hired <= 3; hired += 1) {
    await page.locator('[data-testid^="hire-"] button:enabled').first().click();
    await expect.poll(async () => (await read('/api/team')).fighters.length).toBe(hired + 1);
    await expect(page.locator('[data-testid^="fighter-tab-"]')).toHaveCount(hired + 1);
  }

  await page.getByTestId('nav-dungeon').click();
  await page.getByTestId('dungeon-door-frayed-hollow').click();
  await expect(page.getByTestId('run-risk')).toContainText('3 teammates die for good');
  await expect(page.getByTestId('enter-alone')).toHaveCount(0);
  await expectPhoneReady(page, expect);
  await page.getByTestId('enter-dungeon').click();
  await expect(page.getByTestId('run-map')).toBeVisible();

  // Walking away keeps the run. The chat offers the way back, not a Hunt that would be refused.
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('resume-bar')).toContainText('Frayed Hollow');
  await expect(page.getByTestId('stream-context-hunt')).toHaveCount(0);
  await page.getByTestId('stream-context-dungeon').click();
  await page.getByTestId('run-go').click();
  await page.getByTestId('run-fight').click();
  await page.getByTestId('run-battle').getByRole('button', { name: 'Skip to battle result' }).click();
  await page.getByTestId('run-after-fight').click();

  // The first fight can be lost. Winning means leaving with the loot.
  const end = page.getByTestId('run-end');
  const leave = page.getByTestId('run-leave');
  await expect(end.or(leave)).toBeVisible();
  if (await leave.isVisible()) {
    await leave.click();
    await page.getByTestId('leave-confirm').getByRole('button', { name: 'Leave with loot' }).click();
  }
  await expect(end).toBeVisible();
  expect((await read('/api/resume')).items).toEqual([]);
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('resume-bar')).toHaveCount(0);
});
