import assert from 'node:assert/strict';
import test from 'node:test';
import { ArenaFormationService } from '../src/application/ArenaFormationService.js';
import { CookingService } from '../src/application/CookingService.js';
import { HuntService } from '../src/application/HuntService.js';
import { InventoryService } from '../src/application/InventoryService.js';
import { TeamService } from '../src/application/TeamService.js';
import { SQLiteEquipmentRepository } from '../src/infrastructure/SQLiteEquipmentRepository.js';
import { SQLiteInventoryRepository } from '../src/infrastructure/SQLiteInventoryRepository.js';
import { fixedIds, gameFixture, httpFixture, key } from './team-fixture.js';
import { installTeamRoutes } from '../src/team-routes.js';

function teamFixture(options) {
  const game = gameFixture({ idFactory: fixedIds('game'), ...options });
  const service = new TeamService({ repository: game.repository, idFactory: fixedIds('team'), now: game.now });
  const hireFree = () => service.hire(game.playerId, { offerId: service.view(game.playerId).roster.offers[0].id }, key()).view.fighters.at(-1);
  return { ...game, service, hireFree };
}

test('a new player has a Hero and can always hire a free recruit up to three teammates', () => {
  const f = teamFixture();
  const before = f.service.view(f.playerId);
  assert.deepEqual(before.fighters.map((fighter) => fighter.kind), ['hero']);
  assert.equal(before.gold, 0);
  assert.equal(before.roster.offers.length, 4);
  for (let count = 0; count < 3; count += 1) f.hireFree();
  const team = f.service.view(f.playerId);
  assert.equal(team.fighters.length, 4);
  assert.equal(team.roster.offers[0].hired, false, 'the next free recruit is ready');
  assert.throws(() => f.hireFree(), { code: 'team_full' });
  f.close();
});

test('paid hiring spends Gold once, marks the offer hired, and refuses without enough Gold', () => {
  const f = teamFixture();
  const offer = f.service.view(f.playerId).roster.offers[1];
  assert.throws(() => f.service.hire(f.playerId, { offerId: offer.id }, key()), { code: 'insufficient_gold' });
  f.repository.addThreadDust(f.playerId, 100);
  const requestKey = key();
  const hired = f.service.hire(f.playerId, { offerId: offer.id }, requestKey);
  assert.equal(f.gold(), 100 - offer.price);
  assert.equal(hired.view.roster.offers[1].hired, true);
  const retry = f.service.hire(f.playerId, { offerId: offer.id }, requestKey);
  assert.equal(retry.repeated, true);
  assert.equal(f.gold(), 100 - offer.price);
  assert.equal(retry.view.fighters.length, 2);
  assert.throws(() => f.service.hire(f.playerId, { offerId: offer.id }, key()), { code: 'already_hired' });
  assert.throws(() => f.service.dismiss(f.playerId, { fighterId: retry.view.fighters[1].id }, requestKey), { code: 'idempotency_key_reused' });
  assert.equal(f.receipts().length, 1, 'one receipt for one hire');
  assert.match(f.receipts()[0].body, /^Ada hired .+ · Level \d+ · −\d+ Gold\.$/);
  f.close();
});

test('the roster changes each day and yesterday’s offers stop working', () => {
  const f = teamFixture();
  const yesterday = f.service.view(f.playerId).roster;
  assert.equal(yesterday.refreshesAt, '2026-12-25T00:00:00.000Z');
  f.advance(24 * 3600);
  assert.notDeepEqual(f.service.view(f.playerId).roster.offers.map((offer) => offer.id), yesterday.offers.map((offer) => offer.id));
  assert.throws(() => f.service.hire(f.playerId, { offerId: yesterday.offers[0].id }, key()), { code: 'offer_not_found' });
  f.close();
});

test('an item has one wearer: moving it between Hero and teammate never duplicates it', () => {
  const f = teamFixture();
  const mate = f.hireFree();
  const weapon = f.giveItem('weapon');
  const wearing = () => f.service.view(f.playerId).fighters.filter((fighter) => fighter.equipment.weapon?.id === weapon.id).map((fighter) => fighter.id);

  const armed = f.service.equip(f.playerId, { fighterId: mate.id, itemId: weapon.id }, key()).view.fighters[1];
  assert.equal(armed.attack, mate.attack + weapon.attackBonus);
  assert.deepEqual(wearing(), [mate.id]);
  f.service.equip(f.playerId, { fighterId: f.playerId, itemId: weapon.id }, key());
  assert.deepEqual(wearing(), [f.playerId]);
  assert.equal(f.repository.getPlayer(f.playerId).equippedItemId, weapon.id);
  f.service.equip(f.playerId, { fighterId: mate.id, itemId: weapon.id }, key());
  assert.deepEqual(wearing(), [mate.id]);
  assert.equal(f.repository.getPlayer(f.playerId).equippedItemId, null, 'the old Weapon pointer follows');
  new SQLiteEquipmentRepository({ database: f.repository.db }).equip(f.playerId, weapon.id);
  assert.deepEqual(wearing(), [f.playerId], 'the older equip command obeys the same rule');
  f.close();
});

