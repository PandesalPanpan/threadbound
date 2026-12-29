import { heroLooksFor } from '../content/HeroLookCatalog.js';
import { TITLES, titleById } from '../content/TitleCatalog.js';
import { goalMet, goalText, movesGoal, playersMoved, projectGoal } from '../domain/HeroGoalPolicy.js';
import { progressionForExperience } from '../domain/LevelProgressionPolicy.js';
import { SQLiteBestiaryRepository } from '../infrastructure/SQLiteBestiaryRepository.js';
import { SQLiteDailyGoalRepository } from '../infrastructure/SQLiteDailyGoalRepository.js';
import { SQLiteDuelRepository } from '../infrastructure/SQLiteDuelRepository.js';
import { SQLiteDungeonRunRepository } from '../infrastructure/SQLiteDungeonRunRepository.js';
import { SQLiteHuntStreakRepository } from '../infrastructure/SQLiteHuntStreakRepository.js';
import { SQLiteLeaderboardRepository } from '../infrastructure/SQLiteLeaderboardRepository.js';
import { SQLitePlayerProgressionRepository } from '../infrastructure/SQLitePlayerProgressionRepository.js';
import { GameCommandRunner } from './GameCommandRunner.js';
import { heroStyles } from './PlayerLooks.js';

const refuse = (code, message) => Object.assign(new Error(message), { code });

/**
 * A player's look and titles. Progress is read from what other services already
 * saved, so nothing is counted twice and what was done before titles existed
 * counts as well. An earned title is an achievement and is never taken back.
 */
export class HeroService {
  constructor({ repository, eventBus = null, commandRunner = null }) {
    const database = repository.db;
    this.repository = repository;
    this.styles = heroStyles(repository);
    this.commands = commandRunner || new GameCommandRunner({ repository });
    const progression = new SQLitePlayerProgressionRepository({ database });
    const activity = new SQLiteLeaderboardRepository({ database });
    const streaks = new SQLiteHuntStreakRepository({ database });
    const bestiary = new SQLiteBestiaryRepository({ database });
    const runs = new SQLiteDungeonRunRepository({ database });
    const duels = new SQLiteDuelRepository({ database });
    const goals = new SQLiteDailyGoalRepository({ database });
    this.counts = {
      level: (playerId) => progressionForExperience(progression.get(playerId).experience).level,
      hunts: (playerId) => activity.activityForPlayer(playerId).huntCount,
      streak: (playerId) => streaks.get(playerId).best,
      kinds: (playerId) => bestiary.kindsBeaten(playerId),
      dungeons: (playerId) => runs.clearedBy(playerId),
      duels: (playerId) => duels.recordFor(playerId).wins,
      dailyChests: (playerId) => goals.openedDailyChests(playerId),
    };
    eventBus?.subscribe?.((event) => this.#follow(event));
  }

  /** For the Profile only: every look and title with its goal. */
  view(playerId) {
    const count = this.#counter(playerId);
    const earned = this.#award(playerId, TITLES, count);
    return {
      looks: heroLooksFor(playerId).map(({ id, name, visualAssetId, goal }) => ({ id, name, visualAssetId, unlocked: goalMet(goal, count), goal: projectGoal(goal, count) })),
      titles: TITLES.map(({ id, name, goal, achievement }) => ({ id, name, earned: earned.has(achievement.id), goal: projectGoal(goal, count) })),
      titleNews: this.styles.of(playerId).titleNews,
    };
  }

  chooseLook(playerId, { lookId }, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'hero-look', { lookId }, () => {
      const look = heroLooksFor(playerId).find((entry) => entry.id === lookId);
      if (!look) throw refuse('invalid_look', 'Choose one of the looks on your Profile.');
      if (!goalMet(look.goal, this.#counter(playerId))) throw refuse('look_locked', `${look.name} is still locked. ${goalText(look.goal)}.`);
      this.styles.change(playerId, { lookId: look.id === 'first' ? null : look.id });
    });
  }

  /** `titleId` null takes the title off. Either way the player has seen their new titles. */
  wearTitle(playerId, { titleId = null }, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'hero-title', { titleId }, () => {
      const title = titleById(titleId);
      if (titleId !== null && !title) throw refuse('invalid_title', 'Choose one of your titles.');
      if (title && !this.#earned(playerId).has(title.achievement.id)) throw refuse('title_locked', `${title.name} is not yours yet. ${goalText(title.goal)}.`);
      this.styles.change(playerId, { titleId: title?.id || null, titleNews: [] });
    });
  }

  /** Repeating it changes nothing, so it needs no key. */
  markTitlesSeen(playerId) {
    if (this.styles.of(playerId).titleNews.length) this.styles.change(playerId, { titleNews: [] });
  }

  #command(playerId, idempotencyKey, action, payload, operation) {
    return this.commands.run({ playerId, idempotencyKey, action, payload }, () => {
      operation();
      const party = (this.repository.getPartyForPlayer(playerId)?.members || []).map((member) => member.playerId);
      return { playerIds: [...new Set([playerId, ...party])], events: [{ type: 'HeroChanged', playerId, silentStream: true }] };
    });
  }

  /** The command behind this fact is already saved, so trouble here must not look like its failure. */
  #follow(event) {
    const titles = TITLES.filter((title) => movesGoal(event, title.goal));
    if (!titles.length) return;
    try {
      for (const playerId of playersMoved(event)) this.#award(playerId, titles, this.#counter(playerId));
    } catch (error) {
      console.error('Titles could not follow an event:', error);
    }
  }

  /** Gives every title that is due, and returns the ids of all achievements the player has. */
  #award(playerId, titles, count) {
    const earned = this.#earned(playerId);
    const due = titles.filter((title) => !earned.has(title.achievement.id) && goalMet(title.goal, count));
    if (!due.length) return earned;
    this.repository.withTransaction(() => {
      for (const { achievement } of due) this.repository.unlockAchievement(playerId, achievement);
      this.styles.change(playerId, { titleNews: [...this.styles.of(playerId).titleNews, ...due].map((title) => title.id) });
    });
    for (const { achievement } of due) earned.add(achievement.id);
    return earned;
  }

  #earned(playerId) {
    return new Set(this.repository.listAchievements(playerId).map((achievement) => achievement.id));
  }

  /** Reads each count at most once, and only the ones asked for. */
  #counter(playerId) {
    const read = new Map();
    return (measure) => {
      if (!read.has(measure)) read.set(measure, this.counts[measure](playerId));
      return read.get(measure);
    };
  }
}
