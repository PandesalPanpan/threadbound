const mapRaid = (row) => (row ? {
  id: Number(row.id),
  bossId: row.boss_id,
  maxHp: Number(row.max_hp),
  hp: Number(row.hp),
  typicalHit: Number(row.typical_hit),
  arrivedAt: row.arrived_at,
  leavesAt: row.leaves_at,
  endedAt: row.ended_at,
} : null);

const mapHelper = (row) => (row ? {
  raidId: Number(row.raid_id),
  playerId: row.player_id,
  damage: Number(row.damage),
  best: Number(row.best),
  attacks: Number(row.attacks),
  day: row.day,
  attacksToday: Number(row.attacks_today),
  areaNumber: Number(row.area_number),
  openedAt: row.opened_at,
  contents: row.contents_json ? JSON.parse(row.contents_json) : null,
} : null);

/**
 * The bosses, one row each, and what every player did to them. A player's row is
 * also their chest: it can be opened once the boss is gone, and only once.
 */
export class SQLiteRaidRepository {
  constructor({ database } = {}) {
    if (!database) throw new Error('SQLiteRaidRepository requires the shared database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS raid_bosses (
        id INTEGER PRIMARY KEY,
        boss_id TEXT NOT NULL,
        max_hp INTEGER NOT NULL,
        hp INTEGER NOT NULL CHECK(hp BETWEEN 0 AND max_hp),
        typical_hit INTEGER NOT NULL,
        arrived_at TEXT NOT NULL,
        leaves_at TEXT,
        ended_at TEXT
      );
      CREATE TABLE IF NOT EXISTS raid_helpers (
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        raid_id INTEGER NOT NULL REFERENCES raid_bosses(id) ON DELETE CASCADE,
        damage INTEGER NOT NULL,
        best INTEGER NOT NULL,
        attacks INTEGER NOT NULL,
        day TEXT NOT NULL,
        attacks_today INTEGER NOT NULL,
        area_number INTEGER NOT NULL,
        opened_at TEXT,
        contents_json TEXT,
        PRIMARY KEY (player_id, raid_id)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS idx_raid_helpers_top ON raid_helpers(raid_id, damage DESC);
      CREATE INDEX IF NOT EXISTS idx_raid_helpers_unopened ON raid_helpers(player_id, raid_id) WHERE opened_at IS NULL;
      CREATE TABLE IF NOT EXISTS raid_last_attacks (
        player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        command_key TEXT NOT NULL,
        attack_json TEXT NOT NULL
      );
    `);
    // The first two are read with every dashboard or attack, so they are prepared once.
    this.selectLatest = this.db.prepare('SELECT * FROM raid_bosses ORDER BY id DESC LIMIT 1');
    this.selectSummary = this.db.prepare(`
      SELECT raid.*, helper.day, helper.attacks_today, (
        SELECT COUNT(*) FROM raid_helpers AS own JOIN raid_bosses AS past ON past.id = own.raid_id
        WHERE own.player_id = ?1 AND own.opened_at IS NULL AND past.ended_at IS NOT NULL
      ) AS chests
      FROM raid_bosses AS raid LEFT JOIN raid_helpers AS helper ON helper.raid_id = raid.id AND helper.player_id = ?1
      ORDER BY raid.id DESC LIMIT 1
    `);
  }

  latest() {
    return mapRaid(this.selectLatest.get());
  }

  /** The boss, this player's attacks, and how many chests wait for them, in one read. */
  summary(playerId) {
    const row = this.selectSummary.get(playerId);
    return row ? { raid: mapRaid(row), helper: row.day ? { day: row.day, attacksToday: Number(row.attacks_today) } : null, chests: Number(row.chests) } : null;
  }

  arrive({ id, bossId, maxHp, typicalHit, arrivedAt }) {
    this.db.prepare('INSERT INTO raid_bosses (id, boss_id, max_hp, hp, typical_hit, arrived_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, bossId, maxHp, maxHp, typicalHit, arrivedAt);
    return this.latest();
  }

  end(raidId, endedAt) {
    this.db.prepare('UPDATE raid_bosses SET ended_at = ? WHERE id = ? AND ended_at IS NULL').run(endedAt, raidId);
  }

  /** Takes one attack off the shared HP and writes it down for the player. Call it inside the attack's own transaction. */
  hit(raidId, playerId, { damage, day, areaNumber, leavesAt }) {
    this.db.prepare('UPDATE raid_bosses SET hp = hp - ?, leaves_at = COALESCE(leaves_at, ?) WHERE id = ? AND ended_at IS NULL').run(damage, leavesAt, raidId);
    this.db.prepare(`
      INSERT INTO raid_helpers (player_id, raid_id, damage, best, attacks, day, attacks_today, area_number) VALUES (?1, ?2, ?3, ?3, 1, ?4, 1, ?5)
      ON CONFLICT(player_id, raid_id) DO UPDATE SET
        damage = damage + excluded.damage,
        best = MAX(best, excluded.best),
        attacks = attacks + 1,
        attacks_today = CASE WHEN day >= excluded.day THEN attacks_today + 1 ELSE 1 END,
        day = MAX(day, excluded.day),
        area_number = excluded.area_number
    `).run(playerId, raidId, damage, day, areaNumber);
  }

  helper(raidId, playerId) {
    return mapHelper(this.db.prepare('SELECT * FROM raid_helpers WHERE player_id = ? AND raid_id = ?').get(playerId, raidId));
  }

  topHelpers(raidId, limit) {
    return this.db.prepare('SELECT * FROM raid_helpers WHERE raid_id = ? ORDER BY damage DESC, player_id LIMIT ?').all(raidId, limit).map(mapHelper);
  }

  /** How many helped, and the usual best hit among them. */
  turnout(raidId) {
    const row = this.db.prepare('SELECT COUNT(*) AS helpers, AVG(best) AS hit FROM raid_helpers WHERE raid_id = ?').get(raidId);
    return { helpers: Number(row.helpers), typicalHit: Math.round(Number(row.hit || 0)) };
  }

  /** Earned chests nobody has opened yet, the oldest first. */
  waitingChests(playerId, limit = 5) {
    return this.db.prepare(`
      SELECT own.*, raid.boss_id, raid.typical_hit FROM raid_helpers AS own JOIN raid_bosses AS raid ON raid.id = own.raid_id
      WHERE own.player_id = ? AND own.opened_at IS NULL AND raid.ended_at IS NOT NULL ORDER BY own.raid_id LIMIT ?
    `).all(playerId, limit).map((row) => ({ ...mapHelper(row), bossId: row.boss_id, typicalHit: Number(row.typical_hit) }));
  }

  /** This player's chest from a boss that is gone, opened or not. */
  chest(playerId, raidId) {
    const row = this.db.prepare(`
      SELECT own.*, raid.boss_id, raid.typical_hit FROM raid_helpers AS own JOIN raid_bosses AS raid ON raid.id = own.raid_id
      WHERE own.player_id = ? AND own.raid_id = ? AND raid.ended_at IS NOT NULL
    `).get(playerId, raidId);
    return row ? { ...mapHelper(row), bossId: row.boss_id, typicalHit: Number(row.typical_hit) } : null;
  }

  /** True for the one caller that opened it. */
  openChest(playerId, raidId, openedAt, contents) {
    return this.db.prepare('UPDATE raid_helpers SET opened_at = ?, contents_json = ? WHERE player_id = ? AND raid_id = ? AND opened_at IS NULL')
      .run(openedAt, JSON.stringify(contents), playerId, raidId).changes === 1;
  }

  /** What a player's latest attack started from, so a tap whose answer got lost can still be shown its fight. */
  rememberAttack(playerId, commandKey, attack) {
    this.db.prepare('INSERT OR REPLACE INTO raid_last_attacks (player_id, command_key, attack_json) VALUES (?, ?, ?)').run(playerId, commandKey, JSON.stringify(attack));
  }

  lastAttack(playerId, commandKey) {
    const row = this.db.prepare('SELECT attack_json FROM raid_last_attacks WHERE player_id = ? AND command_key = ?').get(playerId, commandKey);
    return row ? JSON.parse(row.attack_json) : null;
  }
}
