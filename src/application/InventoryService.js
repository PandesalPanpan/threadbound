import { assertEquipmentSellable, SELL_VALUE_BY_RARITY } from '../domain/EquipmentSellPolicy.js';
import { planRelicUpgrade } from '../domain/RelicProgressionPolicy.js';
import { BAG_SELL_LIMIT, betterGear } from '../domain/BagPolicy.js';
import { SQLiteEquipmentRepository } from '../infrastructure/SQLiteEquipmentRepository.js';
import { SQLiteTeamRepository } from '../infrastructure/SQLiteTeamRepository.js';
import { projectBag } from './BagReadModel.js';
import { GameCommandRunner } from './GameCommandRunner.js';

// Migration compatibility for older imports. New code should use EquipmentSellPolicy.
export const SALVAGE_BY_RARITY = SELL_VALUE_BY_RARITY;

function refused(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function itemIdList(value) {
  const ids = Array.isArray(value) ? [...new Set(value.map(String))] : [];
  if (!ids.length || ids.length > BAG_SELL_LIMIT) throw refused('invalid_items', `Pick between 1 and ${BAG_SELL_LIMIT} items.`);
  return ids;
}

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export class InventoryService {
  constructor({ inventoryRepository, gameRepository, eventBus }) {
    this.inventoryRepository = inventoryRepository;
    this.gameRepository = gameRepository;
    this.eventBus = eventBus;
    const { db: database } = gameRepository;
    this.equipmentRepository = new SQLiteEquipmentRepository({ database });
    this.teamRepository = new SQLiteTeamRepository({ database });
    this.commands = new GameCommandRunner({ repository: gameRepository });
  }

  /** Sells one or many items as one command: all of them, for the Gold the player was shown, or none. */
  sellMany(playerId, { itemIds, gold: shownGold = null } = {}, idempotencyKey) {
    const ids = itemIdList(itemIds);
    let result = null;
    const outcome = this.commands.run({ playerId, idempotencyKey, action: 'sell-items', payload: { itemIds: ids, gold: shownGold } }, () => {
      this.#assertReady(playerId, 'sell');
      const sold = this.inventoryRepository.sellItemsInTransaction({ playerId, itemIds: ids });
      const gold = sold.reduce((sum, item) => sum + item.gold, 0);
      if (shownGold != null && Number(shownGold) !== gold) throw refused('sale_changed', 'A price changed. Check the total and sell again.');
      result = { count: sold.length, gold };
      return {
        ...this.#receipt(playerId, 'ItemSold', `sold ${sold.length === 1 ? sold[0].name : `${sold.length} items`} · +${gold} Gold`, {
          gold, items: sold.map(({ id, name, rarity, gold: price }) => ({ id, name, rarity, gold: price })),
        }),
        // One sale, however many items it holds.
        events: [{ type: 'ItemSold', playerId, itemId: ids[0], silentStream: true }],
      };
    });
    return { ...outcome, view: { sold: result, entry: outcome.entry } };
  }

  /** Puts the strongest item on the Hero for every slot that gains from it. The phone shows the same choice from the same policy. */
  wearBest(playerId, idempotencyKey) {
    let changes = [];
    const outcome = this.commands.run({ playerId, idempotencyKey, action: 'wear-best' }, () => {
      this.#assertReady(playerId, 'equip');
      const { items, equipment, role } = projectBag({
        items: this.gameRepository.listItems(playerId),
        loadout: this.equipmentRepository.getLoadout(playerId),
        wearers: this.teamRepository.wearers(playerId).wearers,
      });
      ({ changes } = betterGear(items, equipment, role));
      if (!changes.length) throw refused('already_best', 'You already wear your best.');
      this.equipmentRepository.wearInTransaction(playerId, changes.map(({ slot, item }) => ({ slot, itemId: item.id })));
      return {
        ...this.#receipt(playerId, 'BestGearWorn', `put on ${listed(changes.map(({ item }) => item.name))}`, {
          items: changes.map(({ slot, item }) => ({ id: item.id, name: item.name, slot, rarity: item.rarity, visualAssetId: item.visualAssetId })),
        }),
        events: [{ type: 'ItemEquipped', playerId, itemId: changes[0].item.id, silentStream: true }],
      };
    });
    return { ...outcome, view: { worn: changes, entry: outcome.entry } };
  }

  setLocked(playerId, itemId, locked) {
    this.inventoryRepository.setLocked({ playerId, itemId, locked });
  }

  markSeen(playerId, itemIds) {
    this.inventoryRepository.markSeen({ playerId, itemIds: itemIdList(itemIds) });
  }

  #assertReady(playerId, activity) {
    if (this.gameRepository.getActiveRun(playerId)) throw refused('activity_locked', 'Finish your current Dungeon first.');
    this.gameRepository.activityLocks.assertAllowed(playerId, activity);
  }

  #receipt(playerId, eventType, text, metadata) {
    const playerName = this.gameRepository.getPlayer(playerId).displayName;
    return { receipt: { eventType, actorName: playerName, body: `${playerName} ${text}.`, metadata: { playerId, playerName, ...metadata } } };
  }

  sell(playerId, itemId) {
    this.gameRepository.activityLocks?.assertAllowed(playerId, 'sell');
    if (this.gameRepository.getActiveRun(playerId)) {
      const error = new Error('Finish the active dungeon before selling equipment.');
      error.code = 'item_sell_during_run';
      throw error;
    }
    const item = this.gameRepository.getItem(itemId);
    if (!item || item.playerId !== playerId) throw new Error('Item not found.');
    assertEquipmentSellable(item);
    const sold = this.inventoryRepository.sellItem({ playerId, itemId });
    const gold = sold.goldEarned;
    this.eventBus.publish({
      type: 'ItemSold',
      playerId,
      itemId,
      itemName: item.name,
      rarity: item.rarity,
      gold,
    });
    return {
      sold,
      gold,
      goldEarned: gold,
      // Migration aliases for older callers while /salvage is retired.
      salvaged: sold,
      threadDust: gold,
      dashboard: null,
    };
  }

  salvage(playerId, itemId) {
    return this.sell(playerId, itemId);
  }

  upgrade(playerId, itemId, attunementCode = null) {
    this.gameRepository.activityLocks?.assertAllowed(playerId, 'upgrade');
    if (this.gameRepository.getActiveRun(playerId)) {
      const error = new Error('Finish the active dungeon before upgrading equipment.');
      error.code = 'relic_upgrade_during_run';
      throw error;
    }
    const item = this.gameRepository.getItem(itemId);
    if (!item || item.playerId !== playerId) throw new Error('Item not found.');
    const plan = planRelicUpgrade(item, attunementCode);
    const result = this.inventoryRepository.upgradeItem({
      playerId,
      itemId,
      expectedLevel: plan.expectedLevel,
      cost: plan.cost,
      attackIncrease: plan.attackIncrease,
      statKey: plan.statKey,
      statIncrease: plan.statIncrease,
      budgetIncrease: plan.budgetIncrease,
      attunementCode: plan.attunementCode,
    });
    const upgraded = this.gameRepository.getItem(itemId);
    this.eventBus.publish({
      type: 'ItemUpgraded',
      playerId,
      itemId,
      itemName: upgraded?.name || item.name,
      level: plan.nextLevel,
      maxLevel: plan.maxLevel,
      attackIncrease: result.attackIncrease,
      statKey: result.statKey,
      statLabel: result.statLabel,
      statIncrease: result.statIncrease,
      statText: result.statText,
      goldSpent: plan.cost,
      // Migration aliases for persisted/event consumers that still use old names.
      threadDustSpent: plan.cost,
      attunementCode: plan.attunementCode,
      attunementName: plan.attunement?.name || null,
    });
    return {
      upgraded,
      upgrade: result,
      // Legacy API alias while older browser/tests migrate.
      temper: result,
      dashboard: null,
    };
  }
}
