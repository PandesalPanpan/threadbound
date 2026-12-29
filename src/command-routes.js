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
 * plain errors, and one realtime notice per committed command.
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

  const announce = ({ repeated, entry, events, playerIds }, eventType) => {
    if (repeated) return;
    if (entry) app.locals.realtimeHub?.broadcast({ type: 'stream_entry', entry });
    app.locals.realtimeHub?.broadcast({ type: 'state_changed', eventType }, { playerIds });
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
      const outcome = handler(playerId, request.body || {}, request.get('Idempotency-Key'), request);
      announce(outcome, eventType);
      // A view given as a function is read last, so it includes what the events changed.
      return typeof outcome.view === 'function' ? outcome.view() : outcome.view;
    })),
  };
}
