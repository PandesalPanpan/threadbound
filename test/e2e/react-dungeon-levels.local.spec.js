import { expect, test } from '@playwright/test';
import { installDungeonRunRoutes } from '../../src/dungeon-run-routes.js';
import { httpFixture } from '../team-fixture.js';
import { expectPhoneReady, signIn } from './helpers/play-mock.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const HOLLOW = 'frayed-hollow';

/** The real run rules and a private database, so a test can start at any level and in any room. */
async function realRuns(page, { players = ['Ada'], as = 0, best = 0 } = {}) {
  const f = await httpFixture((app, { repository }) => { app.locals.realtimeHub = { broadcast() {} }; installDungeonRunRoutes(app, { repository }); }, { players });
  const { db } = f.repository;
  db.prepare('UPDATE players SET base_attack = 300, max_health = 900, current_health = 900').run();
  for (const id of f.ids) if (best) db.prepare('INSERT INTO player_dungeon_levels (player_id, dungeon_id, best_level) VALUES (?, ?, ?)').run(id, HOLLOW, best);
  const viewer = f.ids[as];
  const bestLevel = () => Number(db.prepare('SELECT best_level FROM player_dungeon_levels WHERE player_id = ?').get(viewer)?.best_level || 0);
  await page.route('**/api/dungeon-runs**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const { status, body } = request.method() === 'GET' ? await f.get(pathname, viewer)
      : await f.post(pathname, request.postDataJSON(), { playerId: viewer, idempotencyKey: request.headers()['idempotency-key'] });
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route('**/api/dashboard', async (route) => {
    try {
      const response = await route.fetch();
      const dashboard = await response.json();
      dashboard.character.id = viewer;
      for (const dungeon of dashboard.dungeons) if (dungeon.id === HOLLOW) dungeon.door.bestLevel = bestLevel();
      await route.fulfill({ response, json: dashboard });
    } catch { /* The page moved on before the answer. */ }
  });
  return {
    ...f,
    run: () => { const row = db.prepare("SELECT * FROM branching_runs WHERE status = 'active'").get(); return row && { ...row, state: JSON.parse(row.state_json) }; },
    /** Changes the saved run, to be next to any room without playing up to it. */
    put(change) {
      const { id, state } = this.run();
      change(state);
      db.prepare('UPDATE branching_runs SET state_json = ? WHERE id = ?').run(JSON.stringify(state), id);
    },
  };
}

const before = (type, change = () => {}) => (state) => {
  const stop = state.map.nodes.find((node) => node.type === type);
  state.currentNodeId = state.map.nodes.find((node) => node.next.includes(stop.id)).id;
  state.visited = [state.currentNodeId];
  change(state, stop);
};
const event = (eventId, change = () => {}) => before('event', (state, stop) => {
  stop.eventId = eventId;
  if (eventId === 'guarded-chest') stop.eventGroupId = 'iron-husk';
  change(state);
});
const settled = (page) => expect(page.locator('.run')).not.toHaveAttribute('aria-disabled', 'true');
/** Holds one command until released, like a very slow connection. */
async function hold(page, pattern) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => { await gate; await route.fallback(); });
  return async () => { release(); await page.unroute(pattern); };
}

