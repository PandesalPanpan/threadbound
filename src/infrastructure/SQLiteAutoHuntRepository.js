const row = (saved) => (saved ? {
  id: saved.id,
  playerId: saved.player_id,
  status: saved.status,
  startedAt: saved.started_at,
  endsAt: saved.ends_at,
  nextStepAt: saved.next_step_at,
  settings: JSON.parse(saved.settings_json),
  totals: JSON.parse(saved.totals_json),
  stopReason: saved.stop_reason,
} : null);

/** One saved Auto-Hunt per row. The server advances it, whether or not the player is online. */
export class SQLiteAutoHuntRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteAutoHuntRepository requires a database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS auto_hunts (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('hunting', 'resting', 'finished')),
        started_at TEXT NOT NULL,
        ends_at TEXT NOT NULL,
        next_step_at TEXT NOT NULL,
        settings_json TEXT NOT NULL,
        totals_json TEXT NOT NULL,
        stop_reason TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_auto_hunts_one_open
        ON auto_hunts(player_id) WHERE status <> 'finished';
      CREATE INDEX IF NOT EXISTS idx_auto_hunts_due ON auto_hunts(status, next_step_at);
    `);
  }

  latest(playerId) {
    return row(this.db.prepare('SELECT * FROM auto_hunts WHERE player_id = ? ORDER BY started_at DESC, rowid DESC LIMIT 1').get(playerId));
  }

  due(now) {
    return this.db.prepare("SELECT * FROM auto_hunts WHERE status <> 'finished' AND next_step_at <= ? ORDER BY next_step_at").all(now).map(row);
  }

  create({ id, playerId, startedAt, endsAt, nextStepAt = startedAt, settings, totals }) {
    this.db.prepare(`INSERT INTO auto_hunts (id, player_id, status, started_at, ends_at, next_step_at, settings_json, totals_json)
      VALUES (?, ?, 'hunting', ?, ?, ?, ?, ?)`).run(id, playerId, startedAt, endsAt, nextStepAt, JSON.stringify(settings), JSON.stringify(totals));
  }

  save({ id, status, nextStepAt, totals, stopReason = null }) {
    this.db.prepare("UPDATE auto_hunts SET status = ?, next_step_at = ?, totals_json = ?, stop_reason = ? WHERE id = ? AND status <> 'finished'")
      .run(status, nextStepAt, JSON.stringify(totals), stopReason, id);
  }
}
