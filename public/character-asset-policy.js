import { VISUAL_ASSETS, visualAsset } from './visual-asset-catalog.js';
import { FIGMA_CHARACTER_SOURCE_COLLECTION, isCharacterKind, isModernCharacterAsset, normalizedKind } from './character-asset-kind.js';

export { FIGMA_CHARACTER_SOURCE_COLLECTION, isCharacterKind, isModernCharacterAsset };

export const FIGMA_CHARACTER_FILE_KEY = 'xfAbc94dv0LxhxhC9q9BhK';

// Authored entity IDs remain stable while their presentation can move to the
// current Figma family. This is deliberately explicit so a refresh cannot
// reshuffle an existing enemy into a different visual archetype.
export const LEGACY_CHARACTER_VISUAL_COMPATIBILITY = Object.freeze({
  'frayed-mite': 'mob.mold-mite.v1',
  'hollow-crow': 'mob.ash-raven.v1',
  'thread-wolf': 'mob.ridge-wolf.v1',
  'frayed-wisp': 'mob.grave-wisp.v1',
  'hollow-stalker': 'mob.shade-drifter.v1',
  'silkbound-guard': 'mob.town-watcher.v1',
  'first-needle': 'boss.black-banner-captain.v1',
  'glass-skulker': 'mob.shade-drifter.v1',
  'stitch-leech': 'mob.bloom-leech.v1',
  'mirror-warden': 'mob.iron-husk.v1',
  'shard-choir': 'mob.watcher-prime.v1',
  'hollow-mirror': 'boss.watcher-prime.v1',
  'ancient-treant': 'boss.thornback-alpha.v1',
});

// Retired art keeps a stand-in of the same kind of creature: a slime stays a slime.
const LEGACY_ASSET_COMPATIBILITY = Object.freeze({
  'mob.green-slime.v1': 'mob.marsh-blob.v1',
  'mob.red-mushroom.v1': 'mob.cap-shambler.v1',
  'mob.brown-boar.v1': 'mob.ashhorn-brute.v1',
  'mob.wind-elemental.v1': 'mob.glow-jelly.v1',
  'mob.giant-hornet.v1': 'mob.needle-gnat.v1',
  'mob.crimson-harpy.v1': 'mob.grim-sparrow.v1',
  'mob.fire-elemental.v1': 'mob.glow-firefly.v1',
  'mob.dire-wolf.v1': 'mob.gloom-coyote.v1',
  'mob.stone-sentinel.v1': 'mob.tower-guard.v1',
  'mob.antler-spirit.v1': 'mob.briar-hare.v1',
  'mob.spear-lizardfolk.v1': 'mob.ridge-spearman.v1',
  'mob.small-spider.v1': 'mob.mold-mite.v1',
  'mob.lantern-wraith.v1': 'mob.ash-raven.v1',
  'mob.gray-wolf.v1': 'mob.ridge-wolf.v1',
  'mob.void-wisp.v1': 'mob.grave-wisp.v1',
  'mob.shadow-beast.v1': 'mob.shade-drifter.v1',
  'mob.silver-knight.v1': 'mob.town-watcher.v1',
  'boss.void-knight.v1': 'boss.black-banner-captain.v1',
  'mob.ice-wolf.v1': 'mob.frost-blob.v1',
  'mob.giant-mantis.v1': 'mob.bloom-leech.v1',
  'mob.black-knight.v1': 'mob.iron-husk.v1',
  'mob.many-eyed-horror.v1': 'mob.watcher-prime.v1',
  'boss.void-singularity.v1': 'boss.watcher-prime.v1',
  'boss.ancient-treant.v1': 'boss.thornback-alpha.v1',
});

function stableIndex(seed, size) {
  if (!size) return 0;
  let hash = 2166136261;
  for (const character of String(seed || 'threadbound-character')) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % size;
}

function entityKeys(entity = {}) {
  return [entity.id, entity.enemyId, entity.definitionId, entity.npcId, entity.playerId, entity.name]
    .filter((value) => value !== undefined && value !== null && String(value).trim())
    .map((value) => String(value).trim().toLowerCase())
    .flatMap((value) => [value, value.split(':').at(-1)])
    .map((value) => value.replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, ''));
}

export function modernCharacterAssets(kind) {
  const expectedKind = normalizedKind(kind);
  return VISUAL_ASSETS.filter((asset) => isModernCharacterAsset(asset, expectedKind));
}

export function isModernCharacterAssetId(id, kind = null) {
  return isModernCharacterAsset(visualAsset(id, normalizedKind(kind)), kind);
}

export function resolveThreadboundCharacterVisual(entity = {}, kind = 'mob') {
  const expectedKind = normalizedKind(kind);
  if (!isCharacterKind(expectedKind)) return null;

  const explicit = visualAsset(entity.visualAssetId, expectedKind);
  if (isModernCharacterAsset(explicit, expectedKind)) return explicit;

  for (const key of entityKeys(entity)) {
    const mappedId = LEGACY_CHARACTER_VISUAL_COMPATIBILITY[key];
    const mapped = visualAsset(mappedId, expectedKind);
    if (isModernCharacterAsset(mapped, expectedKind)) return mapped;
  }

  const replacement = visualAsset(LEGACY_ASSET_COMPATIBILITY[entity.visualAssetId], expectedKind);
  if (isModernCharacterAsset(replacement, expectedKind)) return replacement;

  // Only the library's own figures: a new figure must not reshuffle who already stands in for whom.
  const candidates = modernCharacterAssets(expectedKind).filter((asset) => asset.provenance.sourceCollection === FIGMA_CHARACTER_SOURCE_COLLECTION);
  if (!candidates.length) return null;
  const seed = entity.visualAssetId || entity.visualAssetKey || entity.id || entity.enemyId || entity.definitionId || entity.npcId || entity.playerId || entity.name || 'threadbound-character';
  return candidates[stableIndex(seed, candidates.length)] || candidates[0];
}

export function resolveModernCharacterAssetId(entity = {}, kind = 'mob') {
  return resolveThreadboundCharacterVisual(entity, kind)?.id || null;
}
