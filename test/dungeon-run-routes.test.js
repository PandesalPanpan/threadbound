import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { SimpleDungeonService } from '../src/application/SimpleDungeonService.js';
import { PartyService } from '../src/application/PartyService.js';
import { ResumeService } from '../src/application/ResumeService.js';
import { TeamService } from '../src/application/TeamService.js';
import { installDungeonRunRoutes } from '../src/dungeon-run-routes.js';
import { SQLiteEquipmentRepository } from '../src/infrastructure/SQLiteEquipmentRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { installTeamRoutes } from '../src/team-routes.js';
import { gameFixture, httpFixture, key } from './team-fixture.js';

async function runFixture(t) {
  const resume = new ResumeService();
  const f = await httpFixture((app, { repository }) => {
    app.locals.resumeService = resume;
    installTeamRoutes(app, { repository });
    installDungeonRunRoutes(app, { repository });
  });
  t.after(f.close);
  f.resume = resume;
  f.repository.db.prepare('UPDATE players SET base_attack = 200, max_health = 400, current_health = 400').run();
  return f;
}

test('run routes follow the contract from preview to leaving', async (t) => {
  const f = await runFixture(t);
  assert.equal((await f.get('/api/dungeon-runs/active', null)).status, 401);
  assert.deepEqual((await f.get('/api/dungeon-runs/active')).body, { run: null });
  assert.equal((await f.get('/api/dungeon-runs/preview/frayed-hollow')).body.canEnter, true);
  assert.equal((await f.get('/api/dungeon-runs/preview/elsewhere')).status, 404);

  let { status, body: run } = await f.post('/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(run).sort(), [
    'cardChoices', 'cards', 'currentNodeId', 'dungeonId', 'enemies', 'fallen', 'healPlan', 'id', 'lastBattle', 'lastEvent', 'level', 'loot', 'map', 'name', 'openedArea', 'openedLevel', 'phase', 'players', 'potions', 'potionsLeft', 'restHealPercent', 'risk', 'shop', 'status', 'team', 'traits', 'version',
  ]);
  assert.deepEqual(f.resume.list(f.playerId), [{ kind: 'dungeon-run', id: run.id, title: run.name, detail: 'Your team is waiting', expiresAt: null }]);
  const open = run.map.nodes.find((node) => node.state === 'open');
  assert.deepEqual(Object.keys(open).sort(), ['col', 'id', 'next', 'row', 'state', 'threat', 'tiles', 'type']);
  const post = (command, body) => f.post(`/api/dungeon-runs/${run.id}/${command}`, { version: run.version, ...body });

  run = (await post('move', { nodeId: open.id })).body;
  assert.equal(run.phase, 'prepare');
  assert.ok(run.enemies.every((enemy) => enemy.position.y <= 2 && enemy.count === 1));
  assert.equal(new Set(run.enemies.map((enemy) => enemy.id)).size, run.enemies.length);
  run = (await post('formation', { placements: { [f.playerId]: { x: 2, y: 6 } } })).body;
  assert.deepEqual(run.team[0].position, { x: 2, y: 6 });
  f.messages.length = 0;
  run = (await post('fight')).body;
  assert.equal(run.lastBattle.outcome, 'victory');
  const hero = run.lastBattle.arenaReplay.combatants.find((unit) => unit.id === f.playerId);
  assert.deepEqual([hero.x, hero.y], [2, 6], 'the fight uses the chosen tile');
  assert.deepEqual(f.messages.map((message) => message.type), ['stream_entry', 'state_changed'], 'one receipt per fight');

  const stale = await f.post(`/api/dungeon-runs/${run.id}/leave`, { version: 1 });
  assert.deepEqual([stale.status, stale.body.error], [409, 'stale_run']);
  assert.equal((await f.post(`/api/dungeon-runs/${run.id}/leave`, { version: run.version }, { idempotencyKey: 'short' })).status, 422);
  assert.equal((await f.post('/api/dungeon-runs/unknown/leave', { version: 1 })).status, 404);
  const blocked = await f.post('/api/team/hire', { offerId: 'any' });
  assert.deepEqual([blocked.status, blocked.body.error], [409, 'activity_locked']);

  run = (await post('leave')).body;
  assert.equal(run.status, 'left');
  assert.deepEqual((await f.get('/api/dungeon-runs/active')).body, { run: null });
  assert.deepEqual(f.resume.list(f.playerId), [], 'a finished run is no longer unfinished business');
  assert.equal((await f.get(`/api/dungeon-runs/${run.id}`)).body.run.lastBattle.id, run.lastBattle.id);
});

