import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AutoHuntService } from '../src/application/AutoHuntService.js';
import { DungeonRunService } from '../src/application/DungeonRunService.js';
import { EventBus } from '../src/application/EventBus.js';
import { GameService } from '../src/application/GameService.js';
import { GuildHallService } from '../src/application/GuildHallService.js';
import { HeroService } from '../src/application/HeroService.js';
import { HuntService } from '../src/application/HuntService.js';
import { heroStyles } from '../src/application/PlayerLooks.js';
import { StreetService } from '../src/application/StreetService.js';
import { TeamReader } from '../src/application/TeamReader.js';
import { createApp } from '../src/app.js';
import { AREA_CONTENT } from '../src/content/AreaContentCatalog.js';
import { FOUNDATION_GUILD_HALL_ROSTERS } from '../src/content/FoundationGuildHallCatalog.js';
import { HERO_LOOKS, heroLooksFor, heroVisualAssetId } from '../src/content/HeroLookCatalog.js';
import { TITLES } from '../src/content/TitleCatalog.js';
import { WORLD_NPCS } from '../src/content/TownCatalog.js';
import { isModernCharacterAssetId, resolveVisualAssetId } from '../src/content/VisualAssetCatalog.js';
import { HERO_MEASURES } from '../src/domain/HeroGoalPolicy.js';
import { experienceForLevel } from '../src/domain/LevelProgressionPolicy.js';
import { SQLiteArcManifestRepository } from '../src/infrastructure/SQLiteArcManifestRepository.js';
import { SQLiteBestiaryRepository } from '../src/infrastructure/SQLiteBestiaryRepository.js';
import { SQLiteCodexRepository } from '../src/infrastructure/SQLiteCodexRepository.js';
import { SQLiteDailyGoalRepository } from '../src/infrastructure/SQLiteDailyGoalRepository.js';
import { SQLiteDuelRepository } from '../src/infrastructure/SQLiteDuelRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { SQLiteHuntStreakRepository } from '../src/infrastructure/SQLiteHuntStreakRepository.js';
import { SQLitePlayerProgressionRepository } from '../src/infrastructure/SQLitePlayerProgressionRepository.js';
import { SQLiteSimulatedAdventurerRepository } from '../src/infrastructure/SQLiteSimulatedAdventurerRepository.js';
import { gameFixture, key } from './team-fixture.js';

function heroFixture(options) {
  const game = gameFixture(options);
  const eventBus = new EventBus();
  return { ...game, eventBus, heroes: new HeroService({ repository: game.repository, eventBus }) };
}
const reach = (repository, playerId, level) => new SQLitePlayerProgressionRepository({ database: repository.db }).grantExperience(playerId, experienceForLevel(level));
const titleOf = (view, id) => view.titles.find((title) => title.id === id);
const lookOf = (view, id) => view.looks.find((look) => look.id === id);
const winRuns = (repository, playerId, count) => {
  for (let index = 0; index < count; index += 1) {
    repository.db.prepare("INSERT INTO branching_runs (id, dungeon_id, status, version, state_json, created_at, updated_at) VALUES (?, 'frayed-hollow', 'won', 1, '{}', '', '')").run(`run-${index}`);
    repository.db.prepare('INSERT INTO branching_run_players (run_id, player_id) VALUES (?, ?)').run(`run-${index}`, playerId);
  }
};

test('every look is current art that belongs to nobody else, and every goal is something the game counts', () => {
  const enemies = Object.values(AREA_CONTENT).flatMap((area) => JSON.stringify(area).match(/mob\.[a-z-]+\.v1/g) || []);
  const taken = new Set([
    ...Object.values(WORLD_NPCS).map((npc) => npc.visualAssetId),
    ...Object.values(FOUNDATION_GUILD_HALL_ROSTERS).flat().map((entry) => resolveVisualAssetId(entry.adventurer, 'character')),
    ...enemies.map((id) => id.replace('mob.', 'character.')),
  ]);
  for (const look of HERO_LOOKS) {
    assert.ok(isModernCharacterAssetId(look.visualAssetId, 'character'), look.id);
    assert.ok(!taken.has(look.visualAssetId), `${look.id} already is somebody`);
  }
  for (const list of [HERO_LOOKS, TITLES]) for (const field of ['id', 'name']) assert.equal(new Set(list.map((entry) => entry[field])).size, list.length);
  assert.equal(new Set(HERO_LOOKS.map((look) => look.visualAssetId)).size, HERO_LOOKS.length);
  assert.ok(HERO_LOOKS.filter((look) => !look.goal).length >= 5);
  for (const { goal } of [...HERO_LOOKS, ...TITLES]) if (goal) assert.ok(HERO_MEASURES.includes(goal.measure) && goal.target > 0);
});

