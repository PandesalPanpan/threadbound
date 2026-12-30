import test from 'node:test';
import assert from 'node:assert/strict';
import { ShopService } from '../src/application/ShopService.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

function setup() {
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => 'player-1' });
  const player = repository.getOrCreatePlayer({ threadedUserId: 'threaded-1', displayName: 'Test Adventurer' });
  const events = [];
  let itemSequence = 0;
  const service = new ShopService({
    repository,
    eventBus: { publish: (event) => events.push(event) },
    idFactory: () => `shop-item-${++itemSequence}`,
  });
  return { repository, player, service, events };
}

test('shop browse projects server-owned equipment and potion stock in Gold with affordability', () => {
  const { repository, player, service } = setup();
  repository.addThreadDust(player.id, 7);

  const shop = service.browse(player.id);

  assert.equal(shop.vendor.name, 'Mara');
  assert.deepEqual(shop.currency, { code: 'gold', label: 'Gold', balance: 7 });
  assert.deepEqual(shop.offers.map(({ sku, kind, cost, affordable }) => ({ sku, kind, cost, affordable })), [
    { sku: 'bronze-sword', kind: 'equipment', cost: 8, affordable: false },
    { sku: 'ashstring-bow', kind: 'equipment', cost: 8, affordable: false },
    { sku: 'bronzeweave-coat', kind: 'equipment', cost: 8, affordable: false },
    { sku: 'copper-sparkstaff', kind: 'equipment', cost: 12, affordable: false },
    { sku: 'single', kind: 'health_potion', cost: 5, affordable: true },
    { sku: 'satchel', kind: 'health_potion', cost: 12, affordable: false },
  ]);
  assert.equal(shop.offers[0].visualAssetId, 'item.bronze-wardblade.v1');
  assert.deepEqual(shop.offers[1].item.combatLoadout, {
    role: 'Ranged',
    basicAction: 'Ranged attack · 80% Attack damage',
    signatureSkill: 'Thornwake',
  });
  assert.deepEqual(shop.offers[2].item, {
    slot: 'armor',
    materialFamily: 'iron',
    rarity: 'common',
    attackBonus: 0,
    defenseBonus: 1,
    maxHpBonus: 4,
    speedBonus: 0,
    critChanceBonus: 0,
    healingPowerBonus: 0,
    attackSpeedBonus: 0,
    movementSpeedBonus: 0,
    combatProfileCode: null,
    effect: { code: 'none', name: 'Plain', description: 'Reliable starter protection.' },
  });
  assert.match(shop.offers[3].item.combatLoadout.basicAction, /Heal an injured ally/);
  assert.equal(shop.offers[3].item.combatLoadout.role, 'Healer');
  assert.equal('itemTemplate' in shop.offers[0], false, 'private item construction data is not projected to the browser');
});

test('shop potion purchases use catalog price and preserve legacy balance storage atomically', () => {
  const { repository, player, service, events } = setup();
  repository.addThreadDust(player.id, 12);

  const purchase = service.purchase(player.id, 'satchel');

  assert.equal(purchase.kind, 'health_potion');
  assert.equal(purchase.sku, 'satchel');
  assert.equal(purchase.cost, 12);
  assert.equal(purchase.quantity, 3);
  assert.equal(purchase.gold, 0);
  assert.equal(purchase.threadDust, 0);
  assert.equal(repository.getPlayer(player.id).healthPotions, 4);
  assert.equal(repository.getPlayer(player.id).threadDust, 0);
  assert.equal(events.at(-1).type, 'HealthPotionPurchased');
  assert.equal(events.at(-1).offerName, 'Minor Potion Satchel');
});

test('several potions are one purchase at the summed price, or none at all', () => {
  const { repository, player, service, events } = setup();
  repository.addThreadDust(player.id, 40);
  const purchase = service.purchase(player.id, 'satchel', { count: 3 });
  assert.deepEqual([purchase.cost, purchase.quantity, purchase.gold], [36, 9, 4]);
  assert.equal(repository.getPlayer(player.id).healthPotions, 10);
  assert.equal(events.filter((event) => event.type === 'HealthPotionPurchased').length, 1);
  assert.throws(() => service.purchase(player.id, 'single', { count: 2 }), (error) => error.code === 'insufficient_gold' && /10 Gold/.test(error.message));
  for (const count of [0, -1, 1.5, 21, 'lots']) assert.throws(() => service.purchase(player.id, 'single', { count }), (error) => error.code === 'invalid_potion_count');
  assert.equal(repository.getPlayer(player.id).threadDust, 4);
});

test('shop equipment purchase atomically spends Gold and persists a normal owned item', () => {
  const { repository, player, service, events } = setup();
  repository.addThreadDust(player.id, 10);

  const purchase = service.purchase(player.id, 'bronze-sword');
  const items = repository.listItems(player.id);

  assert.equal(purchase.kind, 'equipment');
  assert.equal(purchase.cost, 8);
  assert.equal(purchase.gold, 2);
  assert.equal(purchase.item.id, 'shop-item-1');
  assert.equal(items.length, 1);
  assert.equal(items[0].name, 'Bronze Sword');
  assert.equal(items[0].slot, 'weapon');
  assert.equal(items[0].rarity, 'common');
  assert.equal(items[0].attackBonus, 1);
  assert.equal(items[0].visualAssetId, 'item.bronze-wardblade.v1');
  assert.equal(repository.getPlayer(player.id).threadDust, 2);
  assert.equal(events.at(-2).type, 'ShopEquipmentPurchased');
  assert.equal(events.at(-2).itemId, 'shop-item-1');
  assert.equal(events.at(-1).type, 'ItemGenerated');
  assert.equal(events.at(-1).source, 'shop:bronze-sword');
});

test('shop armor purchase persists Defense and Max HP as normal equipment stats', () => {
  const { repository, player, service } = setup();
  repository.addThreadDust(player.id, 8);

  const purchase = service.purchase(player.id, 'bronzeweave-coat');
  const item = repository.listItems(player.id)[0];

  assert.equal(purchase.cost, 8);
  assert.equal(purchase.gold, 0);
  assert.equal(item.name, 'Bronzeweave Coat');
  assert.equal(item.slot, 'armor');
  assert.equal(item.defenseBonus, 1);
  assert.equal(item.maxHpBonus, 4);
  assert.equal(item.visualAssetId, 'item.bronzeweave-coat.v1');
  assert.equal(repository.getPlayer(player.id).threadDust, 0);
});

test('failed equipment purchase does not create an item or spend Gold', () => {
  const { repository, player, service } = setup();
  repository.addThreadDust(player.id, 7);

  assert.throws(() => service.purchase(player.id, 'bronze-sword'), (error) => error.code === 'insufficient_gold');
  assert.equal(repository.getPlayer(player.id).threadDust, 7);
  assert.deepEqual(repository.listItems(player.id), []);
});

test('shop rejects unknown SKUs instead of falling back to a default price', () => {
  const { player, service } = setup();

  assert.throws(() => service.purchase(player.id, 'not-real'), (error) => error.code === 'shop_offer_not_found');
});

test('shop translates legacy insufficient potion balance errors into Gold copy', () => {
  const { player, service } = setup();

  assert.throws(() => service.purchase(player.id, 'single'), (error) => {
    assert.equal(error.code, 'insufficient_gold');
    assert.equal(error.legacyCode, 'insufficient_thread_dust');
    assert.match(error.message, /5 Gold/);
    return true;
  });
});
