import { nextFirstStep } from '../domain/FirstStepsPolicy.js';
import { SQLiteDungeonRunRepository } from '../infrastructure/SQLiteDungeonRunRepository.js';
import { SQLiteLeaderboardRepository } from '../infrastructure/SQLiteLeaderboardRepository.js';
import { SQLiteQuestRepository } from '../infrastructure/SQLiteQuestRepository.js';

/** Gathers what a new player has done so far. Costs nothing once they entered a Dungeon. */
export class FirstStepsReader {
  constructor({ database }) {
    this.runs = new SQLiteDungeonRunRepository({ database });
    this.quests = new SQLiteQuestRepository({ database });
    this.activity = new SQLiteLeaderboardRepository({ database });
    this.settled = new Set();
  }

  next(playerId, { level, teamSize, inventory, equipment }) {
    if (this.settled.has(playerId)) return null;
    if (this.runs.hasEntered(playerId)) {
      this.settled.add(playerId);
      return null;
    }
    return nextFirstStep({
      dungeonsEntered: 0,
      hunts: this.activity.activityForPlayer(playerId).huntCount,
      level,
      teamSize,
      wearing: Object.values(equipment).some(Boolean),
      canWear: inventory.length > 0,
      tookQuest: this.quests.hasTaken(playerId),
    });
  }
}