test('the picture old saves had stays, and stays on offer', () => {
  // Worked out before looks could be chosen.
  assert.equal(heroVisualAssetId('player-1'), 'character.road-sellsword.v1');
  assert.equal(heroVisualAssetId('player-2'), 'character.wayfarer-healer.v1');
  assert.equal(heroVisualAssetId('player-3', 'a-look-that-is-gone'), 'character.mine-breaker.v1');
  for (const id of ['player-1', 'player-2', 'player-3']) assert.equal(heroLooksFor(id).filter((look) => look.visualAssetId === heroVisualAssetId(id) && !look.goal).length, 1);
});

test('a chosen look is what every screen and fight shows, and nothing but the choice changes it', async () => {
  const game = heroFixture({ players: ['Ada', 'Bo'] });
  const { repository, heroes, eventBus, ids: [ada, bo] } = game;
  const archer = 'character.trail-hunter.v1';
  const before = heroStyles(repository).visualAssetId(ada);
  const gameService = new GameService({ repository, eventBus });
  assert.equal(gameService.dashboard(ada).character.visualAssetId, before);

  const told = [];
  const street = new StreetService({ describe: () => ({ name: 'Ada', level: 1, visualAssetId: heroStyles(repository).visualAssetId(ada) }), areaOf: () => 1, send: (message, players) => told.push([message, players]), beatMs: 5 });
  street.opened(ada, () => {});
  street.opened(bo, () => {});
  await new Promise((resolve) => { setTimeout(resolve, 15); });

  const outcome = heroes.chooseLook(ada, { lookId: 'archer' }, key());
  assert.deepEqual(outcome.events.map((event) => event.type), ['HeroChanged']);
  street.changed(ada);
  await new Promise((resolve) => { setTimeout(resolve, 15); });
  street.close();
  const [message, players] = told.at(-1);
  assert.ok(players.includes(bo));
  assert.equal(message.came[0].visualAssetId, archer);

  assert.equal(gameService.dashboard(ada).character.visualAssetId, archer);
  assert.equal(gameService.dashboard(bo).character.visualAssetId, heroVisualAssetId(bo));
  const now = game.now;
  assert.equal(new TeamReader({ repository }).team(ada, now())[0].visualAssetId, archer);
  const board = new GuildHallService({ repository: new SQLiteSimulatedAdventurerRepository({ database: repository.db }), gameRepository: repository }).browse('bellbloom').leaderboard;
  assert.equal(board.find((entry) => entry.id === ada).visualAssetId, archer);
  const fights = [];
  eventBus.subscribe((event) => { if (event.type === 'HuntResolved') fights.push(event); });
  const hunt = new HuntService({ repository, eventBus, now, rng: () => 0.5 }).hunt(ada);
  assert.equal(fights[0].playerVisualAssetId, archer);
  assert.equal(hunt.battle.combatants.find((fighter) => fighter.id === ada).visualAssetId, archer);
  game.close();
});

test('a look changed during a run shows in that run', () => {
  const { repository, heroes, playerId, now, close } = heroFixture();
  const runs = new DungeonRunService({ repository, now });
  const { view } = runs.start(playerId, { dungeonId: 'frayed-hollow' }, key());
  heroes.chooseLook(playerId, { lookId: 'spear' }, key());
  assert.equal(runs.get(playerId, view.id).run.team[0].visualAssetId, 'character.pike-recruit.v1');
  assert.equal(runs.active(playerId).run.team[0].visualAssetId, 'character.pike-recruit.v1');
  close();
});

test('a locked look says what it takes, opens when that is done, and a refused choice changes nothing', () => {
  const { repository, heroes, playerId, close } = heroFixture();
  const first = heroStyles(repository).visualAssetId(playerId);
  assert.deepEqual(lookOf(heroes.view(playerId), 'soldier').goal, { text: 'Reach level 4', current: 1, target: 4 });
  assert.throws(() => heroes.chooseLook(playerId, { lookId: 'soldier' }, key()), { code: 'look_locked', message: 'Soldier is still locked. Reach level 4.' });
  assert.throws(() => heroes.chooseLook(playerId, { lookId: 'the-king' }, key()), { code: 'invalid_look' });
  assert.equal(heroStyles(repository).visualAssetId(playerId), first);

  reach(repository, playerId, 4);
  assert.equal(lookOf(heroes.view(playerId), 'soldier').unlocked, true);
  heroes.chooseLook(playerId, { lookId: 'soldier' }, key());
  assert.equal(heroStyles(repository).visualAssetId(playerId), 'character.barracks-trainee.v1');
  if (heroLooksFor(playerId)[0].id === 'first') {
    heroes.chooseLook(playerId, { lookId: 'first' }, key());
    assert.equal(heroStyles(repository).visualAssetId(playerId), first);
  }
  close();
});

