/**
 * A bigger team meets a bigger group. Hunting alone keeps the original single
 * enemy and reward; rewards grow slower than the team, so extra teammates make
 * Hunts safer rather than strictly more profitable.
 */
const HUNT_GROUPS = Object.freeze({
  1: Object.freeze({ count: 1, hp: 1, attack: 0, reward: 1 }),
  2: Object.freeze({ count: 2, hp: 1.3, attack: 1, reward: 1.25 }),
  3: Object.freeze({ count: 3, hp: 1.5, attack: 1, reward: 1.5 }),
  4: Object.freeze({ count: 3, hp: 2.2, attack: 2, reward: 1.75 }),
});

export function huntGroupForTeam(teamSize) {
  return HUNT_GROUPS[Math.max(1, Math.min(4, Math.floor(teamSize)))];
}

/** Hunts wound teammates but never kill them: a win gets everyone back on their feet. */
export function hpAfterHunt(hp, victory) {
  return victory ? Math.max(1, hp) : Math.max(0, hp);
}
