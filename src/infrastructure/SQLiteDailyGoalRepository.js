const mapChest = (row) => (row ? {
  kind: row.kind,
  period: row.period,
  areaNumber: Number(row.area_number),
  openedAt: row.opened_at,
  contents: row.contents_json ? JSON.parse(row.contents_json) : null,
} : null);

/**
 * Today's goals, one row per player, and every chest they earned. The primary key
 * makes a chest earnable once, and `openChest` lets exactly one tap have it.
 */
export class SQLiteDailyGoalRepository {
  constructor({ database } = {}) {
    if (!database) throw new Error('SQLiteDailyGoalRepository requires the shared database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS player_daily_goals (
        player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        area_number INTEGER NOT NULL,
        goals_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS player_goal_chests (
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK(kind IN ('daily', 'weekly')),
        period TEXT NOT NULL,
        area_number INTEGER NOT NULL,
        opened_at TEXT,
        contents_json TEXT,
        PRIMARY KEY (player_id, kind, period)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS idx_player_goal_chests_waiting ON player_goal_chests(player_id, period) WHERE opened_at IS NULL;
    `);
    // Read with every dashboard, so they are prepared once.
    this.selectDay = this.db.prepare('SELECT day, area_number, goals_json FROM player_daily_goals WHERE player_id = ?');
    this.selectWaiting = this.db.prepare('SELECT * FROM player_goal_chests WHERE player_id = ? AND opened_at IS NULL ORDER BY period LIMIT 8');
    this.countDaily = this.db.prepare("SELECT COUNT(*) AS days FROM player_goal_chests WHERE player_id = ? AND kind = 'daily' AND period BETWEEN ? AND ?");
  }

  /** The goals saved last, which may be from an earlier day. */
  get(playerId) {
    const row = this.selectDay.get(playerId);
    return row ? { day: row.day, areaNumber: Number(row.area_number), goals: JSON.parse(row.goals_json) } : null;
  }

  /** Who opened the game on this day or later. Reads the whole table, so it is not for a tap. */
  playersSince(day, limit) {
    return this.db.prepare('SELECT player_id FROM player_daily_goals WHERE day >= ? ORDER BY day DESC, player_id LIMIT ?').all(day, limit).map((row) => row.player_id);
  }

  save(playerId, { day, areaNumber, goals }) {
    this.db.prepare(`
      INSERT INTO player_daily_goals (player_id, day, area_number, goals_json) VALUES (?, ?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET day = excluded.day, area_number = excluded.area_number, goals_json = excluded.goals_json
    `).run(playerId, day, areaNumber, JSON.stringify(goals));
  }

  earnChest(playerId, { kind, period, areaNumber }) {
    this.db.prepare('INSERT OR IGNORE INTO player_goal_chests (player_id, kind, period, area_number) VALUES (?, ?, ?, ?)').run(playerId, kind, period, areaNumber);
  }

  chest(playerId, kind, period) {
    return mapChest(this.db.prepare('SELECT * FROM player_goal_chests WHERE player_id = ? AND kind = ? AND period = ?').get(playerId, kind, period));
  }

  waitingChests(playerId) {
    return this.selectWaiting.all(playerId).map(mapChest);
  }

  /** Days with a Daily Chest from one day through another. */
  finishedDays(playerId, from, through) {
    return Number(this.countDaily.get(playerId, from, through).days);
  }

  /** Daily Chests opened so far. */
  openedDailyChests(playerId) {
    return Number(this.db.prepare("SELECT COUNT(*) AS chests FROM player_goal_chests WHERE player_id = ? AND kind = 'daily' AND opened_at IS NOT NULL").get(playerId).chests);
  }

  /** True for the one caller that opened it. */
  openChest(playerId, { kind, period }, openedAt, contents) {
    return this.db.prepare(`
      UPDATE player_goal_chests SET opened_at = ?, contents_json = ?
      WHERE player_id = ? AND kind = ? AND period = ? AND opened_at IS NULL
    `).run(openedAt, JSON.stringify(contents), playerId, kind, period).changes === 1;
  }
}
