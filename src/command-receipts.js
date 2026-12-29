import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * A command's reply carries the chat entries that command wrote, so the player
 * sees the result after one round trip. Everyone else still gets them live.
 */
export function createCommandReceipts() {
  const open = new AsyncLocalStorage();
  return {
    collect(entry) { if (entry) open.getStore()?.push(entry); },
    middleware(request, response, next) {
      // A keyed command must answer a repeat with exactly its first reply, so that reply is left alone.
      if (request.method !== 'POST' || request.get('Idempotency-Key')) return next();
      const entries = [];
      const json = response.json.bind(response);
      response.json = (body) => json(
        entries.length && response.statusCode < 400 && body && typeof body === 'object' && !Array.isArray(body)
          ? { ...body, entries }
          : body,
      );
      return open.run(entries, next);
    },
  };
}
