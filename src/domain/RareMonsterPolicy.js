import { ITEM_RARITY_IDS } from './ItemRarityPolicy.js';

/**
 * Now and then a Hunt meets a golden version of the Area's monster. It is somewhat
 * tougher and pays clearly more. It keeps its ordinary id, so Quests, daily goals
 * and the Codex go on counting it as the monster it is. Auto-Hunt never meets one:
 * like the Hunt streak, it belongs to the Hunts a player starts.
 */
export const RARE_MONSTER_RULES = Object.freeze({
  chance: 1 / 12,
  namePrefix: 'Golden',
  hp: 1.2,
  gold: 3,
  experience: 2,
});

/** The mark a golden monster carries into the battle replay. */
export const RARE_TAG = 'rare';

/**
 * One Hunt roll picks a monster out of `poolSize`. Where the roll falls inside that
 * monster's share decides whether it is golden, so every monster has the same chance.
 */
export function isRareHuntRoll(roll, poolSize) {
  const place = Math.max(0, Math.min(0.999999, Number(roll) || 0)) * poolSize;
  return place % 1 >= 1 - RARE_MONSTER_RULES.chance;
}

export function rareMonster(encounter) {
  const { namePrefix, hp, gold, experience } = RARE_MONSTER_RULES;
  const health = Math.round((encounter.maxHp || encounter.hp) * hp);
  return {
    ...encounter,
    name: `${namePrefix} ${encounter.name}`,
    hp: health,
    maxHp: health,
    gold: encounter.gold * gold,
    experience: encounter.experience * experience,
    dropChance: 1,
    tags: [...(encounter.tags || []), RARE_TAG],
  };
}

/** The Area's own loot table, moved up one rarity. Nothing is above Mythic. */
export function rareLootWeights(weights) {
  const weight = (id) => Number(weights?.[id] || 0);
  return Object.freeze(Object.fromEntries(ITEM_RARITY_IDS.map((id, tier) => [
    id,
    (tier ? weight(ITEM_RARITY_IDS[tier - 1]) : 0) + (tier === ITEM_RARITY_IDS.length - 1 ? weight(id) : 0),
  ])));
}

/** Golden wins are also counted on their own, next to the monster's ordinary count. */
export const rareBestiaryId = (enemyId) => `${RARE_TAG}:${enemyId}`;