test('worn equipment cannot be sold, upgrades stay on the wearer, and unequip frees it', () => {
  const f = teamFixture();
  const mate = f.hireFree();
  const armor = f.giveItem('armor');
  const inventory = new InventoryService({ inventoryRepository: new SQLiteInventoryRepository({ database: f.repository.db }), gameRepository: f.repository, eventBus: { publish() {} } });
  f.repository.addThreadDust(f.playerId, 1000);
  const worn = f.service.equip(f.playerId, { fighterId: mate.id, itemId: armor.id }, key()).view.fighters[1];
  assert.throws(() => inventory.sell(f.playerId, armor.id), { code: 'worn_by_teammate' });
  inventory.upgrade(f.playerId, armor.id);
  const upgraded = f.service.view(f.playerId).fighters[1];
  assert.equal(upgraded.equipment.armor.id, armor.id);
  assert.ok(upgraded.maxHp > worn.maxHp, 'the wearer gets the upgrade');
  assert.throws(() => f.service.unequip(f.playerId, { fighterId: mate.id, slot: 'boots' }, key()), { code: 'slot_empty' });
  assert.throws(() => f.service.unequip(f.playerId, { fighterId: mate.id, slot: 'cape' }, key()), { code: 'invalid_slot' });
  f.service.unequip(f.playerId, { fighterId: mate.id, slot: 'armor' }, key());
  assert.doesNotThrow(() => inventory.sell(f.playerId, armor.id));
  f.close();
});

test('dismissing returns equipment, keeps the Hero, and only touches your own team', () => {
  const f = teamFixture({ players: ['Ada', 'Ben'] });
  const mate = f.hireFree();
  const boots = f.giveItem('boots');
  f.service.equip(f.playerId, { fighterId: mate.id, itemId: boots.id }, key());
  assert.throws(() => f.service.dismiss(f.playerId, { fighterId: f.playerId }, key()), { code: 'hero_cannot_leave' });
  assert.throws(() => f.service.dismiss(f.ids[1], { fighterId: mate.id }, key()), { code: 'fighter_not_found' });
  assert.throws(() => f.service.equip(f.ids[1], { fighterId: f.ids[1], itemId: boots.id }, key()), { code: 'item_not_found' });
  assert.equal(f.service.dismiss(f.playerId, { fighterId: mate.id }, key()).view.fighters.length, 1);
  assert.equal(f.repository.getItem(boots.id).playerId, f.playerId);
  f.service.equip(f.playerId, { fighterId: f.playerId, itemId: boots.id }, key());
  f.close();
});

test('the whole formation is saved, and the Hero tile is the one older screens use', () => {
  const f = teamFixture();
  const mate = f.hireFree();
  f.service.formation(f.playerId, { placements: { [f.playerId]: { x: 1, y: 7 }, [mate.id]: { x: 6, y: 5 } } }, key());
  assert.deepEqual(f.service.view(f.playerId).fighters.map((fighter) => fighter.position), [{ x: 1, y: 7 }, { x: 6, y: 5 }]);
  assert.deepEqual(new ArenaFormationService({ repository: f.repository }).get(f.playerId).position, { x: 1, y: 7 });
  assert.equal(f.receipts().filter((entry) => entry.eventType === 'FormationChanged').length, 0, 'moving tiles is not public news');
  f.close();
});

test('Hunts use the whole team and its tiles, wound teammates, and share experience', () => {
  const f = teamFixture();
  const mates = [f.hireFree(), f.hireFree()];
  f.service.formation(f.playerId, { placements: { [f.playerId]: { x: 0, y: 5 }, [mates[0].id]: { x: 7, y: 5 }, [mates[1].id]: { x: 4, y: 7 } } }, key());
  const events = [];
  const hunts = new HuntService({ repository: f.repository, eventBus: { publish: (event) => events.push(event) }, rng: () => 0.9, now: f.now, huntCooldownSeconds: 0 });
  const result = hunts.hunt(f.playerId);
  const players = result.battleReplay.arenaReplay.combatants.filter((unit) => unit.team === 'players');
  assert.deepEqual(players.map((unit) => [unit.x, unit.y]), [[0, 5], [7, 5], [4, 7]]);
  assert.equal(result.enemyCount, 3);
  assert.equal(events[0].enemyName.endsWith('×3'), true);
  assert.equal(result.victory, true);
  const team = f.service.view(f.playerId).fighters;
  assert.deepEqual(team.slice(1).map((fighter) => fighter.hp), result.team.map((mate) => mate.hp));
  assert.ok(result.team.some((mate) => mate.hp < mate.startingHp), 'teammates take real damage');
  const wounded = team.slice(1).find((fighter) => fighter.hp < fighter.maxHp);
  f.advance(60);
  const later = f.service.view(f.playerId).fighters.find((fighter) => fighter.id === wounded.id);
  assert.equal(later.hp, Math.min(wounded.maxHp, wounded.hp + Math.floor(wounded.maxHp / 10)));
  f.close();
});