test('a live notice names its command, and brings a partner the new view', async (t) => {
  const resume = new ResumeService();
  const f = await httpFixture((app, { repository }) => {
    app.locals.resumeService = resume;
    installDungeonRunRoutes(app, { repository });
  }, { players: ['Ada', 'Ben'] });
  t.after(f.close);
  const [ada, ben] = f.ids;
  f.repository.db.prepare('UPDATE players SET base_attack = 200, max_health = 400, current_health = 400').run();
  const parties = new PartyService({ repository: f.repository });
  parties.joinParty(ben, parties.createParty(ada).joinCode);
  parties.setReady(ben, true);
  let { body: run } = await f.post('/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  const send = async (command, body, playerId = ada) => {
    f.messages.length = 0;
    const idempotencyKey = key();
    run = (await f.post(`/api/dungeon-runs/${run.id}/${command}`, { version: run.version, ...body }, { playerId, idempotencyKey })).body;
    const notices = f.messages.filter((message) => message.eventType === 'DungeonRunChanged');
    assert.ok(notices.every((notice) => notice.command === idempotencyKey), command);
    return notices;
  };
  const moved = await send('move', { nodeId: run.map.nodes.find((node) => node.state === 'open').id });
  assert.deepEqual(moved.map((notice) => [notice.playerIds, Boolean(notice.view)]), [[[ada], false], [[ben], true]]);
  assert.deepEqual([moved[1].view.version, moved[1].view.phase], [run.version, 'prepare']);
  await send('ready', { ready: true }, ben);
  await send('ready', { ready: true });
  const fought = await send('fight');
  assert.deepEqual(fought.map((notice) => [notice.playerIds, Boolean(notice.view)]), [[[ada, ben], false]], 'the replay is fetched, not pushed');
  const left = await send('leave', {}, ben);
  assert.equal(left.find((notice) => notice.playerIds.includes(ada)).view.status, 'left');
});

test('simultaneous fight requests resolve one fight', async (t) => {
  const f = await runFixture(t);
  let { body: run } = await f.post('/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  ({ body: run } = await f.post(`/api/dungeon-runs/${run.id}/move`, { version: run.version, nodeId: run.map.nodes.find((node) => node.state === 'open').id }));
  const responses = await Promise.all(Array.from({ length: 4 }, () => f.post(`/api/dungeon-runs/${run.id}/fight`, { version: run.version })));
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409, 409, 409]);
  assert.equal((await f.get('/api/dungeon-runs/active')).body.run.version, run.version + 1);
});

test('a database from before teams and runs upgrades in place', () => {
  const folder = mkdtempSync(join(tmpdir(), 'threadbound-upgrade-'));
  let repository;
  try {
    const filename = join(folder, 'old.sqlite');
    const old = gameFixture({ filename });
    const weapon = old.giveItem('weapon');
    new SQLiteEquipmentRepository({ database: old.repository.db }).equip(old.playerId, weapon.id);
    new SimpleDungeonService({ repository: old.repository, eventBus: { publish() {}, subscribe() {} } }).startDungeon(old.playerId, 'frayed-hollow');
    const savedRun = old.repository.getActiveRun(old.playerId);
    for (const table of ['branching_run_battles', 'branching_run_players', 'branching_runs', 'teammate_equipment', 'teammates', 'player_recruit_rosters', 'player_activity_locks', 'game_commands']) {
      old.repository.db.exec(`DROP TABLE IF EXISTS ${table}`);
    }
    old.close();

    repository = new SQLiteGameRepository({ filename });
    const service = new TeamService({ repository });
    const team = service.view(old.playerId);
    assert.equal(team.fighters[0].equipment.weapon.id, weapon.id);
    assert.equal(team.locked, 'dungeon-run', 'the older saved run is still active');
    assert.deepEqual(repository.getActiveRun(old.playerId), savedRun);
    assert.throws(() => service.hire(old.playerId, { offerId: team.roster.offers[0].id }, key()), { code: 'activity_locked' });
  } finally {
    repository?.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
