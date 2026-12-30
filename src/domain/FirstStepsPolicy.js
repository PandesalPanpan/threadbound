const FIRST_DUNGEON_LEVEL = 3;

/**
 * The one thing a new player should do next, or null once they found their way.
 * Leads from the first Hunt to a team and the first Dungeon, which is where the
 * game opens up. Each step is met by doing it, never by reading it.
 */
export function nextFirstStep({ hunts, level, teamSize, wearing, canWear, tookQuest, dungeonsEntered }) {
  if (dungeonsEntered > 0) return null;
  if (hunts === 0) return step('hunt', 'Win your first Hunt', 'One quick fight. Tap and watch.');
  if (teamSize < 2) return step('hire', 'Hire your first teammate', 'It is free, and fights get much easier.');
  if (canWear && !wearing) return step('wear', 'Wear what you found', 'Your Bag has gear for you.');
  if (!tookQuest) return step('quest', 'Take a Quest', 'Extra Gold and XP for what you do anyway.');
  if (level < FIRST_DUNGEON_LEVEL) return step('level', `Reach level ${FIRST_DUNGEON_LEVEL}`, `Keep hunting. Your first Dungeon opens up at level ${FIRST_DUNGEON_LEVEL}.`);
  return step('dungeon', 'Enter your first Dungeon', 'Pick your path, and leave with your loot whenever you like.');
}

const step = (id, title, detail) => Object.freeze({ id, title, detail });
