import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventBus } from '../src/application/EventBus.js';
import { GameService } from '../src/application/GameService.js';
import { InventoryService } from '../src/application/InventoryService.js';
import { SQLiteActivityStreamRepository } from '../src/infrastructure/SQLiteActivityStreamRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { SQLiteInventoryRepository } from '../src/infrastructure/SQLiteInventoryRepository.js';
import { SQLiteTeamRepository } from '../src/infrastructure/SQLiteTeamRepository.js';

const gear = (id, slot = 'helmet', stats = {}, { rarity = 'common', profile = null, source = 'test' } = {}) => ({
  id, definitionId: `def-${id}`, name: `Item ${id}`, slot, rarity, attackBonus: stats.attackBonus || 0, effectCode: 'none', source,
  effect: { code: 'none', equipmentTemplate: { effectCodes: ['none'], stats, ...(profile ? { combatProfileCode: profile } : {}) } },
});

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'threadbound-bag-'));
  const repository = new SQLiteGameRepository({ filename: join(directory, 'game.sqlite') });
  t.after(() => { repository.close(); rmSync(directory, { recursive: true, force: true }); });
  const player = repository.getOrCreatePlayer({ threadedUserId: 'u1', displayName: 'Ada' });
  const eventBus = new EventBus();
  const service = new InventoryService({ inventoryRepository: new SQLiteInventoryRepository({ database: repository.db }), gameRepository: repository, eventBus });
  const game = new GameService({ repository, eventBus });
  const stream = new SQLiteActivityStreamRepository({ database: repository.db });
  const add = (...items) => items.forEach((item) => repository.addItem(player.id, item));
  const gold = () => repository.getPlayer(player.id).threadDust;
  const said = () => repository.db.prepare('SELECT body FROM activity_stream_entries ORDER BY rowid').all().map((row) => row.body);
  const bag = () => new Map(game.dashboard(player.id).inventory.map((item) => [item.id, item]));
  return { repository, player, service, game, stream, add, gold, said, bag };
}
const refusal = (code) => (error) => error.code === code;

test('several items sell as one command at the prices the Bag shows, with one receipt', (t) => {
  const { player, service, add, gold, said, bag } = setup(t);
  add(gear('a', 'helmet', { defenseBonus: 3 }), gear('b', 'accessory', { critChanceBonus: 0.05 }, { rarity: 'rare' }), gear('c'));
  const shown = bag().get('a').sellValue + bag().get('b').sellValue;
  const command = { itemIds: ['a', 'b'], gold: shown };
  const outcome = service.sellMany(player.id, command, 'sell-key-1');
  assert.deepEqual(outcome.view.sold, { count: 2, gold: shown });
  assert.equal(gold(), shown);
  assert.deepEqual([...bag().keys()], ['c']);
  assert.deepEqual(said(), [`Ada sold 2 items · +${shown} Gold.`]);

  const again = service.sellMany(player.id, command, 'sell-key-1');
  assert.equal(again.repeated, true);
  assert.equal(gold(), shown);
  assert.equal(said().length, 1);
  assert.throws(() => service.sellMany(player.id, { itemIds: ['c'] }, 'sell-key-1'), refusal('idempotency_key_reused'));

  service.sellMany(player.id, { itemIds: ['c'] }, 'sell-key-2');
  assert.match(said().at(-1), /^Ada sold Item c · \+4 Gold\.$/);
});

