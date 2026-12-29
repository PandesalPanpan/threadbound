const NOTHING = Object.freeze({ lookId: null, titleId: null, titleNews: Object.freeze([]) });

/** What a player chose for their Hero, and the titles they have not been told about yet. */
export class SQLiteHeroStyleRepository {
  constructor({ database } = {}) {
    if (!database) throw new Error('SQLiteHeroStyleRepository requires the shared database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS player_hero_styles (
        player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        look_id TEXT,
        title_id TEXT,
        title_news_json TEXT NOT NULL DEFAULT '[]'
      ) WITHOUT ROWID;
    `);
    this.select = this.db.prepare('SELECT look_id, title_id, title_news_json FROM player_hero_styles WHERE player_id = ?');
  }

  get(playerId) {
    const row = this.select.get(playerId);
    return row ? { lookId: row.look_id, titleId: row.title_id, titleNews: JSON.parse(row.title_news_json) } : NOTHING;
  }

  save(playerId, { lookId, titleId, titleNews }) {
    this.db.prepare(`
      INSERT INTO player_hero_styles (player_id, look_id, title_id, title_news_json) VALUES (?, ?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET look_id = excluded.look_id, title_id = excluded.title_id, title_news_json = excluded.title_news_json
    `).run(playerId, lookId, titleId, JSON.stringify(titleNews));
  }
}
