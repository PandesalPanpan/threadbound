import test from 'node:test';
import assert from 'node:assert/strict';
import { HuntService } from '../src/application/HuntService.js';
import { ItemGenerator } from '../src/domain/ItemGenerator.js';
import { SQLiteEquipmentRepository } from '../src/infrastructure/SQLiteEquipmentRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { generatedEquipmentOptions } from '../src/content/GeneratedEquipmentCatalog.js';

function setup(rngValues = []) {
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => 'player-1' });
  const player = repository.getOrCreatePlayer({ threadedUserId: 'threaded-1', displayName: 'Test Weaver' });
  const events = [];
  let index = 0;
  const service = new HuntService({
    repository,
    eventBus: { publish: (event) => events.push(event) },
    rng: () => rngValues[index++] ?? 0.99,
    huntCooldownSeconds: 0,
  });
  return { repository, player, service, events };
}

test('Hunt damage persists across encounters instead of resetting to maximum health', () => {
  const { repository, player, service } = setup([0.99, 0.99, 0.99, 0.99, 0.99, 0.99]);
  // Level 3: before that a level-up fills the HP bar.
  service.progressionRepository.grantExperienceInTransaction(player.id, 150);
  const first = service.hunt(player.id);
  const second = service.hunt(player.id);

  assert.equal(first.startingHp, 46);
  assert.ok(first.remainingHp < first.startingHp);
  assert.equal(second.startingHp, first.remainingHp);
  assert.ok(second.remainingHp < second.startingHp);
  assert.equal(repository.getPlayer(player.id).currentHealth, second.remainingHp);
});

test('health potions atomically heal persistent Hunt HP and decrement inventory', () => {
  const { repository, player, service, events } = setup();
  repository.setPlayerHealth(player.id, 25);

  const recovery = service.useHealthPotion(player.id);

  assert.deepEqual(recovery, {
    healed: 8,
    currentHealth: 33,
    maxHealth: 40,
    consumableId: 'minor-health-potion',
    quantity: 0,
    healthPotions: 0,
  });
  assert.equal(repository.getPlayer(player.id).currentHealth, 33);
  assert.equal(events.at(-1).type, 'HealthPotionUsed');
  assert.throws(() => service.useHealthPotion(player.id), (error) => error.code === 'no_health_potions');
});

test('out-of-combat health regenerates lazily at 1% of Max HP every 6 seconds', () => {
  const { repository, player } = setup();
  const oneMinuteAgo = new Date(Date.now() - 60000 - 1000).toISOString();
  repository.setPlayerHealth(player.id, 20, oneMinuteAgo);

  assert.equal(repository.getPlayer(player.id).currentHealth, 24);
});

test('a Hunt and a potion keep the progress already made toward the next HP', () => {
  const { repository, player, service } = setup([0.99, 0.99, 0.99]);
  // 40 Max HP heals one HP per 15 seconds, so 14 seconds have been banked here.
  const banked = Date.now() - 29_000;
  repository.setPlayerHealth(player.id, 30, new Date(banked).toISOString());
  const result = service.hunt(player.id);
  assert.equal(result.startingHp, 31);
  const after = repository.getPlayer(player.id);
  assert.equal(after.currentHealth, result.remainingHp);
  assert.equal(Date.parse(after.healthUpdatedAt), banked + 15_000);

  service.useHealthPotion(player.id);
  assert.equal(Date.parse(repository.getPlayer(player.id).healthUpdatedAt), banked + 15_000);
});

test('changing Max HP does not re-price healing time that already passed', () => {
  const { repository, player } = setup();
  const equipment = new SQLiteEquipmentRepository({ database: repository.db });
  repository.addItem(player.id, {
    id: 'big-armor', definitionId: 'big-armor', name: 'Big Armor', slot: 'armor', rarity: 'common', attackBonus: 0,
    effectCode: 'none', effect: { equipmentTemplate: { stats: { maxHpBonus: 60 }, effectCodes: ['none'] } }, source: 'test',
  });
  repository.setPlayerHealth(player.id, 0, new Date(Date.now() - 300_000).toISOString());
  assert.equal(repository.getPlayer(player.id).currentHealth, 20);
  equipment.equip(player.id, 'big-armor');
  const equipped = repository.getPlayer(player.id);
  assert.equal(equipped.maxHealth, 100);
  assert.equal(equipped.currentHealth, 20);

  // A player at full HP long ago does not get the new Max HP for free either.
  repository.db.prepare('DELETE FROM player_equipment').run();
  repository.setPlayerHealth(player.id, 40, new Date(Date.now() - 86_400_000).toISOString());
  equipment.equip(player.id, 'big-armor');
  assert.equal(repository.getPlayer(player.id).currentHealth, 40);
});

test('a fresh Level 1 player who heals and equips drops rarely loses one of their first five Hunts', () => {
  const players = 120;
  let beaten = 0;
  for (let index = 0; index < players; index += 1) {
    let seed = (index + 1) * 7919;
    const random = () => { seed = (seed * 48271) % 2147483647; return (seed - 1) / 2147483646; };
    const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => `fresh-${index}` });
    const player = repository.getOrCreatePlayer({ threadedUserId: `fresh-${index}`, displayName: 'Fresh Weaver' });
    const equipment = new SQLiteEquipmentRepository({ database: repository.db });
    let item = 0;
    const service = new HuntService({
      repository, eventBus: { publish() {} }, rng: random, huntCooldownSeconds: 0,
      itemGenerator: new ItemGenerator({ rng: random, idFactory: () => `fresh-${index}-${item++}` }),
    });
    for (let hunt = 0; hunt < 5; hunt += 1) {
      const before = repository.getPlayer(player.id);
      if (before.currentHealth < 16 && before.healthPotions > 0) service.heal(player.id);
      const result = service.hunt(player.id);
      if (!result.victory) { beaten += 1; break; }
      if (result.item && !equipment.getLoadout(player.id)[result.item.slot]) equipment.equip(player.id, result.item.id);
      // 25 seconds between Hunts: the 15 second cooldown plus reading the result.
      const stored = repository.getPlayer(player.id);
      repository.setPlayerHealth(player.id, stored.currentHealth, new Date(Date.parse(stored.healthRecoveredAt) - 25_000).toISOString());
    }
    repository.close();
  }
  assert.ok(beaten / players <= 0.2, `${beaten}/${players} fresh players lost a Hunt`);
});

test('generated weapon identity keeps a semantic visual asset through persistence', () => {
  const { repository, player } = setup();
  const item = new ItemGenerator({ rng: () => 0, idFactory: () => 'gear-1', equipmentOptions: generatedEquipmentOptions() }).generateReward({ source: 'hunt' });
  repository.addItem(player.id, item);

  assert.equal(item.slot, 'weapon');
  assert.equal(item.weaponFamily, 'sword');
  assert.equal(repository.getItem(item.id).visualAssetId, 'item.ashbite-sword.v1');
});
