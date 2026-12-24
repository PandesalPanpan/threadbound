import { BATTLE_FIGMA_VISUAL_ASSET_IDS } from './VisualAssetCatalog.js';

const HERO_VISUALS = Object.freeze([
  BATTLE_FIGMA_VISUAL_ASSET_IDS['bramble-druid'],
  BATTLE_FIGMA_VISUAL_ASSET_IDS['rune-bard'],
  BATTLE_FIGMA_VISUAL_ASSET_IDS['iron-vanguard'],
]);

/** Stable battle art for a Hero, shared by Hunts, teams, and Dungeon runs. */
export function heroVisualAssetId(playerId) {
  let hash = 2166136261;
  for (const character of String(playerId || 'threadbound')) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return HERO_VISUALS[(hash >>> 0) % HERO_VISUALS.length];
}
