import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { AdventureService } from '../src/application/AdventureService.js';
import { BankService } from '../src/application/BankService.js';
import { CookingService } from '../src/application/CookingService.js';
import { DuelService } from '../src/application/DuelService.js';
import { DungeonRunService } from '../src/application/DungeonRunService.js';
import { HuntService } from '../src/application/HuntService.js';
import { InventoryService } from '../src/application/InventoryService.js';
import { PartyService } from '../src/application/PartyService.js';
import { ShopService } from '../src/application/ShopService.js';
import { SimpleDungeonService } from '../src/application/SimpleDungeonService.js';
import { TeamService } from '../src/application/TeamService.js';
import { SQLiteInventoryRepository } from '../src/infrastructure/SQLiteInventoryRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { guessRunCommand } from '../frontend/src/shell/optimistic.js';
import { gameFixture, key } from './team-fixture.js';

const stew = { id: 'stew', name: 'Stew', areaNumber: 1, ingredients: [{ itemDefinitionId: 'red-herb', quantity: 1 }], buff: { code: 'attack_boost_minor', fights: 2 } };
const bus = { publish() {}, subscribe() {} };

function runFixture(options = {}) {
  const game = gameFixture(options);
  const { repository, now } = game;
  const team = new TeamService({ repository, now });
  const runs = new DungeonRunService({ repository, now, seedFactory: () => options.seed || 'service-seed' });
  const parties = new PartyService({ repository });
  const f = {
    ...game, team, runs, parties,
    buff: (attack, playerId = game.playerId) => repository.db.prepare('UPDATE players SET base_attack = ?, max_health = 400, current_health = 400 WHERE id = ?').run(attack, playerId),
    hireFree: (playerId = game.playerId) => team.hire(playerId, { offerId: team.view(playerId).roster.offers[0].id }, key()).view.fighters.at(-1),
    start: (playerId = game.playerId, dungeonId = 'frayed-hollow') => runs.start(playerId, { dungeonId }, key()).view,
    do: (command, run, body = {}, playerId = game.playerId) => runs[command](playerId, run.id, { version: run.version, ...body }, key()).view,
    party() {
      const { joinCode } = parties.createParty(game.ids[0]);
      parties.joinParty(game.ids[1], joinCode);
      parties.setReady(game.ids[1], true);
    },
    openNode: (run, type) => run.map.nodes.find((node) => node.state === 'open' && (!type || node.type === type)),
    /** Rewrites saved state, to reach late stops without playing every fight. */
    jump(run, change) {
      const saved = runs.runs.getForPlayer(run.id, game.playerId);
      change(saved.state);
      repository.db.prepare('UPDATE branching_runs SET state_json = ? WHERE id = ?').run(JSON.stringify(saved.state), run.id);
      return runs.get(game.playerId, run.id).run;
    },
    before: (type) => (state) => {
      const stop = state.map.nodes.find((node) => node.type === type && node.row > 0);
      state.currentNodeId = state.map.nodes.find((node) => node.next.includes(stop.id)).id;
    },
  };
  f.moveTo = (run, type, playerId) => {
    const placed = f.jump(run, f.before(type));
    return f.do('move', placed, { nodeId: f.openNode(placed, type).id }, playerId);
  };
  return f;
}
const code = (expected) => (error) => error.code === expected || assert.fail(`${error.code}: ${error.message}`);

