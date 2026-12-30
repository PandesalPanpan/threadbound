// What makes an asset a character, without the catalog, so the game need not download that list to ask.
export const FIGMA_CHARACTER_SOURCE_COLLECTION = 'figma-character-library-v1';

/** Figures drawn for this game in Blender that the library never had. */
const MODERN_COLLECTIONS = new Set([FIGMA_CHARACTER_SOURCE_COLLECTION, 'blender-figures-v1']);

const CHARACTER_KINDS = new Set(['character', 'npc', 'mob', 'boss']);

export function normalizedKind(kind) {
  return kind === 'npc' ? 'character' : kind;
}

export function isModernCharacterAsset(asset, kind = null) {
  const expectedKind = normalizedKind(kind);
  if (!asset || !CHARACTER_KINDS.has(asset.kind) || (expectedKind && asset.kind !== expectedKind)) return false;
  const provenance = asset.provenance || {};
  return MODERN_COLLECTIONS.has(provenance.sourceCollection);
}

export function isCharacterKind(kind) {
  return CHARACTER_KINDS.has(normalizedKind(kind));
}
