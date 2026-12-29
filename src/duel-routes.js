import { commandRoutes } from './command-routes.js';

/** Asking another player for a Duel. See docs/DUEL_SHARED_BATTLE.md. */
export function installDuelRoutes(app, { challenges, dashboard }) {
  const routes = commandRoutes(app);
  const command = (path, eventType, run) => routes.command(path, eventType, (playerId, body, key, request) => {
    const outcome = run(playerId, request.params.id, key, body);
    return { ...outcome, view: () => ({ ...outcome.view, dashboard: dashboard(playerId) }) };
  });
  command('/api/duel-challenges', 'DuelAsked', (playerId, _id, key, body) => challenges.send(playerId, body, key));
  command('/api/duel-challenges/:id/accept', 'DuelAnswered', (playerId, id, key) => challenges.accept(playerId, id, key));
  command('/api/duel-challenges/:id/decline', 'DuelAnswered', (playerId, id, key) => challenges.decline(playerId, id, key));
  command('/api/duel-challenges/:id/cancel', 'DuelAsked', (playerId, id, key) => challenges.cancel(playerId, id, key));

  // A private note that repeats safely, so it needs no key and tells nobody.
  app.post('/api/duel-challenges/:id/seen', (request, response) => {
    const playerId = request.session?.threaded?.playerId;
    if (!playerId) return response.status(401).json({ error: 'identity_not_connected', message: 'Sign in to Threadbound first.' });
    challenges.markSeen(playerId, request.params.id);
    return response.status(204).end();
  });
}
