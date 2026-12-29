import { itemRewardProfileForArea } from '../content/AreaContentCatalog.js';
import { DAILY_GOAL_RULES, advanceGoals, countsForGoals, drawDailyGoals, goalChest, goalsMet, playersCounted, projectGoals, weekOf } from '../domain/DailyGoalPolicy.js';
import { ItemGenerator } from '../domain/ItemGenerator.js';
import { progressionForExperience } from '../domain/LevelProgressionPolicy.js';
import { rosterDay } from '../domain/TeammateRosterPolicy.js';
import { SQLiteAreaRepository } from '../infrastructure/SQLiteAreaRepository.js';
import { SQLiteDailyGoalRepository } from '../infrastructure/SQLiteDailyGoalRepository.js';
import { SQLiteEquipmentRepository } from '../infrastructure/SQLiteEquipmentRepository.js';
import { SQLitePlayerProgressionRepository } from '../infrastructure/SQLitePlayerProgressionRepository.js';

const POTION = 'minor-health-potion';
const notReady = () => Object.assign(new Error('That chest is not ready yet.'), { code: 'goal_chest_not_ready' });

/** Today's goals, counted from facts other services already committed, and the chests they earn. */
export class DailyGoalService {
  constructor({ repository, eventBus = null, progressionRepository = null, itemGenerator = new ItemGenerator(), now = () => new Date() }) {
    this.repository = repository;
    this.eventBus = eventBus;
    this.goals = new SQLiteDailyGoalRepository({ database: repository.db });
    this.areas = new SQLiteAreaRepository({ database: repository.db });
    this.equipment = new SQLiteEquipmentRepository({ database: repository.db });
    this.progression = progressionRepository || new SQLitePlayerProgressionRepository({ database: repository.db });
    this.itemGenerator = itemGenerator;
    this.now = now;
    eventBus?.subscribe?.((event) => this.#follow(event));
  }

  /** Travels with every dashboard: three small indexed reads, and one write on the first look of the day. */
  view(playerId) {
    const { day, areaNumber, goals } = this.#today(playerId);
    const waiting = this.goals.waitingChests(playerId);
    const describe = ({ item, ...chest }) => ({ ...chest, equipment: item });
    return {
      day,
      goals: projectGoals(goals, this.#context(playerId, goals)),
      done: goalsMet(goals),
      reward: describe(goalChest('daily', areaNumber)),
      week: {
        days: Math.min(DAILY_GOAL_RULES.daysPerWeeklyChest, this.goals.finishedDays(playerId, weekOf(day), day)),
        needed: DAILY_GOAL_RULES.daysPerWeeklyChest,
      },
      chests: waiting.map((chest) => ({ kind: chest.kind, period: chest.period, ...describe(goalChest(chest.kind, chest.areaNumber)) })),
    };
  }

  /**
   * Opens an earned chest. A second tap, or a tap whose answer got lost, is told
   * what was inside and pays nothing.
   */
  open(playerId, kind, period) {
    const opened = this.repository.withTransaction(() => {
      const chest = this.goals.chest(playerId, String(kind), String(period));
      if (!chest) throw notReady();
      if (chest.openedAt) return { contents: chest.contents, first: false };
      const reward = goalChest(chest.kind, chest.areaNumber);
      const item = reward.item ? this.repository.addItem(playerId, this.itemGenerator.generateReward({ source: 'daily-goals', ...itemRewardProfileForArea(chest.areaNumber) })) : null;
      const contents = {
        kind: chest.kind, period: chest.period, name: reward.name, gold: reward.gold, potions: reward.potions,
        item: item ? { id: item.id, name: item.name, rarity: item.rarity, slot: item.slot, visualAssetId: item.visualAssetId || null } : null,
      };
      if (!this.goals.openChest(playerId, chest, this.now().toISOString(), contents)) throw notReady();
      this.repository.addThreadDust(playerId, reward.gold);
      this.repository.addConsumable(playerId, POTION, reward.potions);
      return { contents, first: true };
    });
    if (opened.first) {
      this.eventBus?.publish({ type: 'GoalChestOpened', playerId, chest: opened.contents });
      if (opened.contents.item) this.eventBus?.publish({ type: 'ItemGenerated', playerId, itemId: opened.contents.item.id, source: 'daily-goals', silentStream: true });
    }
    return opened.contents;
  }

  /** The command behind this fact is already saved, so trouble here must not look like its failure. */
  #follow(event) {
    if (!countsForGoals(event)) return;
    try {
      for (const playerId of playersCounted(event)) this.#count(playerId, event);
    } catch (error) {
      console.error('Daily goals could not count an event:', error);
    }
  }

  #count(playerId, event) {
    const today = this.#today(playerId);
    const goals = advanceGoals(today.goals, event, this.#context(playerId, today.goals));
    if (!goals) return;
    if (!goalsMet(goals)) {
      this.goals.save(playerId, { ...today, goals });
      return;
    }
    // The last goal and its chest are saved together, so neither exists without the other.
    this.repository.withTransaction(() => {
      this.goals.save(playerId, { ...today, goals });
      this.goals.earnChest(playerId, { kind: 'daily', period: today.day, areaNumber: today.areaNumber });
      const week = weekOf(today.day);
      if (this.goals.finishedDays(playerId, week, today.day) >= DAILY_GOAL_RULES.daysPerWeeklyChest) {
        this.goals.earnChest(playerId, { kind: 'weekly', period: week, areaNumber: today.areaNumber });
      }
    });
  }

  /** Drawn once a day and kept, so a new Area or an empty Bag never changes a goal under way. */
  #today(playerId) {
    const day = rosterDay(this.now());
    const saved = this.goals.get(playerId);
    // A clock set back must not throw away goals already under way.
    if (saved && saved.day >= day) return saved;
    const worn = new Set(Object.values(this.equipment.getLoadout(playerId)).filter(Boolean).map((item) => item.id));
    const drawn = {
      day,
      areaNumber: this.areas.get(playerId).highestUnlockedAreaNumber,
      goals: drawDailyGoals({
        playerId,
        day,
        level: progressionForExperience(this.progression.get(playerId).experience).level,
        inParty: this.#inParty(playerId),
        hasSpareItem: this.repository.listItems(playerId).some((item) => !worn.has(item.id)),
        carriesGold: this.repository.getPlayer(playerId).threadDust > 0,
      }),
    };
    this.goals.save(playerId, drawn);
    return drawn;
  }

  #context(playerId, goals) {
    return { inParty: goals.some((goal) => goal.kind === 'party-fights') && this.#inParty(playerId) };
  }

  #inParty(playerId) {
    return (this.repository.getPartyForPlayer(playerId)?.members.length || 0) > 1;
  }
}
