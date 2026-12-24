/** Which hired teammate wears an item. Kept beside `player_equipment` for the Hero. */
export function ensureTeammateEquipmentTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS teammate_equipment (
      item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
      teammate_id TEXT NOT NULL,
      slot TEXT NOT NULL CHECK(slot IN ('weapon', 'helmet', 'armor', 'boots', 'accessory')),
      UNIQUE(teammate_id, slot)
    );
  `);
}

export function itemWornByTeammate(db, itemId) {
  return Boolean(db.prepare('SELECT 1 FROM teammate_equipment WHERE item_id = ?').get(itemId));
}

export function assertNotWornByTeammate(db, itemId) {
  if (!itemWornByTeammate(db, itemId)) return;
  const error = new Error('A teammate is wearing this. Take it off first.');
  error.code = 'worn_by_teammate';
  throw error;
}
