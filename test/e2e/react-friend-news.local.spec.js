import { expect, test } from '@playwright/test';
import { signIn } from './helpers/play-mock.js';

test('a friend who joins while your own tap is on its way still shows up', async ({ browser }) => {
  const contexts = [await browser.newContext(), await browser.newContext()];
  const page = await contexts[0].newPage();
  const friend = await contexts[1].newPage();
  await signIn(page, 'ana');
  await signIn(friend, 'bo');
  for (const { request } of contexts) await request.post('/api/party/leave');
  const { party } = await (await contexts[0].request.post('/api/party/create')).json();
  await page.goto('/game?view=town');
  await expect(page.getByTestId('world')).toBeVisible();

  // The answer to this player's own command is written before the friend joins and arrives after.
  let answer; let written;
  const sent = new Promise((resolve) => { answer = resolve; });
  const ready = new Promise((resolve) => { written = resolve; });
  await page.route('**/api/shop/purchases/bank-deposit-1', async (route) => {
    const response = await route.fetch();
    written();
    await sent;
    await route.fulfill({ response });
  });
  const dashboards = [];
  page.on('response', async (response) => { if (response.url().endsWith('/api/dashboard')) dashboards.push((await response.json()).party?.members.length); });
  await page.getByTestId('town-place-bank').click();
  await page.getByLabel('How much Gold?').fill('1');
  await page.waitForLoadState('networkidle');
  dashboards.length = 0;
  await page.getByRole('button', { name: 'Put in' }).click();
  await ready;
  expect((await contexts[1].request.post('/api/party/join', { data: { joinCode: party.joinCode } })).ok()).toBe(true);
  await page.waitForTimeout(400);
  expect(dashboards).toEqual([]);
  answer();
  await expect.poll(() => dashboards.at(-1)).toBe(2);
  for (const { request } of contexts) await request.post('/api/party/leave');
  for (const context of contexts) await context.close();
});
