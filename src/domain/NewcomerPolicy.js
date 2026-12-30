/** A Hero is new until this level: long enough to find the Team screen and the potions. */
const SETTLED_LEVEL = 3;

/** New Heroes meet monsters that hit a little softer. */
export function easeForNewcomer(encounter, level) {
  if (level >= SETTLED_LEVEL) return encounter;
  return { ...encounter, attack: Math.max(1, encounter.attack - 1) };
}

/** The first level-ups fill the HP bar, so growing feels good and the next Hunt is safe. */
export const refillsHealth = (levelBefore, levelAfter) => levelAfter > levelBefore && levelBefore < SETTLED_LEVEL;
