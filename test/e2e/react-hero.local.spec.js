import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect } from '@playwright/test';
import { createApp } from '../../src/app.js';
import { installAutoHuntRoutes } from '../../src/auto-hunt-routes.js';
import { installDungeonRunRoutes } from '../../src/dungeon-run-routes.js';
import { installStreetRoutes } from '../../src/street-routes.js';
import { installTeamRoutes } from '../../src/team-routes.js';
import { SQLiteArcManifestRepository } from '../../src/infrastructure/SQLiteArcManifestRepository.js';
import { SQLiteCodexRepository } from '../../src/infrastructure/SQLiteCodexRepository.js';
import { SQLiteGameRepository } from '../../src/infrastructure/SQLiteGameRepository.js';
import { expectNoticeUnderWideScreen, expectPhoneReady, signIn } from './helpers/play-mock.js';

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const shows = (scope, asset) => scope.locator(`img[data-visual-asset-id="character.${asset}.v1"]`);
const shot = (page, name) => (process.env.HERO_SHOTS ? page.screenshot({ path: `${process.env.HERO_SHOTS}/${name}.png` }) : null);

/** A game of its own, so a player can stand one Hunt away from a title. */
const test = base.extend({
  game: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), 'threadbound-hero-e2e-'));
    const repository = new SQLiteGameRepository({ filename: join(directory, 'game.sqlite') });
    const app = createApp({ config: { authMode: 'local', sessionSecret: 'hero-e2e-session-secret' }, threadedGateway: null, repository, codexRepository: new SQLiteCodexRepository({ database: repository.db }), manifestRepository: new SQLiteArcManifestRepository({ database: repository.db }) });
    for (const install of [installTeamRoutes, installDungeonRunRoutes, installAutoHuntRoutes, installStreetRoutes]) install(app, { repository });
    const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    app.locals.realtimeHub.attachWebSocketServer(server);
    await use({ baseURL: `http://127.0.0.1:${server.address().port}`, hunted: (playerId, count) => repository.db.prepare('INSERT INTO player_leaderboard_activity (player_id, hunt_count) VALUES (?1, ?2) ON CONFLICT(player_id) DO UPDATE SET hunt_count = ?2').run(playerId, count) });
    app.locals.realtimeHub.close();
    server.closeAllConnections();
    await new Promise((resolve) => { server.close(resolve); });
    repository.close();
    await rm(directory, { recursive: true, force: true });
  },
  baseURL: async ({ game }, use) => use(game.baseURL),
});

