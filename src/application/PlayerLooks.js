import { playerVisualAssetId } from './GameService.js';
import { progressionForExperience } from '../domain/LevelProgressionPolicy.js';
import { SQLitePlayerProgressionRepository } from '../infrastructure/SQLitePlayerProgressionRepository.js';

/** What other players see of someone at a glance: name, level, and Hero. */
export function playerLooks({ repository, progressionRepository = new SQLitePlayerProgressionRepository({ database: repository.db }) }) {
  return (playerId) => {
    const player = repository.getPlayer(playerId);
    return player && { name: player.displayName, level: progressionForExperience(progressionRepository.get(playerId).experience).level, visualAssetId: playerVisualAssetId(playerId) };
  };
}
