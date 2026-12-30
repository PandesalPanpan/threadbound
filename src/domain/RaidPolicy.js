import { areaContentForNumber } from '../content/AreaContentCatalog.js';
import { DAILY_GOAL_RULES } from './DailyGoalPolicy.js';

const DAY_MS = 86_400_000;

/**
 * One giant at a time, for everybody. Its HP is decided when it arrives and only
 * ever goes down. Nobody has to come every day: attacks are few, each one pays,
 * and everyone who helped gets a chest whether it falls or leaves.
 */
export const RAID_RULES = Object.freeze({
  attacksPerDay: 3,
  /** Counted in UTC days from the first attack. A boss nobody has touched just waits. */
  daysToBeat: 3,
  /** How many typical attacks bring it down: about 4 for one player, 11 for five, 20 for ten. */
  attacksToFall: Object.freeze({ base: 2.5, perHelper: 1.8 }),
  /** What a new Hero alone deals, for a server where nobody has played yet. */
  newcomerHit: 90,
  topHelpers: 5,
  /** A typical attack pays like this many Hunts in your Area. A weaker one pays less, but never under a quarter. */
  huntsPerAttack: 2.5,
  leastPay: 0.25,
});

/** `attacks`: how many typical attacks it takes. Coming back counts as much as hitting hard. */
export const RAID_CHESTS = Object.freeze([
  Object.freeze({ tier: 'small', name: 'Small Chest', attacks: 0, quests: 0.75, potions: 1 }),
  Object.freeze({ tier: 'big', name: 'Big Chest', attacks: 2, quests: 1, potions: 2 }),
  Object.freeze({ tier: 'royal', name: 'Royal Chest', attacks: 3, quests: 1.5, potions: 3 }),
]);

const startOfDay = (at) => Math.floor(new Date(at).getTime() / DAY_MS) * DAY_MS;
export const nextDayAfter = (at) => new Date(startOfDay(at) + DAY_MS).toISOString();
export const raidLeavesAt = (firstAttackAt) => new Date(startOfDay(firstAttackAt) + RAID_RULES.daysToBeat * DAY_MS).toISOString();

export const raidIsOver = (raid, now) => !raid.endedAt && Boolean(raid.leavesAt) && raid.leavesAt <= now;
/** The day after it fell. One that left did so at midnight, when a new day has already begun. */
export const nextRaidAt = (raid) => (raid.hp > 0 ? raid.endedAt : nextDayAfter(raid.endedAt));

/** Rounded, because it is on everyone's screen. */
export function raidMaxHp({ helpers, typicalHit }) {
  const { base, perHelper } = RAID_RULES.attacksToFall;
  return Math.max(100, Math.round(((base + perHelper * Math.max(1, helpers)) * typicalHit) / 10) * 10);
}

export const attacksLeftToday = (helper, day) => RAID_RULES.attacksPerDay - (helper && helper.day >= day ? helper.attacksToday : 0);

/** By how often you came or how much you dealt, whichever is better for you. */
export function raidChestTier({ attacks, damage }, typicalHit) {
  const worth = Math.max(attacks, damage / Math.max(1, typicalHit));
  return RAID_CHESTS.findLast((chest) => worth >= chest.attacks);
}

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function raidAttackPay({ damage, typicalHit, areaNumber }) {
  const { huntEncounters } = areaContentForNumber(areaNumber);
  const share = Math.max(RAID_RULES.leastPay, Math.min(1, damage / Math.max(1, typicalHit)));
  const pay = (kind) => Math.max(1, Math.round(average(huntEncounters.map((enemy) => enemy[kind])) * RAID_RULES.huntsPerAttack * share));
  return { gold: pay('gold'), experience: pay('experience') };
}

export function raidChestContents(chest, areaNumber) {
  const { questGold } = DAILY_GOAL_RULES;
  return { tier: chest.tier, name: chest.name, gold: Math.round(questGold[Math.min(questGold.length, areaNumber) - 1] * chest.quests), potions: chest.potions };
}

/** Every chest holds an item. A Big Chest halves the chance of a common one, and a Royal Chest never holds one. */
export function raidItemWeights(weights, tier) {
  return { ...weights, common: weights.common * { small: 1, big: 0.5, royal: 0 }[tier] };
}