test('a beaten Dungeon opens a harder level that says what is different and what it pays', async ({ page }) => {
  await signIn(page, 'depth');
  const f = await realRuns(page);
  try {
    await page.goto(`/game?view=dungeon&place=${HOLLOW}`);
    await expect(page.getByTestId('level-teaser')).toContainText('level 2');
    await expect(page.getByTestId('levels')).toHaveCount(0);

    await page.getByTestId('enter-dungeon').click();
    await expect(page.getByTestId('run-map')).toBeVisible();
    f.put(before('boss'));
    await page.goto('/game?view=dungeon');
    await page.getByTestId('run-go').click();
    await settled(page);
    await page.getByTestId('run-fight').click();
    await page.getByTestId('run-battle').getByRole('button', { name: 'Skip to battle result' }).click();
    await page.getByTestId('run-after-fight').click();
    await expect(page.getByTestId('run-opened-level')).toContainText('Level 2 is open');
    await page.getByTestId('run-done').click();

    await page.getByTestId('nav-dungeon').click();
    const door = page.getByTestId(`dungeon-door-${HOLLOW}`);
    await expect(door.getByTestId('best-level')).toHaveText('Level 1 beaten');
    await door.click();
    await expect(page.getByTestId('level-1')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('level-3').click();
    await expect(page.getByTestId('level-details')).toContainText('skill ready');
    await expect(page.getByTestId('enter-dungeon')).toBeDisabled();
    await expect(page.getByTestId('enter-blocked')).toHaveText('Beat level 2 first.');
    await page.getByTestId('level-2').click();
    await expect(page.getByTestId('level-details')).toContainText('More Elites');
    await expect(page.getByTestId('level-details')).toContainText('+50% Gold and XP');
    await expect(page.getByTestId('level-details')).toContainText('Rare item or better');
    await expect(page.getByTestId('level-advice')).toHaveText('Best from level 6, in good upgraded gear');
    await expectPhoneReady(page, expect);
    await page.getByTestId('enter-dungeon').click();
    await expect(page.locator('.run-head')).toContainText('Level 2');
    expect(f.run().state.level).toBe(2);
  } finally { await f.close(); }
});

test('a "?" room shows every effect first, and a certain choice lands on the tap', async ({ page }) => {
  await signIn(page, 'depth');
  const f = await realRuns(page);
  try {
    await page.goto(`/game?view=dungeon&place=${HOLLOW}`);
    await page.getByTestId('enter-dungeon').click();
    await expect(page.getByTestId('run-map')).toBeVisible();
    f.put(event('blood-shrine'));
    await page.goto('/game?view=dungeon');
    await page.locator('.run-node.is-event.is-open').click();
    await expect(page.getByTestId('run-choice')).toContainText('Blood Shrine');
    const go = await hold(page, '**/dungeon-runs/*/move');
    await page.getByTestId('run-go').click();
    await expect(page.getByTestId('event-blood-shrine')).toBeVisible();
    await go();
    await settled(page);
    const kneel = page.getByTestId('event-option-kneel');
    await expect(kneel).toContainText('Everyone loses 15% HP');
    await expect(page.getByTestId('event-option-warm')).toBeDisabled();
    await expectPhoneReady(page, expect);
    const choose = await hold(page, '**/dungeon-runs/*/event');
    await kneel.click();
    await expect(page.getByTestId('event-result')).toContainText('−15% HP each');
    await expect(page.locator('.run-held')).toContainText('1 card in play');
    expect(f.run().state.phase).toBe('event');
    await choose();
    await expect.poll(() => f.run().state.phase).toBe('map');
    await expect(page.getByTestId('event-result')).toContainText('−15% HP each');

    // The well has odds, so the phone waits to be told.
    f.put(event('coin-well', (state) => { state.loot.gold = 50; }));
    await page.goto('/game?view=dungeon');
    await page.locator('.run-node.is-event.is-open').click();
    await page.getByTestId('run-go').click();
    await settled(page);
    await expect(page.getByTestId('event-option-toss')).toContainText('50% chance: +24 Gold');
    await expect(page.getByTestId('event-option-toss')).toContainText('50% chance: nothing');
    const toss = await hold(page, '**/dungeon-runs/*/event');
    await page.getByTestId('event-option-toss').click();
    await expect(page.getByTestId('event-option-toss')).toBeDisabled();
    await expect(page.getByTestId('event-result')).toHaveCount(0);
    await toss();
    await expect(page.getByTestId('event-result')).toHaveText(/^(\+16|−8) Gold$/);

    // The chest names the Elite on its button, and turns into its room on the tap.
    f.put(event('guarded-chest'));
    await page.goto('/game?view=dungeon');
    await page.locator('.run-node.is-event.is-open').click();
    await page.getByTestId('run-go').click();
    await settled(page);
    await expect(page.getByTestId('event-option-fight')).toContainText('Iron Husk');
    await page.getByTestId('event-option-fight').click();
    await expect(page.getByTestId('run-prepare')).toBeVisible();
    await expect.poll(() => f.run().state.phase).toBe('prepare');
    await expect(page.getByTestId('run-error')).toHaveCount(0);
  } finally { await f.close(); }
});

test('in co-op the leader chooses the level and the "?" room, and a partner reads along', async ({ page }) => {
  await signIn(page, 'depth');
  const f = await realRuns(page, { players: ['Ada', 'Ben'], as: 1, best: 2 });
  try {
    const { PartyService } = await import('../../src/application/PartyService.js');
    const parties = new PartyService({ repository: f.repository });
    const { joinCode } = parties.createParty(f.ids[0]);
    parties.joinParty(f.ids[1], joinCode);
    parties.setReady(f.ids[1], true);
    await page.goto(`/game?view=dungeon&place=${HOLLOW}`);
    await expect(page.getByTestId('levels')).toContainText('The leader picks the level.');
    await expect(page.getByTestId('enter-dungeon')).toBeDisabled();
    expect((await f.post('/api/dungeon-runs', { dungeonId: HOLLOW, level: 3 })).status).toBe(200);
    f.put((state) => { event('old-camp')(state); state.currentNodeId = state.map.nodes.find((node) => node.type === 'event').id; state.phase = 'event'; });
    await page.goto('/game?view=dungeon');
    await expect(page.locator('.run-head')).toContainText('Level 3');
    await expect(page.getByTestId('event-old-camp')).toContainText('The leader chooses.');
    await expect(page.getByTestId('event-option-search')).toBeDisabled();
    await expect(page.getByTestId('run-continue')).toBeDisabled();
  } finally { await f.close(); }
});
