/**
 * Exactly-once ledger. The key is claimed inside the command's own transaction, so
 * a crash or a failed rule leaves nothing behind and the same key can be retried.
 */
export class SQLiteGameCommandRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteGameCommandRepository requires a database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS game_commands (
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        idempotency_key TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (player_id, idempotency_key)
      );
    `);
  }

  /** Returns false when this exact command already committed. */
  claimInTransaction(playerId, key, fingerprint) {
    const existing = this.db.prepare('SELECT fingerprint FROM game_commands WHERE player_id = ? AND idempotency_key = ?').get(playerId, key);
    if (existing) {
      if (existing.fingerprint === fingerprint) return false;
      const error = new Error('That request key was already used for something else. Try again.');
      error.code = 'idempotency_key_reused';
      throw error;
    }
    this.db.prepare('INSERT INTO game_commands (player_id, idempotency_key, fingerprint) VALUES (?, ?, ?)').run(playerId, key, fingerprint);
    return true;
  }
}
