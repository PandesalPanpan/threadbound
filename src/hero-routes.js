import { commandRoutes } from './command-routes.js';

/** Choosing a Hero's look and title. See docs/HERO_LOOKS_AND_TITLES.md. */
export function installHeroRoutes(app, { heroService, dashboard }) {
  const routes = commandRoutes(app);
  const command = (path, run) => routes.command(path, 'HeroChanged', (playerId, body, key) => ({ ...run(playerId, body, key), view: () => ({ dashboard: dashboard(playerId) }) }));
  routes.get('/api/hero', (playerId) => heroService.view(playerId));
  command('/api/hero/look', (playerId, body, key) => heroService.chooseLook(playerId, body, key));
  command('/api/hero/title', (playerId, body, key) => heroService.wearTitle(playerId, body, key));

  // A private note that repeats safely, so it needs no key and tells nobody.
  app.post('/api/hero/titles/seen', (request, response) => {
    const playerId = request.session?.threaded?.playerId;
    if (!playerId) return response.status(401).json({ error: 'identity_not_connected', message: 'Sign in to Threadbound first.' });
    heroService.markTitlesSeen(playerId);
    return response.json({ dashboard: { titleNews: [] } });
  });
}
