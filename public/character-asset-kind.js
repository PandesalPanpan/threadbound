// What makes an asset a character, without the catalog, so the game need not download that list to ask.
export const FIGMA_CHARACTER_SOURCE_COLLECTION = 'figma-character-library-v1';

const CHARACTER_KINDS = new Set(['character', 'npc', 'mob', 'boss']);

export function normalizedKind(kind) {
  return kind === 'npc' ? 'character' : kind;
}

export function isModernCharacterAsset(asset, kind = null) {
  const expectedKind = normalizedKind(kind);
  if (!asset || !CHARACTER_KINDS.has(asset.kind) || (expectedKind && asset.kind !== expectedKind)) return false;
  const provenance = asset.provenance || {};
  return provenance.sourceCollection === FIGMA_CHARACTER_SOURCE_COLLECTION;
}

export function isCharacterKind(kind) {
  return CHARACTER_KINDS.has(normalizedKind(kind));
}
