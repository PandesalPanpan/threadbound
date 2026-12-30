const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
const FIGHTS = Object.freeze(['HuntResolved', 'AdventureResolved', 'DungeonCompleted']);

/** What looks and titles may ask for: only things the game already counts. `moves` names the facts that can raise the count. */
const MEASURES = Object.freeze({
  level: { text: (count) => `Reach level ${count}`, moves: [...FIGHTS, 'QuestClaimed'] },
  hunts: { text: (count) => `Go on ${plural(count, 'Hunt')}`, moves: ['HuntResolved'] },
  streak: { text: (count) => `Win ${plural(count, 'Hunt')} in a row`, moves: ['HuntResolved'] },
  kinds: { text: (count) => `Beat ${count} different enemies`, moves: FIGHTS },
  dungeons: { text: (count) => `Clear ${plural(count, 'Dungeon')}`, moves: ['DungeonCompleted'] },
  duels: { text: (count) => `Win ${plural(count, 'Duel')}`, moves: ['DuelResolved'] },
  dailyChests: { text: (count) => `Open ${plural(count, 'Daily Chest')}`, moves: ['GoalChestOpened'] },
});

export const HERO_MEASURES = Object.freeze(Object.keys(MEASURES));

export const goalText = ({ measure, target }) => MEASURES[measure].text(target);

export const goalMet = (goal, count) => !goal || count(goal.measure) >= goal.target;

/** The goal with how far this player is. `count` answers one measure. */
export function projectGoal(goal, count) {
  if (!goal) return null;
  return { text: goalText(goal), current: Math.min(goal.target, count(goal.measure)), target: goal.target };
}

/** Whether a fact can bring this goal closer. */
export const movesGoal = (event, goal) => MEASURES[goal.measure].moves.includes(event.type);

/** Everyone a fact counts for. */
export function playersMoved(event) {
  return [...new Set([event.playerId, ...(event.type === 'DuelResolved' ? [event.targetPlayerId] : [])])].filter(Boolean);
}