test('a run starts from the preview, locks the player, and a reload finds it again', () => {
  const f = runFixture();
  f.hireFree();
  f.repository.addThreadDust(f.playerId, 25);
  const preview = f.runs.preview(f.playerId, 'frayed-hollow');
  assert.equal(preview.canEnter, true);
  assert.equal(preview.reason, null);
  assert.deepEqual(preview.risk, { carriedGold: 25, lootGold: 0, lootItems: 0, teammates: 1 });
  const run = f.start();
  assert.deepEqual([run.version, run.status, run.phase, run.team.length], [1, 'active', 'map', 2]);
  assert.equal(f.team.view(f.playerId).locked, 'dungeon-run');
  assert.deepEqual(f.runs.active(f.playerId).run, run);
  assert.throws(() => f.start(), code('activity_locked'));
  assert.equal(f.runs.preview(f.playerId, 'frayed-hollow').canEnter, false);
  assert.ok(run.map.nodes.filter((node) => ['fight', 'elite', 'boss'].includes(node.type)).every((node) => node.threat.length > 0), 'enemies are visible first');
  f.close();
});

test('nobody enters with a fighter at 0 HP', () => {
  const f = runFixture();
  const mate = f.hireFree();
  f.team.teams.setHealth(mate.id, 0, f.now().toISOString());
  assert.equal(f.runs.preview(f.playerId, 'frayed-hollow').reason, `${mate.name} is at 0 HP. Heal or wait before entering.`);
  assert.throws(() => f.start(), code('fighter_down'));
  f.advance(60);
  assert.equal(f.start().team[1].hp, Math.floor(mate.maxHp / 10));
  f.close();
});

test('one fight commits once: retry, double click, and stale version', () => {
  const f = runFixture();
  f.buff(200);
  let run = f.start();
  run = f.do('move', run, { nodeId: f.openNode(run).id });
  const requestKey = key();
  const body = { version: run.version };
  const first = f.runs.fight(f.playerId, run.id, body, requestKey);
  const retry = f.runs.fight(f.playerId, run.id, body, requestKey);
  assert.equal(first.repeated, false);
  assert.equal(retry.repeated, true);
  assert.deepEqual(retry.view, first.view);
  assert.throws(() => f.runs.fight(f.playerId, run.id, body, key()), code('stale_run'));
  assert.equal(f.runs.active(f.playerId).run.version, run.version + 1);
  assert.equal(first.view.loot.gold, first.view.lastBattle.rewards.gold);
  assert.equal(first.view.lastBattle.arenaReplay.kind, 'arena-combat-replay');
  assert.equal(f.receipts().filter((entry) => entry.eventType === 'DungeonRunFight').length, 1);
  assert.equal(f.gold(), 0, 'found Gold is still at risk');
  assert.ok(!JSON.stringify(first.view).includes('service-seed'), 'the run seed never reaches the browser');
  f.close();
});

test('a crash inside a fight leaves the run exactly as it was', () => {
  const f = runFixture();
  f.buff(200);
  let run = f.start();
  run = f.do('move', run, { nodeId: f.openNode(run).id });
  const saveBattle = f.runs.runs.saveBattle;
  const requestKey = key();
  f.runs.runs.saveBattle = () => { throw new Error('disk full'); };
  assert.throws(() => f.runs.fight(f.playerId, run.id, { version: run.version }, requestKey), /disk full/);
  assert.deepEqual(f.runs.active(f.playerId).run, run);
  f.runs.runs.saveBattle = saveBattle;
  assert.equal(f.runs.fight(f.playerId, run.id, { version: run.version }, requestKey).view.version, run.version + 1);
  f.close();
});

