/**
 * Branching Dungeon runs. Separate from the older `dungeon_runs` table, so saved
 * runs from before this mode keep loading unchanged. Callers own transactions.
 */
export class SQLiteDungeonRunRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteDungeonRunRepository requires a database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS branching_runs (
        id TEXT PRIMARY KEY,
        dungeon_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('active', 'won', 'left', 'lost')),
        version INTEGER NOT NULL,
        state_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS branching_run_players (
        run_id TEXT NOT NULL REFERENCES branching_runs(id) ON DELETE CASCADE,
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        PRIMARY KEY (run_id, player_id)
      );
      CREATE INDEX IF NOT EXISTS idx_branching_run_players_player ON branching_run_players(player_id);
      CREATE TABLE IF NOT EXISTS branching_run_battles (
        run_id TEXT PRIMARY KEY REFERENCES branching_runs(id) ON DELETE CASCADE,
        battle_id TEXT NOT NULL,
        replay_json TEXT NOT NULL
      );
    `);
  }

  /** Null unless the player takes part, so a run id never leaks another run. */
  getForPlayer(runId, playerId) {
    return this.#decode(this.db.prepare(`
      SELECT r.* FROM branching_runs r JOIN branching_run_players p ON p.run_id = r.id
      WHERE r.id = ? AND p.player_id = ?
    `).get(String(runId || ''), playerId));
  }

  getActiveForPlayer(playerId) {
    return this.#decode(this.db.prepare(`
      SELECT r.* FROM branching_runs r JOIN branching_run_players p ON p.run_id = r.id
      WHERE p.player_id = ? AND r.status = 'active' LIMIT 1
    `).get(playerId));
  }

  /** Every Dungeon a player has cleared, also the ones from before runs had branches. */
  clearedBy(playerId) {
    return Number(this.db.prepare(`
      SELECT (SELECT COUNT(*) FROM branching_run_players p JOIN branching_runs r ON r.id = p.run_id WHERE p.player_id = ?1 AND r.status = 'won')
        + (SELECT COUNT(*) FROM dungeon_run_participants p JOIN dungeon_runs r ON r.id = p.run_id WHERE p.player_id = ?1 AND r.phase = 'complete') AS cleared
    `).get(playerId).cleared);
  }

  /** Whether this player ever went into a Dungeon, however it ended. */
  hasEntered(playerId) {
    return Boolean(this.db.prepare('SELECT 1 FROM branching_run_players WHERE player_id = ?1 UNION ALL SELECT 1 FROM dungeon_run_participants WHERE player_id = ?1 LIMIT 1').get(playerId));
  }

  create(state, now) {
    this.db.prepare(`
      INSERT INTO branching_runs (id, dungeon_id, status, version, state_json, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, ?, ?)
    `).run(state.id, state.dungeonId, state.status, JSON.stringify(state), now, now);
    const addPlayer = this.db.prepare('INSERT INTO branching_run_players (run_id, player_id) VALUES (?, ?)');
    for (const player of state.players) addPlayer.run(state.id, player.playerId);
  }

  save(state, expectedVersion, now) {
    const saved = this.db.prepare(`
      UPDATE branching_runs SET status = ?, version = version + 1, state_json = ?, updated_at = ?
      WHERE id = ? AND version = ?
    `).run(state.status, JSON.stringify(state), now, state.id, expectedVersion);
    if (saved.changes !== 1) {
      const error = new Error('The run changed. Here is the latest.');
      error.code = 'stale_run';
      throw error;
    }
  }

  /** Only the latest fight is ever shown, so each run stores one replay. */
  saveBattle(runId, battleId, replay) {
    this.db.prepare(`
      INSERT INTO branching_run_battles (run_id, battle_id, replay_json) VALUES (?, ?, ?)
      ON CONFLICT(run_id) DO UPDATE SET battle_id = excluded.battle_id, replay_json = excluded.replay_json
    `).run(runId, battleId, JSON.stringify(replay));
  }

  getReplay(runId) {
    const row = this.db.prepare('SELECT replay_json FROM branching_run_battles WHERE run_id = ?').get(runId);
    return row ? JSON.parse(row.replay_json) : null;
  }

  spendPotion(playerId, potionId) {
    return this.db.prepare(`
      UPDATE player_consumables SET quantity = quantity - 1 WHERE player_id = ? AND consumable_id = ? AND quantity > 0
    `).run(playerId, potionId).changes === 1;
  }

  releaseParty(partyId) {
    this.db.prepare("UPDATE parties SET status = 'forming' WHERE id = ?").run(partyId);
    this.db.prepare(`
      UPDATE party_members SET ready = (player_id = (SELECT leader_player_id FROM parties WHERE id = ?)) WHERE party_id = ?
    `).run(partyId, partyId);
  }

  #decode(row) {
    return row ? { version: row.version, state: JSON.parse(row.state_json) } : null;
  }
}
