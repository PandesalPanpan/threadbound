import { AutoHuntService } from './application/AutoHuntService.js';
import { commandRoutes } from './command-routes.js';

export function installAutoHuntRoutes(app, { repository, autoHuntService = new AutoHuntService({ repository, huntService: app.locals.huntService }) }) {
  const routes = commandRoutes(app);
  app.locals.resumeService?.register((playerId) => autoHuntService.resumeItem(playerId));
  routes.get('/api/auto-hunt', (playerId) => autoHuntService.view(playerId));
  routes.command('/api/auto-hunt', 'AutoHuntChanged', (playerId, body, key) => autoHuntService.start(playerId, body, key));
  routes.command('/api/auto-hunt/stop', 'AutoHuntChanged', (playerId, body, key) => autoHuntService.stop(playerId, body, key));

  return {
    /** One sweep: advance every team that is due and tell its player. */
    advance() {
      for (const { playerId, entry } of autoHuntService.advance()) {
        if (entry) app.locals.realtimeHub?.broadcast({ type: 'stream_entry', entry });
        app.locals.realtimeHub?.broadcast({ type: 'state_changed', eventType: 'AutoHuntChanged' }, { playerIds: [playerId] });
      }
    },
  };
}
