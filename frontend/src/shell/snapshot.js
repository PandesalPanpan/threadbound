/**
 * The game as it was when last seen on this phone, so it can be drawn before the
 * server answers. It is a picture, never a source: the first answer replaces it,
 * and signing in or out throws it away.
 */
const KEY = 'threadbound.snapshot';
const VERSION = 1;
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const ENTRIES = 8;
const MAX_LENGTH = 900_000;

export function readSnapshot(storage = globalThis.localStorage, now = Date.now()) {
  try {
    const saved = JSON.parse(storage.getItem(KEY) || 'null');
    if (saved?.version !== VERSION || !saved.dashboard?.character?.id || !(now - saved.at < MAX_AGE_MS)) return null;
    return saved;
  } catch { return null; }
}

export function writeSnapshot({ dashboard, entries = [], areas, quests, shop }, storage = globalThis.localStorage, now = Date.now()) {
  if (!dashboard?.character?.id) return false;
  try {
    for (let count = ENTRIES; count >= 0; count = count > 1 ? Math.floor(count / 2) : count - 1) {
      const text = JSON.stringify({ version: VERSION, at: now, dashboard, entries: count ? entries.slice(-count) : [], areas, quests, shop });
      if (text.length <= MAX_LENGTH) { storage.setItem(KEY, text); return true; }
    }
  } catch { /* A full or blocked store only costs the head start. */ }
  return false;
}

/**
 * Threaded sends a player straight to /game?player=<id>. On a shared phone the kept
 * screen may be someone else's, so it only stays when it belongs to the same player.
 */
export function keepSnapshotFor(playerId, storage = globalThis.localStorage) {
  if (playerId && readSnapshot(storage)?.dashboard.character.id !== playerId) clearSnapshot(storage);
}

export function clearSnapshot(storage = globalThis.localStorage) {
  try { storage.removeItem(KEY); storage.removeItem('threadbound.codex'); } catch { /* Nothing was kept. */ }
}
