const NOT_FOUND = new Set(['run_not_found', 'fighter_not_found', 'offer_not_found', 'item_not_found', 'dungeon_not_found']);

function statusFor(error) {
  const code = String(error?.code || '');
  if (!code) return 500;
  if (NOT_FOUND.has(code)) return 404;
  if (code.startsWith('invalid_')) return 422;
  return 409;
}

/**
 * Shared HTTP edge for team and Dungeon run commands: session check, no caching,
 * plain errors, and one realtime notice per committed command. The notice names
 * the command, so the phone that sent it knows its reply already says everything,
 * and who acted, so nobody misses a friend's change while busy with their own.
 * It brings anyone else involved their new view when the command offers one.
 */
export function commandRoutes(app) {
  const guarded = (handler) => (request, response) => {
    const playerId = request.session?.threaded?.playerId;
    if (!playerId) {
      return response.status(401).json({ error: 'identity_not_connected', message: 'Sign in to Threadbound first.' });
    }
    response.setHeader('Cache-Control', 'no-store');
    try {
      return response.json(handler(playerId, request));
    } catch (error) {
      const status = statusFor(error);
      if (status === 500) console.error(error);
      return response.status(status).json({
        error: status === 500 ? 'internal_error' : error.code,
        message: status === 500 ? 'Something went wrong. Try again.' : error.message,
      });
    }
  };

  const announce = ({ repeated, entry, events, playerIds, viewFor = null }, eventType, actorId, command) => {
    if (repeated) return;
    if (entry) app.locals.realtimeHub?.broadcast({ type: 'stream_entry', entry });
    const partners = viewFor ? playerIds.filter((playerId) => playerId !== actorId) : [];
    const audience = playerIds.filter((playerId) => !partners.includes(playerId));
    app.locals.realtimeHub?.broadcast({ type: 'state_changed', eventType, command, by: actorId }, { playerIds: audience });
    for (const playerId of partners) {
      // Without a view the partner's phone asks for it, as it would after any other notice.
      let view;
      try { view = viewFor(playerId); } catch (error) { console.error('Partner view failed:', error); }
      app.locals.realtimeHub?.broadcast({ type: 'state_changed', eventType, command, by: actorId, view }, { playerIds: [playerId] });
    }
    // The command is already committed: a failed projection must not look like a failed command.
    for (const event of events) {
      try {
        app.locals.eventBus?.publish(event);
      } catch (error) {
        console.error('Command event projection failed:', error);
      }
    }
  };

  return {
    get: (path, handler) => app.get(path, guarded(handler)),
    command: (path, eventType, handler) => app.post(path, guarded((playerId, request) => {
      const key = request.get('Idempotency-Key');
      const outcome = handler(playerId, request.body || {}, key, request);
      announce(outcome, eventType, playerId, key);
      // A view given as a function is read last, so it includes what the events changed.
      return typeof outcome.view === 'function' ? outcome.view() : outcome.view;
    })),
  };
}
