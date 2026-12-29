import { pickFrom, seededRandom } from './SeededRandom.js';

/**
 * Three small goals a day and a chest for doing all of them. Enough days in a
 * week earn a second chest. Nothing is lost by staying away: an earned chest
 * waits until it is opened, and the days of a week need not be in a row.
 */
export const DAILY_GOAL_RULES = Object.freeze({
  daysPerWeeklyChest: 4,
  /** The easiest Dungeon asks for this level. Below it the day asks for a Duel instead, which costs nothing to lose. */
  dungeonLevel: 3,
  /** What an average Quest pays in Areas 1 to 4. Later Areas pay like the last one until they are added here. */
  questGold: Object.freeze([20, 40, 60, 100]),
  chests: Object.freeze({
    daily: Object.freeze({ name: 'Daily Chest', quests: 0.5, potions: 1, item: false }),
    weekly: Object.freeze({ name: 'Weekly Chest', quests: 1, potions: 2, item: true }),
  }),
});

const won = (event, type) => event.type === type && event.victory === true;
const dungeonWin = (event) => event.type === 'EnemyDefeated' && Boolean(event.runId);
// One fight can beat several enemies, and still counts once.
const dungeonFight = (event) => event.battleId || `${event.runId}:${event.roomIndex ?? event.enemyId}`;

/**
 * Each goal reads one kind of fact and names it with a key. A key counts once, so
 * the same fact told twice changes nothing, and "2 people" means two different ones.
 */
const GOALS = Object.freeze({
  hunts: { label: (count) => `Win ${count} Hunts`, key: (event) => (won(event, 'HuntResolved') ? event.resolvedAt : null) },
  monsters: { label: (count) => `Hunt ${count} kinds of monsters`, key: (event) => (won(event, 'HuntResolved') ? event.enemyId : null) },
  'dungeon-fights': { label: (count) => `Win ${count} Dungeon fights`, key: (event) => (dungeonWin(event) ? dungeonFight(event) : null) },
  'party-fights': {
    // If the party is gone, the same number of ordinary Dungeon fights will do.
    label: (count, { inParty }) => (inParty ? `Win ${count} Dungeon fights with your party` : `Win ${count} Dungeon fights`),
    key: (event, { inParty }) => (dungeonWin(event) && (event.partySize > 1 || !inParty) ? dungeonFight(event) : null),
  },
  duel: { label: () => 'Finish a Duel', key: (event) => (event.type === 'DuelResolved' ? event.duelId : null) },
  talk: { label: (count) => `Talk to ${count} people in Town`, key: (event) => (event.type === 'NpcInteracted' ? event.npcId : null) },
  gear: { label: () => 'Equip or sell something', key: (event) => (['ItemEquipped', 'ItemSold'].includes(event.type) ? event.itemId : null) },
  bank: { label: () => 'Put Gold in the Bank', key: (event) => (event.type === 'GoldDeposited' ? 'deposit' : null) },
});

/** Whose goals a fact may count for. A Duel between players is one for both. */
export const playersCounted = (event) => [event.playerId, event.type === 'DuelResolved' ? event.targetPlayerId : null].filter(Boolean);

const COUNTED = new Set(['HuntResolved', 'EnemyDefeated', 'DuelResolved', 'NpcInteracted', 'ItemEquipped', 'ItemSold', 'GoldDeposited']);
/** Lets every other fact pass without a look at the save. */
export const countsForGoals = (event) => Boolean(event?.playerId) && COUNTED.has(event.type);

/** One goal in the field, one harder fight, one in Town. Only things this player can do today. */
export function drawDailyGoals({ playerId, day, level = 1, inParty = false, hasSpareItem = false, carriesGold = false }) {
  const random = seededRandom(`daily-goals:${playerId}:${day}`);
  const goal = (kind, target) => ({ kind, target, keys: [] });
  const fresh = level < DAILY_GOAL_RULES.dungeonLevel;
  const field = pickFrom([goal('hunts', 3), ...(fresh ? [] : [goal('hunts', 4), goal('hunts', 5)]), goal('monsters', 2)], random);
  const solo = fresh ? [goal('duel', 1)] : [goal('dungeon-fights', 2), goal('dungeon-fights', 2), goal('duel', 1)];
  const fight = pickFrom(inParty ? [goal('party-fights', 2)] : solo, random);
  const town = pickFrom([goal('talk', 2), ...(hasSpareItem ? [goal('gear', 1)] : []), ...(carriesGold ? [goal('bank', 1)] : [])], random);
  return [field, fight, town];
}

const met = (goal) => goal.keys.length >= goal.target;
export const goalsMet = (goals) => goals.length > 0 && goals.every(met);

/** The goals after one fact, or null when it changes none of them. */
export function advanceGoals(goals, event, context = {}) {
  let changed = false;
  const next = goals.map((goal) => {
    const key = met(goal) ? null : GOALS[goal.kind]?.key(event, context);
    if (!key || goal.keys.includes(String(key))) return goal;
    changed = true;
    return { ...goal, keys: [...goal.keys, String(key)] };
  });
  return changed ? next : null;
}

export function projectGoals(goals, context = {}) {
  return goals.map((goal) => ({ kind: goal.kind, label: GOALS[goal.kind].label(goal.target, context), current: goal.keys.length, target: goal.target, complete: met(goal) }));
}

/** Weeks start on Monday, on the same UTC days as the hiring roster. */
export function weekOf(day) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function goalChest(kind, areaNumber = 1) {
  const chest = DAILY_GOAL_RULES.chests[kind];
  const { questGold } = DAILY_GOAL_RULES;
  const area = Math.min(questGold.length, Math.max(1, Math.floor(Number(areaNumber) || 1)));
  return { name: chest.name, gold: questGold[area - 1] * chest.quests, potions: chest.potions, item: chest.item };
}