test('a dead teammate is gone for good, the retry does not kill twice, and gear comes home on leaving', () => {
  const f = runFixture();
  f.buff(30);
  const mate = f.hireFree();
  const coat = f.giveItem('armor');
  f.team.equip(f.playerId, { fighterId: mate.id, itemId: coat.id }, key());
  f.team.formation(f.playerId, { placements: { [f.playerId]: { x: 7, y: 7 }, [mate.id]: { x: 3, y: 5 } } }, key());
  let run = f.start();
  run = f.jump(run, (state) => { Object.assign(state.team[1], { hp: 1, defense: 0 }); });
  run = f.moveTo(run, 'fight');
  const requestKey = key();
  const after = f.runs.fight(f.playerId, run.id, { version: run.version }, requestKey).view;
  f.runs.fight(f.playerId, run.id, { version: run.version }, requestKey);
  assert.deepEqual(after.lastBattle.deaths, [mate.id]);
  assert.deepEqual(after.fallen.map((fighter) => fighter.id), [mate.id]);
  assert.equal(after.risk.teammates, 0);
  assert.equal(after.loot.items.filter((item) => item.id === coat.id).length, 1);
  assert.equal(f.team.view(f.playerId).fighters.length, 1, 'death is permanent right away');
  assert.match(f.receipts().at(-1).body, new RegExp(`${mate.name} died\\.$`));

  const left = f.do('leave', after);
  assert.deepEqual([left.status, left.phase], ['left', 'finished']);
  assert.equal(f.gold(), after.loot.gold);
  f.team.equip(f.playerId, { fighterId: f.playerId, itemId: coat.id }, key());
  assert.equal(f.team.view(f.playerId).locked, null);
  assert.equal(f.team.view(f.playerId).fighters.length, 1, 'leaving does not bring them back');
  f.close();
});

test('a full wipe takes teammates, their gear, run loot, and carried Gold, but not the Hero, their gear, or the Bank', () => {
  const f = runFixture();
  const mate = f.hireFree();
  const [coat, boots, charm] = [f.giveItem('armor'), f.giveItem('boots'), f.giveItem('helmet')];
  f.repository.db.prepare("UPDATE items SET source = 'honey-purchase' WHERE id = ?").run(charm.id);
  for (const item of [coat, charm]) f.team.equip(f.playerId, { fighterId: mate.id, itemId: item.id }, key());
  f.team.equip(f.playerId, { fighterId: f.playerId, itemId: boots.id }, key());
  f.repository.addThreadDust(f.playerId, 50);
  new BankService({ repository: f.repository, eventBus: bus }).deposit(f.playerId, 20);
  let run = f.start();
  run = f.jump(run, (state) => {
    state.loot.gold = 33;
    for (const fighter of state.team) Object.assign(fighter, { hp: 1, attack: 1, defense: 0 });
  });
  run = f.moveTo(run, 'boss');
  const lost = f.do('fight', run);
  assert.deepEqual([lost.status, lost.phase, lost.lastBattle.outcome], ['lost', 'finished', 'defeat']);
  assert.equal(f.gold(), 0);
  assert.equal(new BankService({ repository: f.repository, eventBus: bus }).browse(f.playerId).bankedGold, 20);
  const team = f.team.view(f.playerId);
  assert.deepEqual(team.fighters.map((fighter) => fighter.kind), ['hero']);
  assert.equal(team.fighters[0].equipment.boots.id, boots.id);
  assert.equal(team.locked, null);
  assert.equal(f.repository.getItem(coat.id), null);
  assert.ok(f.repository.getItem(charm.id), 'purchased equipment is never destroyed');
  assert.equal(f.runs.active(f.playerId).run, null);
  assert.equal(f.runs.get(f.playerId, run.id).run.lastBattle.arenaReplay.outcome, 'defeat', 'the last fight can still be watched');
  assert.doesNotThrow(() => f.hireFree(), 'never stuck without a team');
  f.close();
});

test('clearing the boss pays out once and tells quests, achievements, and world history', () => {
  const f = runFixture();
  f.buff(300);
  const mate = f.hireFree();
  let run = f.moveTo(f.start(), 'boss');
  const outcome = f.runs.fight(f.playerId, run.id, { version: run.version }, key());
  assert.equal(outcome.view.status, 'won');
  assert.equal(f.gold(), outcome.view.loot.gold);
  assert.ok(outcome.view.loot.items.every((item) => f.repository.getItem(item.id)?.playerId === f.playerId));
  assert.equal(f.repository.getWorldState().frayedHollowClears, 1);
  const types = outcome.events.map((event) => event.type);
  assert.equal(types.filter((type) => type === 'DungeonCompleted').length, 2);
  assert.ok(types.includes('EnemyDefeated') && types.includes('ItemGenerated'));
  assert.ok(outcome.events.every((event) => event.silentStream), 'no extra stream messages');
  assert.equal(f.receipts().filter((entry) => entry.eventType === 'DungeonRunFight').length, 1);
  assert.ok(f.team.view(f.playerId).fighters.find((fighter) => fighter.id === mate.id).level > 1, 'survivors learn');
  f.close();
});

