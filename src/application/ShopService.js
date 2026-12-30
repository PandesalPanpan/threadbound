import { activityBlocked } from '../domain/ActivityLockPolicy.js';
import { randomUUID } from 'node:crypto';
import { SHOP_OFFERS, SHOP_VENDOR } from '../content/ShopCatalog.js';
import { arcTownShopOffers } from '../content/ArcTownShopCatalog.js';
import { materialFamilyForAsset } from '../content/GeneratedEquipmentCatalog.js';
import { SQLiteShopRepository } from '../infrastructure/SQLiteShopRepository.js';
import { SQLiteArcManifestRepository } from '../infrastructure/SQLiteArcManifestRepository.js';
import { SQLiteAreaRepository } from '../infrastructure/SQLiteAreaRepository.js';
import { BankService } from './BankService.js';
import { projectCombatLoadout } from '../domain/CombatLoadoutPolicy.js';

export const MAX_POTION_COUNT = 20;

function goldBalance(player) {
  return Math.max(0, Math.floor(Number(player?.gold ?? player?.threadDust ?? 0)) || 0);
}

function bankTransportCommand(sku) {
  const match = /^bank-(deposit|withdraw)-(\d+)$/.exec(String(sku || '').toLowerCase());
  if (!match) return null;
  return { action: match[1], amount: Number(match[2]) };
}

export class ShopService {
  constructor({ repository, eventBus, shopRepository = null, bankService = null, manifestRepository = null, areaRepository = null, idFactory = randomUUID }) {
    this.repository = repository;
    this.eventBus = eventBus;
    this.shopRepository = shopRepository || new SQLiteShopRepository({ database: repository.db });
    this.bankService = bankService || new BankService({ repository, eventBus });
    this.manifestRepository = manifestRepository || new SQLiteArcManifestRepository({ database: repository.db });
    this.areaRepository = areaRepository || new SQLiteAreaRepository({ database: repository.db });
    this.idFactory = idFactory;
  }