test('a repeated tap changes nothing, also when another choice came in between', () => {
  const { repository, heroes, playerId, close } = heroFixture();
  const same = key();
  heroes.chooseLook(playerId, { lookId: 'archer' }, same);
  heroes.chooseLook(playerId, { lookId: 'rogue' }, key());
  assert.equal(heroes.chooseLook(playerId, { lookId: 'archer' }, same).repeated, true);
  assert.equal(heroStyles(repository).visualAssetId(playerId), 'character.cutpurse-scout.v1');
  close();
});

test('choices are still there after a restart', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'threadbound-hero-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = join(directory, 'game.sqlite');
  const first = heroFixture({ filename });
  reach(first.repository, first.playerId, 10);
  first.heroes.view(first.playerId);
  first.heroes.wearTitle(first.playerId, { titleId: 'veteran' }, key());
  first.heroes.chooseLook(first.playerId, { lookId: 'warden' }, key());
  first.close();
  const again = new SQLiteGameRepository({ filename });
  const style = heroStyles(again).of(first.playerId);
  assert.deepEqual([style.title, style.visualAssetId], ['Veteran', 'character.crossroad-warden.v1']);
  again.close();
});

test('everything done before titles existed counts, from the tables that already kept it', () => {
  const { repository, heroes, playerId, stream, close } = heroFixture();
  const database = repository.db;
  for (let index = 0; index < 12; index += 1) stream.append({ kind: 'system', actorPlayerId: playerId, actorName: 'THREADBOUND', body: 'Hunt', eventType: 'HuntResolved' });
  new SQLiteHuntStreakRepository({ database }).saveInTransaction(playerId, 11);
  new SQLiteHuntStreakRepository({ database }).saveInTransaction(playerId, 0);
  for (let index = 0; index < 16; index += 1) new SQLiteBestiaryRepository({ database }).record(playerId, `enemy-${index}`);
  winRuns(repository, playerId, 3);
  for (let index = 0; index < 5; index += 1) new SQLiteDuelRepository({ database }).recordResult({ duelId: `duel-${index}`, challengerId: index ? playerId : 'other', opponentId: index ? 'other' : playerId, outcome: index ? 'win' : 'loss' });
  const goals = new SQLiteDailyGoalRepository({ database });
  for (const period of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) {
    goals.earnChest(playerId, { kind: 'daily', period, areaNumber: 1 });
    goals.openChest(playerId, { kind: 'daily', period }, period, {});
  }
  reach(repository, playerId, 10);

  const view = heroes.view(playerId);
  const earned = ['trailblazer', 'unbroken', 'monster-scholar', 'dungeon-delver', 'duelist', 'dependable', 'veteran'];
  assert.deepEqual(view.titles.filter((title) => title.earned).map((title) => title.id), earned);
  assert.deepEqual(view.titleNews.map((title) => title.id), earned, 'all in one note');
  assert.deepEqual(titleOf(view, 'wolfbane').goal, { text: 'Go on 100 Hunts', current: 12, target: 100 });
  assert.deepEqual(repository.listAchievements(playerId).map((entry) => entry.id).sort(), earned.map((id) => `title-${id}`).sort());

  heroes.markTitlesSeen(playerId);
  assert.deepEqual(heroes.view(playerId).titleNews, [], 'told once');
  close();
});

test('a title is given when its goal is met, told once, and only an earned one can be worn', () => {
  const { repository, heroes, eventBus, playerId, close } = heroFixture({ players: ['Ada', 'Bo'] });
  const service = new GameService({ repository, eventBus });
  winRuns(repository, playerId, 3);
  assert.throws(() => heroes.wearTitle(playerId, { titleId: 'duelist' }, key()), { code: 'title_locked', message: 'Duelist is not yours yet. Win 5 Duels.' });
  assert.throws(() => heroes.wearTitle(playerId, { titleId: 'king' }, key()), { code: 'invalid_title' });
  assert.deepEqual(service.dashboard(playerId).titleNews, []);

  for (let repeat = 0; repeat < 2; repeat += 1) eventBus.publish({ type: 'DungeonCompleted', playerId, dungeonId: 'frayed-hollow' });
  assert.deepEqual(service.dashboard(playerId).titleNews, [{ id: 'dungeon-delver', name: 'Dungeon Delver' }]);

  heroes.wearTitle(playerId, { titleId: 'dungeon-delver' }, key());
  const { character, titleNews } = service.dashboard(playerId);
  assert.equal(character.title, 'Dungeon Delver');
  assert.deepEqual(titleNews, []);
  heroes.wearTitle(playerId, { titleId: null }, key());
  assert.equal(service.dashboard(playerId).character.title, null);
  close();
});

