export class SQLiteHuntStreakRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteHuntStreakRepository requires a database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS hunt_streaks (
        player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        current INTEGER NOT NULL DEFAULT 0,
        best INTEGER NOT NULL DEFAULT 0
      );
    `);
  }

  get(playerId) {
    const row = this.db.prepare('SELECT current, best FROM hunt_streaks WHERE player_id = ?').get(playerId);
    return { current: Number(row?.current || 0), best: Number(row?.best || 0) };
  }

  /** Saves the streak inside the caller's transaction and keeps the best one. */
  saveInTransaction(playerId, current) {
    this.db.prepare(`
      INSERT INTO hunt_streaks (player_id, current, best) VALUES (?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET current = excluded.current, best = MAX(best, excluded.current)
    `).run(playerId, current, current);
    return this.get(playerId);
  }
}
