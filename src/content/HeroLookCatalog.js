const look = (id, name, asset, goal = null) => Object.freeze({ id, name, visualAssetId: `character.${asset}.v1`, goal: goal && Object.freeze(goal) });

/**
 * The pictures a player can choose for their Hero, in the order they are offered.
 * One without a goal is free. Left out on purpose: art that already is somebody,
 * in a Town, on the Leaderboard, or among the enemies.
 */
export const HERO_LOOKS = Object.freeze([
  look('road-blade', 'Road Blade', 'road-sellsword'),
  look('spear', 'Spear', 'pike-recruit'),
  look('archer', 'Archer', 'trail-hunter'),
  look('rogue', 'Rogue', 'cutpurse-scout'),
  look('runner', 'Runner', 'stable-runner'),
  look('alchemist', 'Alchemist', 'apprentice-alchemist'),
  look('delver', 'Delver', 'ruin-delver', { measure: 'dungeons', target: 1 }),
  look('soldier', 'Soldier', 'barracks-trainee', { measure: 'level', target: 4 }),
  look('tracker', 'Tracker', 'bog-hunter', { measure: 'kinds', target: 10 }),
  look('fire-reader', 'Fire Reader', 'ash-reader', { measure: 'level', target: 7 }),
  look('raider', 'Raider', 'brush-raider', { measure: 'dungeons', target: 5 }),
  look('smuggler', 'Smuggler', 'fence-runner', { measure: 'kinds', target: 20 }),
  look('warden', 'Warden', 'crossroad-warden', { measure: 'level', target: 10 }),
  look('shrine-keeper', 'Shrine Keeper', 'shrine-keeper', { measure: 'dungeons', target: 12 }),
  look('twin-knives', 'Twin Knives', 'hood-stalker', { measure: 'kinds', target: 30 }),
  look('seer', 'Seer', 'bell-seer', { measure: 'level', target: 14 }),
  look('nightblade', 'Nightblade', 'night-mugger', { measure: 'dungeons', target: 25 }),
  look('torchbearer', 'Torchbearer', 'torch-zealot', { measure: 'level', target: 18 }),
]);

// What a Hero looks like before the player chooses, by id, so old saves keep the picture they had.
const FIRST_LOOKS = Object.freeze([
  look('first', 'Road Blade', 'road-sellsword'),
  look('first', 'Field Healer', 'wayfarer-healer'),
  look('first', 'Hammerhand', 'mine-breaker'),
]);

function firstLook(playerId) {
  let hash = 2166136261;
  for (const character of String(playerId || 'threadbound')) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return FIRST_LOOKS[(hash >>> 0) % FIRST_LOOKS.length];
}

/** Everything this player is offered. The look they began with always stays theirs. */
export function heroLooksFor(playerId) {
  const first = firstLook(playerId);
  return HERO_LOOKS.some((entry) => entry.visualAssetId === first.visualAssetId) ? HERO_LOOKS : [first, ...HERO_LOOKS];
}

/** The picture for a saved choice, or the one the player began with. */
export function heroVisualAssetId(playerId, lookId = null) {
  return ((lookId && HERO_LOOKS.find((entry) => entry.id === lookId)) || firstLook(playerId)).visualAssetId;
}
