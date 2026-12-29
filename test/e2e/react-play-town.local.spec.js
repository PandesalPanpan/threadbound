import { test, expect } from '@playwright/test';
import { earnGoldWithWelcomeQuest } from './helpers/earn-gold.js';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

test('Town: talk, Quest, Shop with comparison, Bank, then equip from the Bag', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'c');
  // 8 for the sword and 5 for the Bank: an earlier Hunt may have left this Hero with 8 to 12.
  await earnGoldWithWelcomeQuest(page.context(), 13);
  await page.goto('/game?view=town');
  for (const place of ['shop', 'bank', 'quests', 'heal', 'travel', 'leaderboard']) await expect(page.getByTestId(`town-place-${place}`)).toBeVisible();
  await expectPhoneReady(page, expect);

  await page.getByTestId('town-place-shop').click();
  await expect(page).toHaveURL(/place=shop/);
  await page.getByTestId('shop-offer-bronze-sword').getByRole('button').click();
  const sheet = page.getByTestId('shop-sheet');
  await expect(sheet).toContainText('Attack+1');
  await sheet.getByRole('button', { name: 'Buy for 8 Gold' }).click();
  await expect(sheet).toHaveCount(0);

  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByTestId('town-place-bank').click();
  await page.getByLabel('How much Gold?').fill('5');
  await page.getByRole('button', { name: 'Put in' }).click();
  await expect(page.getByLabel('How much Gold?')).toHaveValue('');
  await expect(page.getByTestId('town-bank').locator('dd').nth(1)).toContainText('5');

  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByTestId('town-place-quests').click();
  await page.getByRole('button', { name: 'Take it on' }).first().click();
  await expect(page.getByTestId('town-quests')).toContainText('In progress');

  await page.getByTestId('nav-bag').click();
  await page.getByTestId('screen-bag').getByRole('button', { name: /Bronze Sword/ }).last().click();
  await page.getByRole('dialog').getByRole('button', { name: /^Equip/ }).click();
  await expect(page.getByTestId('screen-bag').getByRole('button', { name: /Weapon.*Bronze Sword/ })).toBeVisible();
  // The sheet closes once the server has answered. Measured before that, its buttons vanish mid-check.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectPhoneReady(page, expect);
  await page.goto('/game?view=profile');
  await expect(page.getByTestId('screen-profile')).toContainText('Bronze Sword');
});
