import test from 'node:test';
import assert from 'node:assert/strict';
import { GameService } from '../src/application/GameService.js';
import { HuntService } from '../src/application/HuntService.js';
import { projectHuntReceipt } from '../src/application/HuntReceiptReadModel.js';
import { huntStreakChest, nextHuntStreak, projectHuntStreak } from '../src/domain/HuntStreakPolicy.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { SQLiteHuntStreakRepository } from '../src/infrastructure/SQLiteHuntStreakRepository.js';

function setup() {
  let ids = 0;
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => `streak-${ids += 1}` });
  const player = repository.getOrCreatePlayer({ threadedUserId: 'streak-user', displayName: 'Streaker' });
  const events = [];
  const eventBus = { publish: (event) => events.push(event) };
  const service = new HuntService({ repository, eventBus, rng: () => 0.99, huntCooldownSeconds: 0 });
  const game = new GameService({ repository, eventBus });
  const streaks = new SQLiteHuntStreakRepository({ database: repository.db });
  const rested = () => repository.setPlayerHealth(player.id, repository.getPlayer(player.id).maxHealth, new Date().toISOString());
  const potions = () => repository.getConsumableQuantity(player.id, 'minor-health-potion');
  return { repository, player, events, service, game, streaks, rested, potions };
}

test('wins add up, a draw waits, and a defeat empties the row', () => {
  assert.equal(nextHuntStreak(3, 'victory'), 4);
  assert.equal(nextHuntStreak(3, 'draw'), 3);
  assert.equal(nextHuntStreak(3, 'defeat'), 0);
});

test('every fifth win opens a chest, every tenth a better one, and Areas pay more', () => {
  assert.deepEqual([1, 4, 5, 9, 10, 15, 20].map((streak) => huntStreakChest(streak)?.id || null), [null, null, 'small', null, 'grand', 'small', 'grand']);
  assert.equal(huntStreakChest(0), null);
  assert.ok(huntStreakChest(5, 2).gold > huntStreakChest(5, 1).gold);
  assert.equal(huntStreakChest(10).item, true);
  assert.deepEqual(projectHuntStreak({ current: 4, best: 7 }), { current: 4, best: 7, winsPerChest: 5, winsToChest: 1, nextChest: 'Hunter\'s Chest' });
  assert.equal(projectHuntStreak({ current: 5 }).nextChest, 'Grand Chest');
  assert.equal(projectHuntStreak({ current: 5 }).winsToChest, 5);
});

test('the fifth win in a row pays the chest once, with the Hunt, and says so', () => {
  const f = setup();
  f.streaks.saveInTransaction(f.player.id, 4);
  const before = f.repository.getPlayer(f.player.id).threadDust;
  const potionsBefore = f.potions();
  const hunt = f.service.hunt(f.player.id);
  assert.equal(hunt.victory, true);
  assert.equal(hunt.chest.id, 'small');
  assert.equal(f.repository.getPlayer(f.player.id).threadDust, before + hunt.gold + hunt.chest.gold);
  assert.equal(f.potions(), potionsBefore + hunt.healthPotionsFound + 1);
  assert.deepEqual({ current: hunt.streak.current, best: hunt.streak.best, left: hunt.streak.winsToChest }, { current: 5, best: 5, left: 5 });
  assert.equal(hunt.character.gold, before + hunt.gold + hunt.chest.gold);
  const event = f.events.find((entry) => entry.type === 'HuntResolved');
  assert.match(projectHuntReceipt(event).text, /5 wins in a row — Hunter's Chest: \+10 Gold · \+1 Health Potion\./);
  assert.equal(f.game.dashboard(f.player.id).huntStreak.current, 5);

  f.rested();
  assert.equal(f.service.hunt(f.player.id).chest, null);
  f.repository.close();
});

test('the tenth win adds Equipment that is really in the Bag', () => {
  const f = setup();
  f.streaks.saveInTransaction(f.player.id, 9);
  const { chest } = f.service.hunt(f.player.id);
  assert.equal(chest.id, 'grand');
  assert.ok(f.repository.listItems(f.player.id).some((item) => item.id === chest.item.id));
  assert.ok(f.events.some((event) => event.type === 'ItemGenerated' && event.itemId === chest.item.id));
  f.repository.close();
});

test('a defeat ends the row but the best one stays', () => {
  const f = setup();
  f.streaks.saveInTransaction(f.player.id, 7);
  f.repository.setPlayerHealth(f.player.id, 1, new Date().toISOString());
  const hunt = f.service.hunt(f.player.id);
  assert.equal(hunt.victory, false);
  assert.equal(hunt.chest, null);
  assert.deepEqual(f.streaks.get(f.player.id), { current: 0, best: 7 });
  f.repository.close();
});

test('Auto-Hunt neither builds nor breaks a streak', () => {
  const f = setup();
  f.streaks.saveInTransaction(f.player.id, 4);
  const hunt = f.service.hunt(f.player.id, { rewardShare: 0.5 });
  assert.equal(hunt.chest, null);
  assert.equal(f.streaks.get(f.player.id).current, 4);
  f.repository.close();
});
