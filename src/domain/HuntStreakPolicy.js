/**
 * Hunts won in a row fill a chest. Every fifth win opens one, every tenth opens a
 * better one, and a defeat empties the row. HP carries over between Hunts, so the
 * choice is always the same: go again while hurt, or heal and keep the streak safe.
 */
export const HUNT_STREAK_RULES = Object.freeze({
  winsPerChest: 5,
  chests: Object.freeze({
    small: Object.freeze({ id: 'small', name: 'Hunter\'s Chest', gold: 10, goldPerArea: 5, potions: 1, item: false }),
    grand: Object.freeze({ id: 'grand', name: 'Grand Chest', gold: 25, goldPerArea: 10, potions: 1, item: true }),
  }),
});

const wins = (value) => Math.max(0, Math.floor(Number(value) || 0));

/** A draw pays nothing and costs nothing: the streak waits. */
export function nextHuntStreak(current, outcome) {
  if (outcome === 'victory') return wins(current) + 1;
  return outcome === 'draw' ? wins(current) : 0;
}

/** The chest a win opens, or null. */
export function huntStreakChest(streak, areaNumber = 1) {
  const { winsPerChest, chests } = HUNT_STREAK_RULES;
  if (!wins(streak) || wins(streak) % winsPerChest !== 0) return null;
  const chest = wins(streak) % (winsPerChest * 2) === 0 ? chests.grand : chests.small;
  const area = Math.max(1, Math.floor(Number(areaNumber) || 1));
  return Object.freeze({ id: chest.id, name: chest.name, gold: chest.gold + chest.goldPerArea * (area - 1), potions: chest.potions, item: chest.item });
}

/** What a player needs to weigh the next Hunt. */
export function projectHuntStreak({ current = 0, best = 0 } = {}) {
  const { winsPerChest, chests } = HUNT_STREAK_RULES;
  const count = wins(current);
  const nextAt = (Math.floor(count / winsPerChest) + 1) * winsPerChest;
  return Object.freeze({
    current: count,
    best: Math.max(count, wins(best)),
    winsPerChest,
    winsToChest: nextAt - count,
    nextChest: (nextAt % (winsPerChest * 2) === 0 ? chests.grand : chests.small).name,
  });
}
