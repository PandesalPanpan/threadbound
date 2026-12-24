import { HUNT_COOLDOWN_SECONDS } from './HuntCooldownPolicy.js';

/** Auto-Hunt keeps the pace of manual Hunts, pays half, and lasts at most 8 hours. */
export const AUTO_HUNT_RULES = Object.freeze({
  secondsPerFight: HUNT_COOLDOWN_SECONDS,
  rewardShare: 0.5,
  minutes: Object.freeze({ min: 15, max: 480 }),
  hpPercent: Object.freeze({ min: 10, max: 90 }),
  maxTarget: 1_000_000,
});

const LOW_HP_ACTIONS = Object.freeze(['stop', 'rest']);

function invalid(message) {
  const error = new Error(message);
  error.code = 'invalid_auto_hunt';
  return error;
}

function wholeNumber(value, { min, max }, message) {
  if (!Number.isInteger(value) || value < min || value > max) throw invalid(message);
  return value;
}

const target = (value, message) => (value === null || value === undefined ? null : wholeNumber(value, { min: 1, max: AUTO_HUNT_RULES.maxTarget }, message));

export function autoHuntSettings({ maxMinutes, minHpPercent, lowHpAction, goldTarget = null, lootTarget = null } = {}) {
  const { minutes, hpPercent } = AUTO_HUNT_RULES;
  if (!LOW_HP_ACTIONS.includes(lowHpAction)) throw invalid('Choose to stop or rest when HP is low.');
  return Object.freeze({
    maxMinutes: wholeNumber(maxMinutes, minutes, `Choose a time from ${minutes.min} minutes to ${minutes.max / 60} hours.`),
    minHpPercent: wholeNumber(minHpPercent, hpPercent, `Choose an HP limit from ${hpPercent.min}% to ${hpPercent.max}%.`),
    lowHpAction,
    goldTarget: target(goldTarget, 'The Gold target must be a whole number above 0.'),
    lootTarget: target(lootTarget, 'The loot target must be a whole number above 0.'),
  });
}

export const emptyTotals = () => ({ fights: 0, wins: 0, gold: 0, goldLost: 0, xp: 0, potions: 0, itemIds: [] });

export function addFight(totals, fight) {
  return {
    fights: totals.fights + 1,
    wins: totals.wins + Number(fight.victory),
    gold: totals.gold + (fight.victory ? fight.gold : 0),
    goldLost: totals.goldLost + fight.goldLost,
    xp: totals.xp + (fight.victory ? fight.xp : 0),
    potions: totals.potions + fight.potions,
    itemIds: fight.itemId ? [...totals.itemIds, fight.itemId] : totals.itemIds,
  };
}

/**
 * What the team does next: `{ stop: reason }`, `{ rest: true }`, or `{ fight: true }`.
 * A resting team waits for full HP, so it does not limp back out after one tick.
 */
export function nextStep({ status, settings, totals, endsAt, now, hp, maxHp }) {
  if (now >= endsAt) return { stop: 'time' };
  if (settings.goldTarget !== null && totals.gold >= settings.goldTarget) return { stop: 'gold' };
  if (settings.lootTarget !== null && totals.itemIds.length >= settings.lootTarget) return { stop: 'loot' };
  if (status === 'resting' && hp < maxHp) return { rest: true };
  if (hp <= 0 || (hp / maxHp) * 100 < settings.minHpPercent) return settings.lowHpAction === 'rest' ? { rest: true } : { stop: 'low-hp' };
  return { fight: true };
}

export const STOP_REASONS = Object.freeze({
  time: 'Time was up',
  gold: 'Gold target reached',
  loot: 'Loot target reached',
  'low-hp': 'HP was low',
  stopped: 'You called them back',
});
