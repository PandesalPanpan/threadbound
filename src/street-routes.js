import { StreetService } from './application/StreetService.js';
import { playerVisualAssetId } from './application/GameService.js';
import { progressionForExperience } from './domain/LevelProgressionPolicy.js';
import { SQLiteAreaRepository } from './infrastructure/SQLiteAreaRepository.js';
import { SQLiteEquipmentRepository } from './infrastructure/SQLiteEquipmentRepository.js';
import { SQLitePlayerProgressionRepository } from './infrastructure/SQLitePlayerProgressionRepository.js';

const STATUS = Object.freeze({ invalid_spot: 422, walking_too_fast: 429, player_not_here: 404 });

/** Other players in the street of your Area. See docs/WORLD.md. */
export function installStreetRoutes(app, { repository, ...options }) {
  const areas = new SQLiteAreaRepository({ database: repository.db });
  const equipment = new SQLiteEquipmentRepository({ database: repository.db });
  const progression = new SQLitePlayerProgressionRepository({ database: repository.db });
  const { realtimeHub, eventBus } = app.locals;

  const describe = (playerId) => {
    const player = repository.getPlayer(playerId);
    return player && { name: player.displayName, level: progressionForExperience(progression.get(playerId).experience).level, visualAssetId: playerVisualAssetId(playerId) };
  };
  const street = new StreetService({
    describe,
    areaOf: (playerId) => areas.get(playerId).currentAreaNumber,
    partyOf: (playerId) => (repository.getPartyForPlayer(playerId)?.members || []).map((member) => member.playerId),
    send: (message, playerIds) => realtimeHub.broadcast(message, { playerIds }),
    ...options,
  });
  realtimeHub.watchConnections(street);
  eventBus.subscribe((event) => { if (event.type === 'AreaTraveled') street.travelled(event.playerId); });

  const answer = (handler) => (request, response) => {
    const playerId = request.session?.threaded?.playerId;
    if (!playerId) return response.status(401).json({ error: 'identity_not_connected', message: 'Sign in to Threadbound first.' });
    response.setHeader('Cache-Control', 'no-store');
    try {
      return handler(playerId, request, response);
    } catch (error) {
      const status = STATUS[error.code];
      if (!status) throw error;
      return response.status(status).json({ error: error.code, message: error.message });
    }
  };

  app.post('/api/street/walk', answer((playerId, request, response) => {
    street.walk(playerId, request.body?.x);
    return response.status(204).end();
  }));

  // What someone wears is asked for only when a player taps them, so it is always what they wear now.
  app.get('/api/street/:playerId', answer((playerId, request, response) => {
    const otherId = request.params.playerId;
    const looks = street.together(playerId, otherId) ? describe(otherId) : null;
    if (!looks) throw Object.assign(new Error('They just left.'), { code: 'player_not_here' });
    const worn = Object.values(equipment.getLoadout(otherId)).filter(Boolean);
    return response.json({ player: { id: otherId, ...looks, equipment: worn.map(({ definitionId, name, slot, rarity, visualAssetId }) => ({ definitionId, name, slot, rarity, visualAssetId })) } });
  }));

  return street;
}
