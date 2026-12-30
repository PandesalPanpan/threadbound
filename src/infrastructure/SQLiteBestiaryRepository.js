/** How often each player has beaten each kind of enemy. A projection for the Codex, never a rule. */
export class SQLiteBestiaryRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteBestiaryRepository requires a database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS player_bestiary (
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        enemy_id TEXT NOT NULL,
        defeated INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (player_id, enemy_id)
      ) WITHOUT ROWID;
    `);
  }

  record(playerId, enemyId) {
    this.db.prepare(`
      INSERT INTO player_bestiary (player_id, enemy_id, defeated) VALUES (?, ?, 1)
      ON CONFLICT(player_id, enemy_id) DO UPDATE SET defeated = defeated + 1
    `).run(playerId, enemyId);
  }

  /** How many different enemies this player has beaten. A golden one is the same enemy. */
  kindsBeaten(playerId) {
    return Number(this.db.prepare("SELECT COUNT(*) AS kinds FROM player_bestiary WHERE player_id = ? AND enemy_id NOT LIKE 'rare:%'").get(playerId).kinds);
  }

  forPlayer(playerId) {
    return new Map(this.db.prepare('SELECT enemy_id, defeated FROM player_bestiary WHERE player_id = ?').all(playerId)
      .map((row) => [row.enemy_id, Number(row.defeated)]));
  }
}
