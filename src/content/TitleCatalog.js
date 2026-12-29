import { goalText } from '../domain/HeroGoalPolicy.js';

const title = (id, name, measure, target) => {
  const goal = Object.freeze({ measure, target });
  return Object.freeze({ id, name, goal, achievement: Object.freeze({ id: `title-${id}`, name, description: `${goalText(goal)}.` }) });
};

/** Titles a Hero can wear under their name. Each one is an achievement, so the Codex and the Leaderboard count it too. */
export const TITLES = Object.freeze([
  title('trailblazer', 'Trailblazer', 'hunts', 10),
  title('wolfbane', 'Wolfbane', 'hunts', 100),
  title('master-hunter', 'Master Hunter', 'hunts', 500),
  title('unbroken', 'Unbroken', 'streak', 10),
  title('untouchable', 'Untouchable', 'streak', 30),
  title('monster-scholar', 'Monster Scholar', 'kinds', 15),
  title('lorekeeper', 'Lorekeeper', 'kinds', 40),
  title('dungeon-delver', 'Dungeon Delver', 'dungeons', 3),
  title('gatebreaker', 'Gatebreaker', 'dungeons', 15),
  title('lord-of-the-deep', 'Lord of the Deep', 'dungeons', 50),
  title('duelist', 'Duelist', 'duels', 5),
  title('champion', 'Champion', 'duels', 30),
  title('dependable', 'Dependable', 'dailyChests', 5),
  title('town-favorite', 'Town Favorite', 'dailyChests', 30),
  title('veteran', 'Veteran', 'level', 10),
  title('living-legend', 'Living Legend', 'level', 20),
]);

const BY_ID = new Map(TITLES.map((entry) => [entry.id, entry]));

export const titleById = (id) => BY_ID.get(String(id || '')) || null;