  #offersFor(playerId) {
    const area = this.areaRepository.get(playerId);
    const arcOffers = arcTownShopOffers(this.manifestRepository.listPublished(), { areaNumber: area.currentAreaNumber });
    return [...SHOP_OFFERS.filter((offer) => !offer.requiredArea || offer.requiredArea <= area.currentAreaNumber), ...arcOffers];
  }

  browse(playerId) {
    const player = this.repository.getPlayer(playerId);
    if (!player) throw new Error('Player not found.');
    const available = !this.repository.getActiveRun(playerId) && !activityBlocked(this.repository.activityLocks?.kindFor(playerId), 'shop');
    const gold = goldBalance(player);
    const offers = this.#offersFor(playerId);
    return {
      vendor: SHOP_VENDOR,
      currency: {
        code: 'gold',
        label: 'Gold',
        balance: gold,
      },
      // Temporary transport adapter for M2-05. Bank rules live in BankService/SQLiteBankRepository;
      // a dedicated HTTP route can replace this without migrating authoritative state.
      bank: this.bankService.browse(playerId),
      available,
      unavailableReason: available ? null : 'Finish the active dungeon before visiting the shop.',
      offers: offers.map(({ itemTemplate, ...offer }) => ({
      ...offer,
        ...(offer.potionId ? { potionId: offer.potionId, heal: offer.heal, requiredArea: offer.requiredArea } : {}),
        affordable: gold >= offer.cost,
        available,
        item: itemTemplate ? {
          slot: itemTemplate.slot || null,
          rarity: itemTemplate.rarity || 'common',
          materialFamily: materialFamilyForAsset(itemTemplate.visualAssetId),
          attackBonus: Number(itemTemplate.attackBonus || 0),
          defenseBonus: Number(itemTemplate.defenseBonus || 0),
          maxHpBonus: Number(itemTemplate.maxHpBonus ?? itemTemplate.maxHealthBonus ?? 0),
          speedBonus: Number(itemTemplate.speedBonus || 0),
          critChanceBonus: Number(itemTemplate.critChanceBonus || 0),
          healingPowerBonus: Number(itemTemplate.healingPowerBonus || itemTemplate.effect?.equipmentTemplate?.stats?.healingPowerBonus || 0),
          attackSpeedBonus: Number(itemTemplate.attackSpeedBonus || itemTemplate.effect?.equipmentTemplate?.stats?.attackSpeedBonus || 0),
          movementSpeedBonus: Number(itemTemplate.movementSpeedBonus || itemTemplate.effect?.equipmentTemplate?.stats?.movementSpeedBonus || 0),
          combatProfileCode: itemTemplate.combatProfileCode || itemTemplate.effect?.equipmentTemplate?.combatProfileCode || null,
          ...(itemTemplate.slot === 'weapon' ? (() => {
            const loadout = projectCombatLoadout({
              equipment: { weapon: itemTemplate },
              equippedItem: itemTemplate,
              combatant: {},
            });
            return { combatLoadout: {
              role: loadout.roleLabel,
              basicAction: loadout.basicActionLabel,
              signatureSkill: loadout.signatureSkill?.name || null,
            } };
          })() : {}),
          effect: itemTemplate.effect ? {
            code: itemTemplate.effect.code || itemTemplate.effectCode || null,
            name: itemTemplate.effect.name || null,
            description: itemTemplate.effect.description || null,
          } : null,
        } : null,
      })),
    };
  }

  /** Potions can be bought several at a time, as one purchase with one receipt. */
  purchase(playerId, sku, { count = 1 } = {}) {
    const bankCommand = bankTransportCommand(sku);
    if (bankCommand) {
      return bankCommand.action === 'deposit'
        ? this.bankService.deposit(playerId, bankCommand.amount)
        : this.bankService.withdraw(playerId, bankCommand.amount);
    }

    this.repository.activityLocks?.assertAllowed(playerId, 'shop');
    if (this.repository.getActiveRun(playerId)) {
      const error = new Error('The shop is unavailable during a dungeon.');
      error.code = 'shop_during_dungeon';
      throw error;
    }
    const normalizedSku = String(sku || '').trim().toLowerCase();
    const offer = this.#offersFor(playerId).find((candidate) => candidate.sku.toLowerCase() === normalizedSku) || null;
    if (!offer) {
      const error = new Error('That shop offer is not available.');
      error.code = 'shop_offer_not_found';
      throw error;
    }

    if (offer.kind === 'equipment') return this.#purchaseEquipment(playerId, offer);
    if (offer.kind !== 'health_potion') {
      const error = new Error('That shop offer cannot be purchased yet.');
      error.code = 'unsupported_shop_offer';
      throw error;
    }

    const times = Number(count ?? 1);
    if (!Number.isInteger(times) || times < 1 || times > MAX_POTION_COUNT) {
      const error = new Error(`Buy between 1 and ${MAX_POTION_COUNT} at a time.`);
      error.code = 'invalid_potion_count';
      throw error;
    }
    const cost = offer.cost * times;
    let result;
    try {
      // The repository still persists Gold in the legacy thread_dust column,
      // while the consumable quantity is keyed by the canonical potion id.
      result = this.repository.buyConsumable(playerId, {
        consumableId: offer.potionId || 'minor-health-potion',
        cost,
        quantity: offer.quantity * times,
      });
    } catch (error) {
      if (error?.code !== 'insufficient_thread_dust') throw error;
      const translated = new Error(`You need ${cost} Gold to buy ${times > 1 ? `${times} × ` : ''}${offer.name.toLowerCase()}.`);
      translated.code = 'insufficient_gold';
      translated.legacyCode = error.code;
      throw translated;
    }

    const gold = Number(result.gold ?? result.threadDust ?? 0);
    const purchase = {
      kind: offer.kind,
      sku: offer.sku,
      potionId: offer.potionId || null,
      potionName: offer.name,
      potionHeal: offer.heal || null,
      ...result,
      gold,
      // Compatibility alias for older API consumers.
      threadDust: gold,
    };
    this.eventBus.publish({
      type: 'HealthPotionPurchased',
      playerId,
      offerName: offer.name,
      ...purchase,
    });
    return purchase;
  }

  #purchaseEquipment(playerId, offer) {
    const item = {
      ...offer.itemTemplate,
      id: this.idFactory(),
      source: `shop:${offer.sku}`,
      effect: { ...offer.itemTemplate.effect },
    };
    const purchase = {
      kind: offer.kind,
      sku: offer.sku,
      ...this.shopRepository.purchaseEquipment({ playerId, cost: offer.cost, item }),
    };
    this.eventBus.publish({
      type: 'ShopEquipmentPurchased',
      playerId,
      offerName: offer.name,
      itemId: item.id,
      itemName: item.name,
      slot: item.slot,
      rarity: item.rarity,
      cost: offer.cost,
      gold: purchase.gold,
    });
    // Existing ItemGenerated projection supplies the single visible acquisition receipt
    // until the stream projector is migrated to a dedicated ShopEquipmentPurchased copy.
    this.eventBus.publish({
      type: 'ItemGenerated',
      playerId,
      itemId: item.id,
      itemTemplateId: item.definitionId || null,
      source: item.source,
    });
    return purchase;
  }
}

export { bankTransportCommand };