test('a lost Hunt never removes a teammate, and fighters at 0 HP sit out', () => {
  const f = teamFixture();
  const mate = f.hireFree();
  f.repository.setPlayerHealth(f.playerId, 1);
  f.service.teams.setHealth(mate.id, 1, f.now().toISOString());
  const hunts = new HuntService({ repository: f.repository, eventBus: { publish() {} }, rng: () => 0.9, now: f.now, huntCooldownSeconds: 0 });
  assert.equal(hunts.hunt(f.playerId).victory, false);
  assert.equal(f.service.view(f.playerId).fighters[1].hp, 0);
  f.repository.setPlayerHealth(f.playerId, 40);
  f.advance(1);
  assert.deepEqual(hunts.hunt(f.playerId).team, [], 'the downed teammate is not in the next fight');
  assert.equal(f.service.view(f.playerId).fighters.length, 2);
  f.close();
});

test('team changes are blocked by the shared activity lock', () => {
  const f = teamFixture();
  const mate = f.hireFree();
  f.repository.withTransaction(() => f.repository.activityLocks.acquireInTransaction(f.playerId, { kind: 'dungeon-run', referenceId: 'run-1', activity: 'dungeon' }));
  assert.equal(f.service.view(f.playerId).locked, 'dungeon-run');
  assert.throws(() => f.hireFree(), { code: 'activity_locked', message: 'Finish or leave your Dungeon run before hiring.' });
  assert.throws(() => f.service.dismiss(f.playerId, { fighterId: mate.id }, key()), { code: 'activity_locked' });
  f.repository.withTransaction(() => f.repository.activityLocks.releaseInTransaction('run-1'));
  assert.doesNotThrow(() => f.hireFree());
  f.close();
});

test('a failed command leaves nothing behind, so its key can be used again', () => {
  const f = teamFixture();
  const offer = f.service.view(f.playerId).roster.offers[1];
  f.repository.addThreadDust(f.playerId, 100);
  const requestKey = key();
  const saveRoster = f.service.teams.saveRoster;
  f.service.teams.saveRoster = () => { throw new Error('crash'); };
  assert.throws(() => f.service.hire(f.playerId, { offerId: offer.id }, requestKey), /crash/);
  assert.equal(f.gold(), 100);
  assert.equal(f.service.view(f.playerId).fighters.length, 1);
  f.service.teams.saveRoster = saveRoster;
  assert.equal(f.service.hire(f.playerId, { offerId: offer.id }, requestKey).view.fighters.length, 2);
  f.close();
});

test('team routes follow the contract', async () => {
  const f = await httpFixture((app, game) => installTeamRoutes(app, { repository: game.repository }));
  assert.equal((await f.get('/api/team', null)).status, 401);
  const team = await f.get('/api/team');
  assert.equal(team.status, 200);
  assert.deepEqual(Object.keys(team.body).sort(), ['fighters', 'gold', 'locked', 'maxTeammates', 'roster', 'traits']);
  assert.deepEqual(Object.keys(team.body.fighters[0]).sort(), [
    'attack', 'critChance', 'defense', 'equipment', 'hp', 'id', 'kind', 'level', 'maxHp', 'name', 'ownerPlayerId', 'position', 'role', 'roleLabel', 'skill', 'speed', 'traits', 'visualAssetId',
  ]);
  const offerId = team.body.roster.offers[0].id;
  assert.deepEqual((await f.post('/api/team/hire', { offerId }, { idempotencyKey: null })).status, 422);
  const hired = await f.post('/api/team/hire', { offerId });
  assert.equal(hired.status, 200);
  assert.equal(hired.body.fighters.length, 2);
  assert.deepEqual(f.messages.map((message) => message.type), ['stream_entry', 'state_changed']);
  assert.deepEqual(f.messages[1].playerIds, [f.playerId]);
  const missing = await f.post('/api/team/dismiss', { fighterId: 'nobody' });
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, { error: 'fighter_not_found', message: 'That fighter is not on your team.' });
  assert.equal((await f.post('/api/team/formation', { placements: null })).status, 422);
  await f.close();
});

test('cooking never uses up something a teammate is wearing', () => {
  const f = teamFixture();
  const mate = f.hireFree();
  const boots = f.giveItem('boots');
  const stew = { id: 'stew', name: 'Stew', areaNumber: 1, ingredients: [{ itemDefinitionId: boots.definitionId, quantity: 1 }], buff: { code: 'attack_boost_minor', fights: 2 } };
  const cooking = new CookingService({ repository: f.repository, eventBus: { publish() {} }, recipes: [stew] });
  f.service.equip(f.playerId, { fighterId: mate.id, itemId: boots.id }, key());
  assert.throws(() => cooking.cook(f.playerId, stew.id));
  assert.ok(f.repository.getItem(boots.id));
  f.service.unequip(f.playerId, { fighterId: mate.id, slot: 'boots' }, key());
  cooking.cook(f.playerId, stew.id);
  assert.equal(f.repository.getItem(boots.id), null);
  f.close();
});
