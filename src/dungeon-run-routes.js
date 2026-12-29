import { DungeonRunService } from './application/DungeonRunService.js';
import { commandRoutes } from './command-routes.js';

export function installDungeonRunRoutes(app, { repository, dungeonRunService = new DungeonRunService({ repository }) }) {
  const routes = commandRoutes(app);
  app.locals.resumeService?.register((playerId) => dungeonRunService.resumeItem(playerId));
  routes.get('/api/dungeon-runs/active', (playerId) => dungeonRunService.active(playerId));
  routes.get('/api/dungeon-runs/preview/:dungeonId', (playerId, request) => dungeonRunService.preview(playerId, request.params.dungeonId));
  routes.get('/api/dungeon-runs/:id', (playerId, request) => dungeonRunService.get(playerId, request.params.id));
  routes.command('/api/dungeon-runs', 'DungeonRunChanged', (playerId, body, key) => dungeonRunService.start(playerId, body, key));
  for (const command of ['move', 'formation', 'ready', 'fight', 'card', 'buy', 'rest', 'event', 'potion', 'heal', 'continue', 'leave']) {
    routes.command(`/api/dungeon-runs/:id/${command}`, 'DungeonRunChanged', (playerId, body, key, request) => (
      dungeonRunService[command](playerId, request.params.id, body, key)
    ));
  }
}
