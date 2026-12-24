/**
 * Lists a player's unfinished activities. Each feature registers a provider that
 * reads its own authoritative state, so this service holds no activity rules.
 *
 * A provider takes a player id and returns one item, a list, or null:
 * { kind, id, title, detail, expiresAt|null }
 */
export class ResumeService {
  #providers = [];

  register(provider) {
    if (typeof provider !== 'function') throw new Error('A resume provider must be a function.');
    this.#providers.push(provider);
  }

  list(playerId) {
    return this.#providers.flatMap((provider) => {
      try {
        return [provider(playerId) ?? []].flat();
      } catch (error) {
        // One broken activity must not hide the others.
        console.error('Resume provider failed:', error);
        return [];
      }
    }).map(({ kind, id, title, detail, expiresAt = null }) => ({ kind, id, title, detail, expiresAt }));
  }
}