test('an active run blocks every other activity with one plain message', () => {
  const f = runFixture({ players: ['Ada', 'Ben'] });
  const { repository, playerId } = f;
  const item = f.giveItem('boots');
  const run = f.start();
  const services = { repository, eventBus: bus };
  const inventory = new InventoryService({ inventoryRepository: new SQLiteInventoryRepository({ database: repository.db }), gameRepository: repository, eventBus: bus });
  const attempts = {
    hunt: () => new HuntService(services).hunt(playerId),
    potion: () => new HuntService(services).heal(playerId),
    adventure: () => new AdventureService(services).adventure(playerId),
    duel: () => new DuelService(services).duel(playerId, 'anyone'),
    oldDungeon: () => new SimpleDungeonService(services).startDungeon(playerId, 'frayed-hollow'),
    hire: () => f.hireFree(),
    equip: () => f.team.equip(playerId, { fighterId: playerId, itemId: item.id }, key()),
    formation: () => f.team.formation(playerId, { placements: { [playerId]: { x: 0, y: 7 } } }, key()),
    cook: () => new CookingService({ ...services, recipes: [stew] }).cook(playerId, stew.id),
    sell: () => inventory.sell(playerId, item.id),
    upgrade: () => inventory.upgrade(playerId, item.id),
    shop: () => new ShopService(services).purchase(playerId, 'minor-health-potion'),
    deposit: () => new BankService(services).deposit(playerId, 1),
    party: () => f.parties.createParty(playerId),
  };
  for (const [name, attempt] of Object.entries(attempts)) {
    assert.throws(attempt, (error) => (error.code === 'activity_locked' && error.message.startsWith('Finish or leave your Dungeon run before')) || assert.fail(`${name}: ${error.code} ${error.message}`));
  }
  f.do('leave', run);
  assert.doesNotThrow(attempts.hire);
  f.close();
});

test('an older saved Dungeon blocks a new run and still loads', () => {
  const f = runFixture();
  const old = new SimpleDungeonService({ repository: f.repository, eventBus: bus }).startDungeon(f.playerId, 'frayed-hollow');
  assert.equal(f.runs.preview(f.playerId, 'frayed-hollow').reason, 'You are already in a Dungeon.');
  assert.throws(() => f.start(), code('activity_locked'));
  assert.equal(f.runs.active(f.playerId).run, null);
  assert.ok(f.repository.getActiveRun(f.playerId)?.id || old);
  f.close();
});

test('potions, shop, rest, and cards work through saved state', () => {
  const f = runFixture();
  f.buff(300);
  let run = f.start();
  run = f.jump(run, (state) => { state.team[0].hp = 100; state.loot.gold = 60; });
  assert.deepEqual(run.potions.map(({ id, quantity }) => [id, quantity]), [['minor-health-potion', 1]]);
  run = f.do('potion', run, { fighterId: f.playerId, potionId: 'minor-health-potion' });
  assert.equal(run.team[0].hp, 108);
  assert.deepEqual(run.potions, []);
  assert.equal(f.repository.getPlayer(f.playerId).healthPotions, 0);
  assert.throws(() => f.do('potion', run, { fighterId: f.playerId, potionId: 'minor-health-potion' }), code('no_potions_left'));

  run = f.moveTo(run, 'shop');
  assert.equal(run.phase, 'shop');
  const card = run.shop.offers[0];
  assert.deepEqual(Object.keys(card).sort(), ['description', 'kind', 'name', 'price', 'sku', 'sold', 'visualAssetId']);
  run = f.do('buy', run, { sku: card.sku });
  assert.equal(run.shop.offers[0].sold, true);
  assert.equal(run.loot.gold, 60 - card.price);
  assert.equal(run.cards.length, 1);
  assert.equal(f.gold(), 0, 'carried Gold is never spent here');
  run = f.do('continue', run);
  run = f.moveTo(run, 'rest');
  run = f.do('rest', run, { choice: 'heal' });
  assert.equal(run.phase, 'map');
  run = f.do('fight', f.moveTo(run, 'elite'));
  assert.equal(run.cardChoices.length, 3);
  run = f.do('card', run, { cardId: null });
  assert.deepEqual([run.phase, run.cards.length], ['map', 1]);
  f.close();
});

