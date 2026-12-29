import { emptyEquipmentLoadout, normalizeEquipmentSlot } from '../domain/EquipmentSlotPolicy.js';
import { ensureTeammateEquipmentTable } from './teammateEquipmentTable.js';
import { mapSQLiteItemRow } from './SQLiteItemMapper.js';

function mapTeammate(row) {
  return row ? {
    id: row.id,
    ownerPlayerId: row.owner_player_id,
    templateId: row.template_id,
    name: row.name,
    experience: row.experience,
    hp: row.hp,
    hpUpdatedAt: row.hp_updated_at,
    position: row.pos_x === null ? null : { x: row.pos_x, y: row.pos_y },
  } : null;
}

/** Hired teammates, what they wear, and the daily roster. Callers own transactions. */
export class SQLiteTeamRepository {
  constructor({ database }) {
    if (!database) throw new Error('SQLiteTeamRepository requires a database.');
    this.db = database;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS teammates (
        id TEXT PRIMARY KEY,
        owner_player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        template_id TEXT NOT NULL,
        name TEXT NOT NULL,
        experience INTEGER NOT NULL DEFAULT 0 CHECK(experience >= 0),
        hp INTEGER NOT NULL CHECK(hp >= 0),
        hp_updated_at TEXT NOT NULL,
        pos_x INTEGER,
        pos_y INTEGER,
        CHECK((pos_x IS NULL) = (pos_y IS NULL))
      );
      CREATE INDEX IF NOT EXISTS idx_teammates_owner ON teammates(owner_player_id);
      CREATE TABLE IF NOT EXISTS player_recruit_rosters (
        player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        offers_json TEXT NOT NULL
      );
    `);
    ensureTeammateEquipmentTable(this.db);
  }

  list(playerId) {
    return this.db.prepare('SELECT * FROM teammates WHERE owner_player_id = ? ORDER BY rowid').all(playerId).map(mapTeammate);
  }

  get(playerId, teammateId) {
    return mapTeammate(this.db.prepare('SELECT * FROM teammates WHERE id = ? AND owner_player_id = ?').get(teammateId, playerId));
  }

  /** How many fight on this team, the Hero included, and which teammate wears which item. */
  wearers(playerId) {
    const rows = this.db.prepare('SELECT t.id, t.name, te.item_id FROM teammates t LEFT JOIN teammate_equipment te ON te.teammate_id = t.id WHERE t.owner_player_id = ?').all(playerId);
    return {
      teamSize: 1 + new Set(rows.map((row) => row.id)).size,
      wearers: new Map(rows.filter((row) => row.item_id).map((row) => [row.item_id, row.name])),
    };
  }

  loadout(teammateId) {
    const loadout = emptyEquipmentLoadout();
    const rows = this.db.prepare('SELECT i.* FROM teammate_equipment te JOIN items i ON i.id = te.item_id WHERE te.teammate_id = ?').all(teammateId);
    for (const row of rows) loadout[normalizeEquipmentSlot(row.slot)] = mapSQLiteItemRow(row);
    return loadout;
  }

  add({ id, ownerPlayerId, templateId, name, experience, hp, hpUpdatedAt }) {
    this.db.prepare(`
      INSERT INTO teammates (id, owner_player_id, template_id, name, experience, hp, hp_updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, ownerPlayerId, templateId, name, experience, hp, hpUpdatedAt);
  }

  /** Removes a teammate. Their Equipment stays owned by the player, unworn. */
  remove(teammateId) {
    this.db.prepare('DELETE FROM teammate_equipment WHERE teammate_id = ?').run(teammateId);
    this.db.prepare('DELETE FROM teammates WHERE id = ?').run(teammateId);
  }

  setHealth(teammateId, hp, updatedAt) {
    this.db.prepare('UPDATE teammates SET hp = ?, hp_updated_at = ? WHERE id = ?').run(hp, updatedAt, teammateId);
  }

  addExperience(teammateId, amount) {
    this.db.prepare('UPDATE teammates SET experience = experience + ? WHERE id = ?').run(amount, teammateId);
  }

  setPosition(teammateId, position) {
    this.db.prepare('UPDATE teammates SET pos_x = ?, pos_y = ? WHERE id = ?').run(position.x, position.y, teammateId);
  }

  setHeroPosition(playerId, position) {
    this.db.prepare(`
      INSERT INTO player_arena_formations (player_id, x, y, version, updated_at)
      VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP)
      ON CONFLICT(player_id) DO UPDATE SET
        x = excluded.x, y = excluded.y, version = player_arena_formations.version + 1, updated_at = CURRENT_TIMESTAMP
    `).run(playerId, position.x, position.y);
  }

  /** Moves an owned item onto a fighter, taking it off whoever wore it before. */
  wear(playerId, fighterId, itemId) {
    const item = this.db.prepare('SELECT * FROM items WHERE id = ? AND player_id = ?').get(itemId, playerId);
    if (!item) return null;
    const slot = normalizeEquipmentSlot(item.slot);
    this.#takeOffItem(playerId, itemId);
    this.takeOffSlot(playerId, fighterId, slot);
    if (fighterId === playerId) {
      this.db.prepare('INSERT INTO player_equipment (player_id, slot, item_id) VALUES (?, ?, ?)').run(playerId, slot, itemId);
      // Older combat reads still use this pointer for the Weapon.
      if (slot === 'weapon') this.db.prepare('UPDATE players SET equipped_item_id = ? WHERE id = ?').run(itemId, playerId);
    } else {
      this.db.prepare('INSERT INTO teammate_equipment (item_id, teammate_id, slot) VALUES (?, ?, ?)').run(itemId, fighterId, slot);
    }
    return mapSQLiteItemRow(item);
  }

  takeOffSlot(playerId, fighterId, slot) {
    if (fighterId === playerId) {
      this.db.prepare('DELETE FROM player_equipment WHERE player_id = ? AND slot = ?').run(playerId, slot);
      if (slot === 'weapon') this.db.prepare('UPDATE players SET equipped_item_id = NULL WHERE id = ?').run(playerId);
    } else {
      this.db.prepare('DELETE FROM teammate_equipment WHERE teammate_id = ? AND slot = ?').run(fighterId, slot);
    }
  }

  deleteItems(playerId, itemIds) {
    for (const itemId of itemIds) this.db.prepare('DELETE FROM items WHERE id = ? AND player_id = ?').run(itemId, playerId);
  }

  getRoster(playerId) {
    const row = this.db.prepare('SELECT day, offers_json FROM player_recruit_rosters WHERE player_id = ?').get(playerId);
    return row ? { day: row.day, offers: JSON.parse(row.offers_json) } : null;
  }

  saveRoster(playerId, { day, offers }) {
    this.db.prepare(`
      INSERT INTO player_recruit_rosters (player_id, day, offers_json) VALUES (?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET day = excluded.day, offers_json = excluded.offers_json
    `).run(playerId, day, JSON.stringify(offers));
  }

  #takeOffItem(playerId, itemId) {
    this.db.prepare('DELETE FROM player_equipment WHERE player_id = ? AND item_id = ?').run(playerId, itemId);
    this.db.prepare('UPDATE players SET equipped_item_id = NULL WHERE id = ? AND equipped_item_id = ?').run(playerId, itemId);
    this.db.prepare('DELETE FROM teammate_equipment WHERE item_id = ?').run(itemId);
  }
}
