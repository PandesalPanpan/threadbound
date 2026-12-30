import { test, expect } from '@playwright/test';
import { createPlayServer } from '../fixtures/play-contract.js';
import { expectPhoneReady, installPlayServer, signIn } from './helpers/play-mock.js';

async function openTeam(page, options = {}) {
  const character = await signIn(page, 'd');
  const server = createPlayServer({ playerId: character.id, heroName: character.displayName, ...options });
  await installPlayServer(page, server);
  await page.goto('/game?view=team');
  await expect(page.getByTestId('fighter-detail')).toBeVisible();
  return { server, character };
}

test('tap a fighter, tap a tile, and the formation is saved with a swap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { server, character } = await openTeam(page);
  await expectPhoneReady(page, expect);
  await page.getByTestId('formation-3-5').click();
  await expect(page.getByTestId('formation-3-5')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('formation-6-6').click();
  await expect(page.getByTestId('formation-6-6')).toHaveAttribute('aria-label', new RegExp(character.displayName));
  const saved = server.state.requests.find((request) => request.path === '/api/team/formation');
  expect(saved.body.placements[character.id]).toEqual({ x: 6, y: 6 });
  expect(saved.key).toBeTruthy();
  await page.getByTestId('formation-4-7').click();
  await expect(page.getByTestId('formation-6-6')).toHaveAttribute('aria-label', /Orla Fen/);
  await expect(page.getByTestId('formation-4-7')).toHaveAttribute('aria-label', new RegExp(character.displayName));
});

test('the free recruit joins, a full team blocks hiring, and Dismiss asks first', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  page.on('dialog', () => { throw new Error('No browser dialogs'); });
  const { server } = await openTeam(page);
  await expect(page.getByTestId('hire-offer-sefa')).toContainText('196 Gold short');
  await page.getByRole('button', { name: 'Hire Pim for free' }).click();
  await expect(page.getByTestId('fighter-tab-recruit-pim')).toBeVisible();
  await expect(page.getByTestId('hire-offer-bram')).toContainText('Team is full');
  await page.getByTestId('fighter-tab-recruit-pim').click();
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  const confirm = page.getByTestId('dismiss-confirm');
  await expect(confirm).toContainText('leaves for good');
  await confirm.getByRole('button', { name: 'Keep Pim' }).click();
  expect(server.state.requests.some((request) => request.path === '/api/team/dismiss')).toBe(false);
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await page.getByRole('button', { name: 'Dismiss Pim' }).click();
  await expect(page.getByTestId('fighter-tab-recruit-pim')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hire Bram Oxley for 40 Gold' })).toBeEnabled();
});

test('traits explain their next step and gear can come off', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTeam(page);
  await expect(page.getByTestId('trait-wayfarer')).toContainText('Active');
  await expect(page.getByTestId('trait-ashen')).toContainText('1 more');
  await page.getByTestId('trait-ashen').click();
  await expect(page.getByText('Ashen fighters hit harder below half HP.')).toBeVisible();
  await expect(page.getByTestId('trait-row-wayfarer').getByRole('button', { name: /^Show / })).toHaveCount(2);
  await page.getByTestId('trait-row-ashen').getByRole('button', { name: 'Show Tomas Reed' }).click();
  await expect(page.getByTestId('fighter-detail')).toContainText('Tomas Reed');
  await page.getByRole('tab', { name: 'You' }).click();
  await page.getByTestId('gear-weapon').click();
  const sheet = page.getByTestId('team-gear-sheet');
  await expect(sheet).toContainText('Bronze Sword');
  await sheet.getByRole('button', { name: 'Take off' }).click();
  await expect(page.getByTestId('gear-weapon')).toHaveAttribute('aria-label', 'Weapon: empty');
});

test('a locked team can be read but not changed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { server } = await openTeam(page);
  server.handle('POST', '/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  await page.reload();
  await expect(page.getByTestId('team-locked')).toContainText('in a Dungeon');
  await expect(page.getByTestId('formation-3-5')).toBeDisabled();
});