test('one command heals the whole team with the fewest potions, exactly as the button said', () => {
  const f = runFixture();
  f.buff(300);
  f.hireFree(); f.hireFree();
  f.repository.addConsumable(f.playerId, 'minor-health-potion', 9);
  let run = f.start();
  assert.deepEqual([run.potionsLeft, run.healPlan], [3, []]);
  assert.throws(() => f.do('heal', run), code('nothing_to_heal'));
  run = f.jump(run, (state) => { state.team[0].hp -= 11; state.team[1].hp -= 6; state.team[2].hp -= 2; });
  // 8 of 11, 6 of 6, and nobody opens a potion for 3 or 2 HP.
  assert.deepEqual(run.healPlan.map(({ fighterId, heal }) => [fighterId, heal]), [[f.playerId, 8], [run.team[1].id, 6]]);
  const receipts = f.receipts().length;
  const healed = f.do('heal', run);
  assert.deepEqual(healed.team.map((fighter) => fighter.maxHp - fighter.hp), [3, 0, 2]);
  assert.equal(healed.potionsLeft, 1);
  assert.deepEqual(healed.healPlan, []);
  assert.equal(healed.version, run.version + 1);
  assert.equal(f.receipts().length, receipts + 1, 'one receipt, however many potions');
  assert.match(f.receipts().map((entry) => entry.body).join('\n'), /Ada healed the team · \+14 HP · −2 potions\./);
  f.close();
});

test('what the phone shows on the tap is what the server then answers', () => {
  const f = runFixture();
  f.buff(300);
  f.hireFree(); f.hireFree();
  f.repository.addConsumable(f.playerId, 'minor-health-potion', 9);
  let run = f.start();
  // What a "?" room ahead offers comes fresh with every answer, so the phone waits for that one.
  const plain = (map) => ({ ...map, nodes: map.nodes.map(({ event, ...node }) => node) });
  const shown = ({ status, phase, currentNodeId, map, team, players, enemies, loot, potionsLeft, cards }) => JSON.parse(JSON.stringify({
    status, phase, currentNodeId, map: plain(map), team, players, potionsLeft, gold: loot.gold, items: loot.items.map((item) => item.id), cards: cards.map((card) => card.id),
    enemies: enemies.map(({ id, name, visualAssetId, maxHp, attack, position }) => ({ id, name, visualAssetId, maxHp, attack, position })),
  }));
  const step = (action, body = {}) => {
    const guess = guessRunCommand(run, action, body, f.playerId);
    assert.ok(guess, action);
    const guessed = guess(run);
    const answer = f.do(action, run, body);
    assert.deepEqual(shown(guessed), shown(answer), action);
    assert.equal(answer.lastBattle?.arenaReplay, undefined, 'only a fight sends its replay');
    if (action === 'move') assert.equal(guessed.shop, null, 'a shop keeps its goods to itself');
    run = answer;
  };
  const jump = (type) => { run = f.jump(run, (state) => { f.before(type)(state); state.visited = [state.currentNodeId]; }); return { nodeId: f.openNode(run, type).id }; };
  const hurt = () => { run = f.jump(run, (state) => { for (const fighter of state.team) fighter.hp = Math.ceil(fighter.maxHp / 3); state.loot.gold = 500; }); };

  step('move', { nodeId: f.openNode(run).id });
  hurt();
  step('potion', { fighterId: run.team[1].id, potionId: 'minor-health-potion' });
  step('heal');
  assert.equal(guessRunCommand(run, 'fight', {}, f.playerId), null);
  run = f.do('fight', run);
  assert.ok(run.lastBattle.arenaReplay);
  step('move', jump('shop'));
  hurt();
  for (const { sku } of run.shop.offers) step('buy', { sku });
  step('continue');
  step('move', jump('rest'));
  hurt();
  step('rest', { choice: 'heal' });
  step('move', jump('rest'));
  step('rest', { choice: 'train' });
  step('move', jump('elite'));
  run = f.do('fight', run);
  step('card', { cardId: run.cardChoices[1].id });
  step('move', jump('boss'));
  step('leave');
  f.close();
});

