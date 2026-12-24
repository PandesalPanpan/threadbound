import { normalizePlayerArenaPosition } from './ArenaFormationPolicy.js';

const COLUMNS = Object.freeze([3, 4, 2, 5, 1, 6, 0, 7]);
const HOME_ROW = Object.freeze({ frontline: 5, ranged: 6, support: 7 });

const tileKey = ({ x, y }) => `${x},${y}`;

function formationError(message) {
  const error = new Error(message);
  error.code = 'invalid_formation';
  return error;
}

/**
 * Give every fighter a unique tile. Saved tiles win in fighter order (the Hero is
 * first); anyone without a tile, or whose tile is taken, gets the closest free
 * default for their role.
 */
export function resolveTeamFormation(fighters) {
  const taken = new Set();
  const placements = new Map();
  for (const fighter of fighters) {
    if (!fighter.position || taken.has(tileKey(fighter.position))) continue;
    taken.add(tileKey(fighter.position));
    placements.set(fighter.id, { x: fighter.position.x, y: fighter.position.y });
  }
  for (const fighter of fighters) {
    if (placements.has(fighter.id)) continue;
    const home = HOME_ROW[fighter.role] ?? 6;
    const rows = [home, ...[5, 6, 7].filter((row) => row !== home)];
    const tile = rows.flatMap((y) => COLUMNS.map((x) => ({ x, y }))).find((candidate) => !taken.has(tileKey(candidate)));
    taken.add(tileKey(tile));
    placements.set(fighter.id, tile);
  }
  return fighters.map((fighter) => ({ ...fighter, position: placements.get(fighter.id) }));
}

/** Validate a player's requested tiles against everyone they share a side with. */
export function placeFighters(fighters, placements, playerId) {
  if (!placements || typeof placements !== 'object' || Array.isArray(placements) || Object.keys(placements).length === 0) {
    throw formationError('Choose where to place your fighters.');
  }
  const byId = new Map(fighters.map((fighter) => [fighter.id, fighter]));
  const requested = new Map();
  for (const [fighterId, position] of Object.entries(placements)) {
    const fighter = byId.get(fighterId);
    if (!fighter) throw formationError('That fighter is not on this team.');
    if (fighter.ownerPlayerId !== playerId) throw formationError('You can only place your own fighters.');
    try {
      const { x, y } = normalizePlayerArenaPosition(position, fighter.name);
      requested.set(fighterId, { x, y });
    } catch (error) {
      throw formationError(error.message);
    }
  }
  const next = fighters.map((fighter) => ({ ...fighter, position: requested.get(fighter.id) || fighter.position }));
  if (new Set(next.map((fighter) => tileKey(fighter.position))).size !== next.length) {
    throw formationError('Each fighter needs a separate tile.');
  }
  return next;
}
