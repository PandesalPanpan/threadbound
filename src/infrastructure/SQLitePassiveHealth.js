import { resolvePassiveRecovery } from '../domain/HealingPolicy.js';
import { sqliteEquipmentMaxHpBonus } from './SQLiteItemMapper.js';

/**
 * Saves the HP healed so far. Call inside the transaction, before anything that
 * changes Max HP, so time already spent healing is not re-priced at the new rate.
 * Callers must already have refused players who are in an active Dungeon.
 */
export function settleSQLitePassiveHealth(db, playerId) {
  const row = db.prepare('SELECT current_health, max_health, health_updated_at FROM players WHERE id = ?').get(playerId);
  if (!row) return;
  const settled = resolvePassiveRecovery({
    storedHealth: row.current_health,
    maxHealth: Number(row.max_health || 1) + sqliteEquipmentMaxHpBonus(db, playerId),
    healthUpdatedAt: row.health_updated_at,
  });
  db.prepare('UPDATE players SET current_health = ?, health_updated_at = ? WHERE id = ?').run(settled.currentHealth, settled.recoveredAt, playerId);
}