test('HP does not recover during a run and starts again when it ends', () => {
  const f = runFixture();
  const mate = f.hireFree();
  f.team.teams.setHealth(mate.id, 10, f.now().toISOString());
  const run = f.start();
  f.advance(3600);
  assert.equal(f.runs.active(f.playerId).run.team[1].hp, 10);
  assert.equal(f.team.view(f.playerId).fighters[1].hp, 10);
  f.do('leave', run);
  f.advance(60);
  assert.equal(f.team.view(f.playerId).fighters[1].hp, 10 + Math.floor(mate.maxHp / 10));
  f.close();
});

test('two players share a run: one teammate each, leader decisions, own placement, both ready', () => {
  const f = runFixture({ players: ['Ada', 'Ben'] });
  const [ada, ben] = f.ids;
  for (const id of f.ids) { f.hireFree(id); f.hireFree(id); f.buff(200, id); }
  f.party();
  assert.equal(f.runs.preview(ben, 'frayed-hollow').reason, 'Only the party leader can start the run.');
  let run = f.start();
  assert.deepEqual(run.team.map((fighter) => fighter.ownerPlayerId), [ada, ada, ben, ben]);
  assert.deepEqual(run.players.map(({ playerId, leader }) => [playerId, leader]), [[ada, true], [ben, false]]);
  assert.equal(new Set(run.team.map(({ position }) => `${position.x},${position.y}`)).size, 4);
  assert.equal(f.runs.active(ben).run.id, run.id, 'either player can reconnect');
  assert.throws(() => f.team.hire(ben, { offerId: 'x' }, key()), code('activity_locked'));
  const nodeId = f.openNode(run).id;
  assert.throws(() => f.do('move', run, { nodeId }, ben), code('leader_only'));
  run = f.do('move', run, { nodeId });
  assert.throws(() => f.do('formation', run, { placements: { [ada]: { x: 0, y: 7 } } }, ben), code('invalid_formation'));
  run = f.do('formation', run, { placements: { [ben]: { x: 0, y: 7 } } }, ben);
  assert.throws(() => f.do('fight', run), code('not_ready'));

  // Both press ready on the same version: one lands, the other refreshes and retries.
  const seen = run;
  run = f.do('ready', seen, { ready: true });
  assert.throws(() => f.do('ready', seen, { ready: true }, ben), code('stale_run'));
  run = f.do('ready', f.runs.active(ben).run, { ready: true }, ben);
  assert.ok(run.players.every((player) => player.ready));

  // Both press fight: exactly one fight happens.
  const fought = f.do('fight', run, {}, ben);
  assert.throws(() => f.do('fight', run), code('stale_run'));
  assert.equal(f.runs.active(ada).run.version, fought.version);
  assert.ok(fought.players.every((player) => !player.ready), 'ready resets for the next fight');

  const left = f.do('leave', f.jump(fought, (state) => { state.loot.gold = 11; }), {}, ben);
  assert.equal(left.status, 'left');
  assert.deepEqual([f.gold(ada), f.gold(ben)], [6, 5]);
  assert.equal(f.repository.getPartyForPlayer(ada).status, 'forming');
  assert.equal(f.team.view(ben).locked, null);
  assert.equal(f.team.view(ada).fighters.length, 3, 'the teammate left at home is untouched');
  f.close();
});

