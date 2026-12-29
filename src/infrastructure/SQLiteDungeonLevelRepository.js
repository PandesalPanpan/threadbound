/** The best level of each Dungeon a player has beaten. Callers own transactions. */
export class SQLiteDungeonLevelRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteDungeonLevelRepository requires a database.');
    this.db = database;
    const hasTable = (name) => Boolean(database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
    if (!hasTable('player_dungeon_levels')) {
      database.exec(`
        CREATE TABLE player_dungeon_levels (
          player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
          dungeon_id TEXT NOT NULL,
          best_level INTEGER NOT NULL,
          PRIMARY KEY (player_id, dungeon_id)
        ) WITHOUT ROWID;
      `);
      // Whoever beat a Dungeon before levels existed has beaten level 1. Read once, when the table is new.
      if (hasTable('branching_runs')) {
        database.exec(`
          INSERT INTO player_dungeon_levels (player_id, dungeon_id, best_level)
          SELECT DISTINCT p.player_id, r.dungeon_id, 1 FROM branching_runs r JOIN branching_run_players p ON p.run_id = r.id WHERE r.status = 'won';
        `);
      }
    }
    // Read with every dashboard, so it is prepared once.
    this.selectAll = database.prepare('SELECT dungeon_id, best_level FROM player_dungeon_levels WHERE player_id = ?');
    this.selectOne = database.prepare('SELECT best_level FROM player_dungeon_levels WHERE player_id = ? AND dungeon_id = ?');
    this.raise = database.prepare(`
      INSERT INTO player_dungeon_levels (player_id, dungeon_id, best_level) VALUES (?, ?, ?)
      ON CONFLICT(player_id, dungeon_id) DO UPDATE SET best_level = excluded.best_level WHERE excluded.best_level > best_level
    `);
  }

  /** { [dungeonId]: bestLevel }, at most one entry per Dungeon. */
  all(playerId) {
    return Object.fromEntries(this.selectAll.all(playerId).map((row) => [row.dungeon_id, Number(row.best_level)]));
  }

  best(playerId, dungeonId) {
    return Number(this.selectOne.get(playerId, dungeonId)?.best_level || 0);
  }

  /** True when this is a new best. */
  recordInTransaction(playerId, dungeonId, level) {
    return this.raise.run(playerId, dungeonId, level).changes === 1;
  }
}
