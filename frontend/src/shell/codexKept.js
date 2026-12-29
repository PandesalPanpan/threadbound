import { readSnapshot } from './snapshot.js';

/** The Codex as last seen on this phone, for the player whose screen is kept here. Like the snapshot, a picture and never a source. */
const KEY = 'threadbound.codex';

export function readCodex(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY) || 'null');
    return saved?.result?.entries && saved.playerId === readSnapshot(storage)?.dashboard.character.id ? saved.result : null;
  } catch { return null; }
}

export function writeCodex(result, storage = globalThis.localStorage) {
  const playerId = readSnapshot(storage)?.dashboard.character.id;
  if (!playerId || !result?.entries) return false;
  try { storage.setItem(KEY, JSON.stringify({ playerId, result })); return true; } catch { return false; }
}