test('one item that must stay keeps the whole sale from happening, and the key can be used again', (t) => {
  const { repository, player, service, add, gold, said, bag } = setup(t);
  add(gear('free'), gear('worn'), gear('mates', 'boots'), gear('locked'), gear('honey', 'boots', {}, { source: 'honey-purchase' }));
  service.equipmentRepository.equip(player.id, 'worn');
  const teams = new SQLiteTeamRepository({ database: repository.db });
  teams.add({ id: 'mate', ownerPlayerId: player.id, templateId: 'x', name: 'Orla', experience: 0, hp: 5, hpUpdatedAt: '2026-01-01T00:00:00Z' });
  teams.wear(player.id, 'mate', 'mates');
  service.setLocked(player.id, 'locked', true);

  for (const [id, code] of [['worn', 'equipped_item_cannot_be_sold'], ['mates', 'worn_by_teammate'], ['locked', 'locked_item_cannot_be_sold'], ['honey', 'honey_item_cannot_be_sold'], ['missing', 'item_not_found']]) {
    assert.throws(() => service.sellMany(player.id, { itemIds: ['free', id] }, 'sell-key-3'), refusal(code), id);
  }
  assert.throws(() => service.sellMany(player.id, { itemIds: ['free'], gold: 99 }, 'sell-key-3'), refusal('sale_changed'));
  assert.throws(() => service.sellMany(player.id, { itemIds: [] }, 'sell-key-3'), refusal('invalid_items'));
  assert.throws(() => service.sell(player.id, 'locked'), refusal('locked_item_cannot_be_sold'));
  assert.equal(bag().size, 5);
  assert.equal(gold(), 0);
  assert.deepEqual(said(), []);
  assert.deepEqual([bag().get('mates').wornBy, bag().get('locked').locked, bag().get('honey').sellValue], ['Orla', true, null]);

  service.setLocked(player.id, 'locked', false);
  assert.equal(service.sellMany(player.id, { itemIds: ['free', 'locked'] }, 'sell-key-3').view.sold.count, 2);
});

test('nobody can sell or lock another player’s item, and nothing sells during a Dungeon run', (t) => {
  const { repository, player, service, add } = setup(t);
  add(gear('mine'));
  const other = repository.getOrCreatePlayer({ threadedUserId: 'u2', displayName: 'Bo' });
  assert.throws(() => service.sellMany(other.id, { itemIds: ['mine'] }, 'sell-key-4'), refusal('item_not_found'));
  assert.throws(() => service.setLocked(other.id, 'mine', true), refusal('item_not_found'));
  service.markSeen(other.id, ['mine']);
  assert.equal(repository.getItem('mine').isNew, true);
  repository.db.prepare('INSERT INTO player_activity_locks (player_id, kind, reference_id) VALUES (?, ?, ?)').run(player.id, 'dungeon-run', 'run');
  assert.throws(() => service.sellMany(player.id, { itemIds: ['mine'] }, 'sell-key-5'), refusal('activity_locked'));
  assert.throws(() => service.wearBest(player.id, 'best-key-1'), refusal('activity_locked'));
});

test('wearing the best changes every slot that gains in one command, and keeps the way the Hero fights', (t) => {
  const { player, service, game, add, said } = setup(t);
  add(gear('sword', 'weapon', { attackBonus: 1 }), gear('axe', 'weapon', { attackBonus: 2 }), gear('bow', 'weapon', { attackBonus: 9 }, { profile: 'ranged' }), gear('cap', 'helmet', { defenseBonus: 1 }), gear('helm', 'helmet', { defenseBonus: 3 }));
  service.equipmentRepository.equip(player.id, 'sword');
  service.equipmentRepository.equip(player.id, 'cap');
  const outcome = service.wearBest(player.id, 'best-key-2');
  assert.deepEqual(outcome.view.worn.map(({ item, before }) => [item.id, before.id]), [['axe', 'sword'], ['helm', 'cap']]);
  assert.equal(outcome.events.length, 1);
  const { equipment, equippedItem } = game.dashboard(player.id).character;
  assert.deepEqual([equipment.weapon.id, equippedItem.id, equipment.helmet.id], ['axe', 'axe', 'helm']);
  assert.deepEqual(said(), ['Ada put on Item axe and Item helm.']);
  assert.equal(service.wearBest(player.id, 'best-key-2').repeated, true);
  assert.throws(() => service.wearBest(player.id, 'best-key-3'), refusal('already_best'));
  assert.equal(said().length, 1);
});

test('an item is new until it was seen, and a save from before has nothing new or locked', (t) => {
  const { repository, player, service, add, bag } = setup(t);
  add(gear('one'), gear('two'));
  service.markSeen(player.id, ['one']);
  assert.deepEqual([bag().get('one').isNew, bag().get('two').isNew], [false, true]);

  const filename = repository.db.location();
  repository.db.exec('ALTER TABLE items DROP COLUMN seen; ALTER TABLE items DROP COLUMN locked;');
  const reopened = new SQLiteGameRepository({ filename });
  t.after(() => reopened.close());
  assert.deepEqual(reopened.listItems(player.id).map((item) => [item.isNew, item.locked]), [[false, false], [false, false]]);
  reopened.addItem(player.id, gear('three'));
  assert.equal(reopened.getItem('three').isNew, true);
});
