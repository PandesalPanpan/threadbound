import { heroVisualAssetId } from '../content/HeroLookCatalog.js';
import { titleById } from '../content/TitleCatalog.js';
import { progressionForExperience } from '../domain/LevelProgressionPolicy.js';
import { SQLiteHeroStyleRepository } from '../infrastructure/SQLiteHeroStyleRepository.js';
import { SQLitePlayerProgressionRepository } from '../infrastructure/SQLitePlayerProgressionRepository.js';

const MOST_KEPT = 2000;

/**
 * The one place that knows how a Hero looks and which title they wear. Every
 * screen, fight and street asks here. Answers are kept in memory, because one
 * server process owns the save and every change goes through `change`.
 */
class HeroStyles {
  constructor(database) {
    this.styles = new SQLiteHeroStyleRepository({ database });
    this.kept = new Map();
  }

  of(playerId) {
    const known = this.kept.get(playerId);
    if (known) return known;
    const { lookId, titleId, titleNews } = this.styles.get(playerId);
    const style = Object.freeze({
      lookId,
      titleId,
      visualAssetId: heroVisualAssetId(playerId, lookId),
      title: titleById(titleId)?.name || null,
      titleNews: Object.freeze(titleNews.map(titleById).filter(Boolean).map(({ id, name }) => Object.freeze({ id, name }))),
    });
    if (this.kept.size >= MOST_KEPT) this.kept.clear();
    this.kept.set(playerId, style);
    return style;
  }

  visualAssetId(playerId) {
    return this.of(playerId).visualAssetId;
  }

  /** Dresses the Heroes in a saved team as they look now. */
  dress(fighters) {
    return fighters.map((fighter) => (fighter.kind === 'hero' ? { ...fighter, visualAssetId: this.visualAssetId(fighter.id) } : fighter));
  }

  change(playerId, change) {
    this.styles.save(playerId, { ...this.styles.get(playerId), ...change });
    // Read again when somebody asks, so a change that is rolled back leaves nothing behind.
    this.kept.delete(playerId);
  }
}

const byDatabase = new WeakMap();

/** Shared by everything that uses the same save. */
export function heroStyles({ db }) {
  if (!byDatabase.has(db)) byDatabase.set(db, new HeroStyles(db));
  return byDatabase.get(db);
}

/** What other players see of someone at a glance: name, level, title, and Hero. */
export function playerLooks({ repository, progressionRepository = new SQLitePlayerProgressionRepository({ database: repository.db }) }) {
  const styles = heroStyles(repository);
  return (playerId) => {
    const player = repository.getPlayer(playerId);
    if (!player) return player;
    const { visualAssetId, title } = styles.of(playerId);
    return { name: player.displayName, level: progressionForExperience(progressionRepository.get(playerId).experience).level, visualAssetId, ...(title ? { title } : {}) };
  };
}