test('a player picks a look on the tap and everyone sees it, then earns a title and wears it', async ({ browser, baseURL, game }) => {
  test.setTimeout(90_000);
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ ...phone, baseURL, serviceWorkers: 'block' })));
  const [hanne, tobin] = await Promise.all(contexts.map((context) => context.newPage()));
  const hanneId = (await signIn(hanne, 'a')).id;
  await signIn(tobin, 'b');
  await tobin.goto('/game?view=town');
  await hanne.goto('/game?view=profile');

  // The picture changes before the server has answered.
  await hanne.getByTestId('open-looks').click();
  const sheet = hanne.getByTestId('look-sheet');
  await expect(sheet.getByTestId('look-soldier')).toBeDisabled();
  await expect(sheet.getByTestId('look-soldier')).toContainText('Reach level 4');
  let answer = () => {};
  const held = new Promise((resolve) => { answer = resolve; });
  await hanne.route('**/api/hero/look', async (route) => { await held; await route.continue(); });
  await sheet.getByTestId('look-archer').click();
  await expect(sheet.getByTestId('look-archer')).toHaveAttribute('aria-pressed', 'true');
  await expect(shows(hanne.locator('.profile-hero'), 'trail-hunter')).toBeVisible();
  answer();
  await expectPhoneReady(hanne, expect);
  await shot(hanne, 'looks');

  // Tobin's street follows without a reload.
  const hanneOnTobins = tobin.getByTestId(`neighbour-${hanneId}`);
  await expect(shows(hanneOnTobins, 'trail-hunter')).toHaveCount(1);

  // A refused choice goes back and says why.
  await hanne.unroute('**/api/hero/look');
  await hanne.route('**/api/hero/look', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'look_locked', message: 'Rogue is still locked.' }) }));
  await sheet.getByTestId('look-rogue').click();
  await expect(hanne.getByTestId('sheet-error')).toContainText('Rogue is still locked.');
  await expect(sheet.getByTestId('look-archer')).toHaveAttribute('aria-pressed', 'true');
  await hanne.unroute('**/api/hero/look');
  await hanne.keyboard.press('Escape');
  await shot(hanne, 'profile');

  // The tenth Hunt earns a title. The note waits for the fight to end.
  game.hunted(hanneId, 9);
  await hanne.goto('/game');
  await hanne.getByTestId('stream-context-hunt').click();
  const fight = hanne.locator('.stream-entry[data-own]').last();
  await expect(fight.locator('.theater.is-playing')).toBeVisible();
  await expect(shows(fight, 'trail-hunter').first()).toBeAttached();
  await expect(hanne.getByTestId('title-note')).toHaveCount(0);
  const note = hanne.getByTestId('title-note');
  await expect(note).toContainText('Trailblazer', { timeout: 40_000 });
  await expect(fight.locator('.theater.is-playing')).toHaveCount(0);
  await shot(hanne, 'note');
  await hanne.getByTestId('title-note-wear').click();
  await expect(note).toHaveCount(0);

  // It is under her name for herself, for Tobin, on her sheet and on the Leaderboard.
  await expect(hanneOnTobins).toContainText('Trailblazer');
  await hanneOnTobins.scrollIntoViewIfNeeded();
  await shot(tobin, 'street-other');
  await hanneOnTobins.click();
  await expect(tobin.getByTestId('neighbour-title')).toHaveText('Trailblazer');
  await shot(tobin, 'meeting');
  await tobin.keyboard.press('Escape');
  await tobin.getByTestId('street-count').click();
  await expect(tobin.getByTestId('street-list')).toContainText(/Trailblazer, level \d+/);
  await tobin.keyboard.press('Escape');
  await hanne.goto('/game?view=town');
  await expect(hanne.locator('.world__hero')).toContainText('Trailblazer');
  await shot(hanne, 'street-own');
  await hanne.goto('/game?view=town&place=leaderboard');
  await expect(hanne.getByTestId(`leaderboard-row-${hanneId}`)).toContainText('Trailblazer');
  await expect(shows(hanne.getByTestId(`leaderboard-row-${hanneId}`), 'trail-hunter')).toBeVisible();
  await hanne.getByTestId(`leaderboard-row-${hanneId}`).scrollIntoViewIfNeeded();
  await shot(hanne, 'leaderboard');

  await hanne.goto('/game?view=profile');
  await expect(hanne.locator('.play-head')).toContainText('Trailblazer');
  await hanne.getByTestId('open-titles').click();
  await expect(hanne.getByTestId('title-wolfbane')).toContainText('10/100');
  await shot(hanne, 'titles');
  await hanne.getByTestId('title-off-trailblazer').click();
  await expect(hanne.getByTestId('title-wear-trailblazer')).toBeVisible();
  await expect(hanne.locator('.play-head')).not.toContainText('Trailblazer');
  await expect(hanneOnTobins).not.toContainText('Trailblazer');
  await Promise.all(contexts.map((context) => context.close()));
});

test('looks and titles fit a narrow phone, and several new titles make one note', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, 'a');
  const news = [{ id: 'wolfbane', name: 'Wolfbane' }, { id: 'lord-of-the-deep', name: 'Lord of the Deep' }, { id: 'monster-scholar', name: 'Monster Scholar' }];
  await page.route('**/api/dashboard', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), titleNews: news } });
  });
  await page.route('**/api/hero', async (route) => {
    const response = await route.fetch();
    const hero = await response.json();
    await route.fulfill({ response, json: { ...hero, titles: hero.titles.map((title) => ({ ...title, earned: news.some(({ id }) => id === title.id) })), titleNews: news } });
  });
  await page.goto('/game?view=town');
  await expect(page.getByTestId('title-note')).toContainText('3 new titles');
  await expectPhoneReady(page, expect);
  await shot(page, 'note-many-360');
  await expectNoticeUnderWideScreen(page, expect, page.getByTestId('title-note'));
  await page.getByTestId('title-note-see').click();
  await expect(page.getByTestId('open-titles')).toContainText('3 new');
  await expect(page.getByTestId('title-note')).toHaveCount(0);
  await expectPhoneReady(page, expect);
  await page.getByTestId('open-titles').click();
  await expect(page.getByTestId('title-sheet').locator('em')).toHaveCount(3);
  await expectPhoneReady(page, expect);
  await shot(page, 'titles-360');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('open-titles')).not.toContainText('new');
  await page.getByTestId('open-looks').click();
  await expect(page.getByTestId('look-soldier')).toBeVisible();
  await shot(page, 'looks-360');
});