test('two players cannot enter unless both are ready and free, and three never can', () => {
  const f = runFixture({ players: ['Ada', 'Ben', 'Cy'] });
  const [ada, ben, cy] = f.ids;
  const { joinCode } = f.parties.createParty(ada);
  f.parties.joinParty(ben, joinCode);
  assert.throws(() => f.start(), code('not_ready'));
  f.parties.setReady(ben, true);
  f.repository.withTransaction(() => f.repository.activityLocks.acquireInTransaction(ben, { kind: 'auto-hunt', referenceId: 'hunt', activity: 'hunt' }));
  assert.throws(() => f.start(), (error) => error.message === 'Ben is busy with another activity.');
  assert.equal(f.repository.activityLocks.kindFor(ada), null, 'a refused start locks nobody');
  f.repository.withTransaction(() => f.repository.activityLocks.releaseInTransaction('hunt'));
  f.parties.joinParty(cy, joinCode);
  assert.throws(() => f.start(), code('party_too_big'));
  f.close();
});

test('the Dungeon that opens the next Area takes two players who are both there', () => {
  const f = runFixture({ players: ['Ada', 'Ben'] });
  const [ada, ben] = f.ids;
  const why = (id) => f.runs.preview(ada, id).reason;
  assert.equal(why('brightbell-trial'), 'This Dungeon takes two players. Form a party first.');
  assert.throws(() => f.start(ada, 'brightbell-trial'), code('party_required'));
  assert.equal(why('emberglass-procession'), 'Travel to Emberglass Orchard first.');
  assert.throws(() => f.start(ada, 'emberglass-procession'), code('wrong_area'));
  f.party();
  assert.equal(why('brightbell-trial'), null);
  for (const [id, current] of [[ada, 2], [ben, 1]]) f.runs.areas.save(id, { currentAreaNumber: current, highestUnlockedAreaNumber: 2 });
  assert.equal(why('emberglass-procession'), 'Ben must travel to Emberglass Orchard first.');
  assert.equal(f.repository.activityLocks.kindFor(ada), null);
  f.close();
});

test('Mirrorfen Descent opens nothing, so one player may enter from the Mirrorfen', () => {
  const f = runFixture();
  assert.throws(() => f.start(f.playerId, 'mirrorfen-descent'), code('wrong_area'));
  f.runs.areas.save(f.playerId, { currentAreaNumber: 4, highestUnlockedAreaNumber: 4 });
  assert.equal(f.runs.preview(f.playerId, 'mirrorfen-descent').dungeon.opensArea, null);
  assert.equal(f.start(f.playerId, 'mirrorfen-descent').name, 'Mirrorfen Descent');
  f.close();
});

