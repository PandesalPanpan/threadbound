const read = (row) => (row ? {
  id: row.id,
  challengerId: row.challenger_id,
  opponentId: row.opponent_id,
  state: row.state,
  expiresAt: row.expires_at,
  answeredAt: row.answered_at,
  duelId: row.duel_id,
} : null);

/**
 * Challenges between players. A challenge waits until its opponent accepts or
 * declines, its challenger takes it back, or its time is up. An accepted one keeps
 * the Duel it led to until the challenger has seen how it went.
 */
export class SQLiteDuelChallengeRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteDuelChallengeRepository requires the shared database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS duel_challenges (
        id TEXT PRIMARY KEY,
        challenger_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        opponent_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        state TEXT NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting', 'fought', 'refused')),
        expires_at TEXT NOT NULL,
        answered_at TEXT,
        duel_id TEXT,
        CHECK(challenger_id <> opponent_id)
      ) WITHOUT ROWID;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_duel_challenges_pair ON duel_challenges(challenger_id, opponent_id) WHERE state = 'waiting';
      CREATE INDEX IF NOT EXISTS idx_duel_challenges_opponent ON duel_challenges(opponent_id, state);
    `);
    // Read with every dashboard, so they are prepared once.
    this.selectSent = this.db.prepare("SELECT * FROM duel_challenges WHERE challenger_id = ? AND state <> 'refused' ORDER BY expires_at DESC");
    this.selectReceived = this.db.prepare("SELECT * FROM duel_challenges WHERE opponent_id = ? AND state = 'waiting' AND expires_at > ? ORDER BY expires_at DESC");
  }

  get(id) {
    return read(this.db.prepare('SELECT * FROM duel_challenges WHERE id = ?').get(String(id || '')));
  }

  /** What this player asked: still waiting, and Duels they have not seen yet. */
  sent(playerId, now) {
    return this.selectSent.all(playerId).map(read).filter((challenge) => challenge.state === 'fought' || challenge.expiresAt > now);
  }

  received(playerId, now) {
    return this.selectReceived.all(playerId, now).map(read);
  }

  waitingBetween(challengerId, opponentId, now) {
    return read(this.db.prepare("SELECT * FROM duel_challenges WHERE challenger_id = ? AND opponent_id = ? AND state = 'waiting' AND expires_at > ?").get(challengerId, opponentId, now));
  }

  refusedAt(challengerId, opponentId) {
    return this.db.prepare("SELECT MAX(answered_at) AS at FROM duel_challenges WHERE challenger_id = ? AND opponent_id = ? AND state = 'refused'").get(challengerId, opponentId).at;
  }

  add({ id, challengerId, opponentId, expiresAt }) {
    this.db.prepare('INSERT INTO duel_challenges (id, challenger_id, opponent_id, expires_at) VALUES (?, ?, ?, ?)').run(id, challengerId, opponentId, expiresAt);
  }

  /** True for the one answer that counts. */
  answer(id, state, answeredAt, duelId = null) {
    return this.db.prepare("UPDATE duel_challenges SET state = ?, answered_at = ?, duel_id = ? WHERE id = ? AND state = 'waiting'").run(state, answeredAt, duelId, id).changes === 1;
  }

  remove(id) {
    this.db.prepare('DELETE FROM duel_challenges WHERE id = ?').run(id);
  }

  /** The Duel itself is kept by the Duel repository; only the reminder goes. */
  markSeen(challengerId, id) {
    this.db.prepare("DELETE FROM duel_challenges WHERE id = ? AND challenger_id = ? AND state = 'fought'").run(id, challengerId);
  }

  /** Drops what no longer matters to anyone. */
  tidy({ now, refusedBefore, foughtBefore }) {
    this.db.prepare(`
      DELETE FROM duel_challenges WHERE (state = 'waiting' AND expires_at <= ?)
        OR (state = 'refused' AND answered_at <= ?) OR (state = 'fought' AND answered_at <= ?)
    `).run(now, refusedBefore, foughtBefore);
  }
}