test('a Duel against a player counts for whoever won it', () => {
  const { repository, eventBus, ids: [ada, bo], close } = heroFixture({ players: ['Ada', 'Bo'] });
  const duels = new SQLiteDuelRepository({ database: repository.db });
  for (let index = 0; index < 5; index += 1) duels.recordResult({ duelId: `duel-${index}`, challengerId: ada, opponentId: bo, outcome: 'loss' });
  eventBus.publish({ type: 'DuelResolved', playerId: ada, targetPlayerId: bo, opponentId: bo, outcome: 'loss' });
  assert.deepEqual(heroStyles(repository).of(bo).titleNews.map((title) => title.id), ['duelist']);
  assert.deepEqual(heroStyles(repository).of(ada).titleNews, []);
  close();
});

test('a dashboard costs no extra read for the look once it is known', () => {
  const { repository, eventBus, playerId, close } = heroFixture();
  const service = new GameService({ repository, eventBus });
  service.dashboard(playerId);
  const { styles } = heroStyles(repository);
  const { get } = styles;
  let reads = 0;
  styles.get = (id) => { reads += 1; return get.call(styles, id); };
  service.dashboard(playerId);
  assert.equal(reads, 0);
  close();
});

test('the routes answer with the new dashboard, and the Codex lists the titles', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'threadbound-hero-'));
  const repository = new SQLiteGameRepository({ filename: join(directory, 'game.sqlite') });
  const app = createApp({ config: { authMode: 'local', sessionSecret: 'hero-routes-secret' }, threadedGateway: null, repository, codexRepository: new SQLiteCodexRepository({ database: repository.db }), manifestRepository: new SQLiteArcManifestRepository({ database: repository.db }) });
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  t.after(async () => { server.closeAllConnections(); await new Promise((resolve) => { server.close(resolve); }); repository.close(); await rm(directory, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/auth/local`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'slot=a' });
  const Cookie = login.headers.get('set-cookie').split(';', 1)[0];
  const send = async (path, body, requestKey) => {
    const response = await fetch(`${base}${path}`, { method: 'POST', headers: { Cookie, 'Content-Type': 'application/json', ...(requestKey ? { 'Idempotency-Key': requestKey } : {}) }, body: JSON.stringify(body || {}) });
    return { status: response.status, body: await response.json() };
  };
  const chosen = await send('/api/hero/look', { lookId: 'runner' }, key());
  assert.equal(chosen.body.dashboard.character.visualAssetId, 'character.stable-runner.v1');
  assert.deepEqual([(await send('/api/hero/look', { lookId: 'seer' }, key())).status, (await send('/api/hero/look', { lookId: 'x' }, key())).status, (await send('/api/hero/look', { lookId: 'seer' })).status], [409, 422, 422]);
  assert.deepEqual((await send('/api/hero/titles/seen')).body, { dashboard: { titleNews: [] } });
  assert.equal((await fetch(`${base}/api/hero`)).status, 401);
  const codex = await (await fetch(`${base}/api/codex?category=achievements`, { headers: { Cookie } })).json();
  assert.ok(codex.entries.some((entry) => entry.title === 'Wolfbane' && entry.summary === 'Go on 100 Hunts.' && !entry.unlocked));
});

test('Auto-Hunt shows the chosen look too', () => {
  const { repository, heroes, playerId, now, close } = heroFixture();
  heroes.chooseLook(playerId, { lookId: 'alchemist' }, key());
  const auto = new AutoHuntService({ repository, now, huntService: new HuntService({ repository, eventBus: new EventBus(), now }) });
  assert.equal(auto.start(playerId, { maxMinutes: 30, minHpPercent: 40, lowHpAction: 'rest', goldTarget: null, lootTarget: null }, key()).view.autoHunt.team[0].visualAssetId, 'character.apprentice-alchemist.v1');
  close();
});
