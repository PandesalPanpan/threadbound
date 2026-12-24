import { ACTIVITY_LOCK_KINDS, assertActivityAllowed } from '../domain/ActivityLockPolicy.js';

/** Stores the single long activity (Dungeon run, later Auto-Hunt) a player is in. */
export class SQLiteActivityLockRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteActivityLockRepository requires a database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS player_activity_locks (
        player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_player_activity_locks_reference
        ON player_activity_locks(reference_id);
    `);
  }

  kindFor(playerId) {
    return this.db.prepare('SELECT kind FROM player_activity_locks WHERE player_id = ?').get(playerId)?.kind || null;
  }

  assertAllowed(playerId, activity) {
    assertActivityAllowed(this.kindFor(playerId), activity);
  }

  acquireInTransaction(playerId, { kind, referenceId, activity }) {
    if (!ACTIVITY_LOCK_KINDS.includes(kind)) throw new Error(`Unknown activity lock: ${kind}`);
    this.assertAllowed(playerId, activity);
    this.db.prepare('INSERT INTO player_activity_locks (player_id, kind, reference_id) VALUES (?, ?, ?)').run(playerId, kind, referenceId);
  }

  releaseInTransaction(referenceId) {
    this.db.prepare('DELETE FROM player_activity_locks WHERE reference_id = ?').run(referenceId);
  }
}