test('beating the boss opens the next Area once for each player, in the same command', () => {
  const f = runFixture({ players: ['Ada', 'Ben'] });
  const [ada, ben] = f.ids;
  for (const id of f.ids) f.buff(400, id);
  f.runs.areas.save(ben, { currentAreaNumber: 1, highestUnlockedAreaNumber: 3 });
  f.party();
  assert.deepEqual(f.runs.preview(ada, 'brightbell-trial').dungeon.opensArea, { number: 2, name: 'Emberglass Orchard' });
  const boss = f.moveTo(f.start(ada, 'brightbell-trial'), 'boss');
  const readied = f.do('ready', f.do('ready', boss, { ready: true }), { ready: true }, ben);
  const version = { version: readied.version };
  const fight = f.runs.fight(ada, readied.id, version, 'boss-fight-key');
  assert.equal(fight.view.status, 'won');
  assert.deepEqual(fight.view.openedArea, { number: 2, name: 'Emberglass Orchard' });
  assert.equal(f.runs.get(ben, readied.id).run.openedArea, null, 'Ben was already further');
  assert.deepEqual([ada, ben].map((id) => f.runs.areas.get(id).highestUnlockedAreaNumber), [2, 3]);
  assert.deepEqual(fight.events.filter((event) => event.type === 'AreaUnlocked').map(({ playerId, areaNumber }) => [playerId, areaNumber]), [[ada, 2]]);
  assert.match(fight.entry.body, /cleared Brightbell Parade Trial .* Emberglass Orchard is open/);
  assert.equal(f.repository.db.prepare("SELECT amount FROM world_progress WHERE progress_key = 'arc:brightbell-bloom:brightbell-trial:clears'").get().amount, 1);
  const again = f.runs.fight(ada, readied.id, version, 'boss-fight-key');
  assert.deepEqual([again.repeated, again.events], [true, []]);
  f.close();
});

test('a gate boss grows stronger with each team it beats, and calms down once beaten', () => {
  const f = runFixture({ players: ['Ada', 'Ben'] });
  const events = [];
  const eventBus = { publish: (event) => { for (const listen of events) listen(event); }, subscribe: (listen) => events.push(listen) };
  new SimpleDungeonService({ repository: f.repository, eventBus });
  f.party();
  const bossOf = (run) => run.map.nodes.find((node) => node.type === 'boss').threat.find((enemy) => enemy.id === 'parade-golem');
  const play = (status) => {
    for (const id of f.ids) f.repository.db.prepare('UPDATE players SET base_attack = ?, max_health = ?, current_health = ? WHERE id = ?').run(...(status === 'won' ? [900, 4000, 4000] : [1, 3, 3]), id);
    const run = f.start(f.playerId, 'brightbell-trial');
    let room = f.moveTo(run, status === 'won' ? 'boss' : 'fight');
    for (const id of f.ids) room = f.do('ready', room, { ready: true }, id);
    const outcome = f.runs.fight(f.playerId, room.id, { version: room.version }, key());
    assert.equal(outcome.view.status, status);
    for (const event of outcome.events) eventBus.publish(event);
    f.parties.setReady(f.ids[1], true);
    return bossOf(run);
  };
  const calm = play('lost');
  assert.equal(f.runs.preview(f.playerId, 'brightbell-trial').dungeon.bossRage, 10);
  const angry = play('won');
  assert.ok(angry.maxHp > calm.maxHp && angry.attack > calm.attack);
  assert.equal(f.runs.preview(f.playerId, 'brightbell-trial').dungeon.bossRage, 0);
  assert.equal(f.runs.preview(f.playerId, 'frayed-hollow').dungeon.bossRage, 0);
  f.close();
});

test('strangers cannot see or change a run', () => {
  const f = runFixture({ players: ['Ada', 'Eve'] });
  const run = f.start();
  assert.throws(() => f.runs.get(f.ids[1], run.id), code('run_not_found'));
  assert.throws(() => f.do('leave', run, {}, f.ids[1]), code('run_not_found'));
  assert.equal(f.runs.active(f.playerId).run.status, 'active');
  f.close();
});

test('runs and teams survive a restart, and opening the database again changes nothing', () => {
  const folder = mkdtempSync(join(tmpdir(), 'threadbound-runs-'));
  try {
    const filename = join(folder, 'game.sqlite');
    const f = runFixture({ filename });
    f.buff(200);
    f.hireFree();
    let run = f.start();
    run = f.do('fight', f.do('move', run, { nodeId: f.openNode(run).id }));
    f.close();
    const reopened = new SQLiteGameRepository({ filename });
    assert.deepEqual(new DungeonRunService({ repository: reopened, now: f.now }).active(f.playerId).run, run);
    reopened.close();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
