/** One row per player and day they opened the game: the only way to see whether players come back. */
export class SQLiteVisitRepository {
  constructor({ database } = {}) {
    if (!database) throw new Error('SQLiteVisitRepository requires the shared database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS player_visits (
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        first_at TEXT NOT NULL,
        last_at TEXT NOT NULL,
        PRIMARY KEY (player_id, day)
      ) WITHOUT ROWID;
    `);
    this.write = this.db.prepare(`
      INSERT INTO player_visits (player_id, day, first_at, last_at) VALUES (?1, substr(?2, 1, 10), ?2, ?2)
      ON CONFLICT(player_id, day) DO UPDATE SET last_at = excluded.last_at
    `);
  }

  record(playerId, at) {
    this.write.run(playerId, at.toISOString());
  }

  /** Every visit day, oldest first. */
  all() {
    return this.db.prepare('SELECT player_id AS playerId, day, first_at AS firstAt, last_at AS lastAt FROM player_visits ORDER BY player_id, day').all();
  }
}
