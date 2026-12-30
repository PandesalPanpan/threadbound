import { ITEM_RARITY_IDS, itemRarity } from './ItemRarityPolicy.js';

/**
 * Harder versions of a Dungeon. Each level keeps every twist below it and adds one.
 * Level 1 is the Dungeon as it always was: beating it is all the next Area asks for.
 * `playerLevels` is how far above the Dungeon's own level a Hero should be, as measured.
 * `payPercent` is for Gold and XP. `bossItems` are the least rarities the boss drops.
 */
const LEVELS = Object.freeze([
  { payPercent: 100, bossItems: [null] },
  { name: 'More Elites', moreElites: true, playerLevels: 3, payPercent: 150, bossItems: ['rare'] },
  { name: 'Skills ready', skillsReady: true, playerLevels: 4, payPercent: 200, bossItems: ['rare', 'rare'] },
  { name: 'Boss with a healer', bossHelper: true, playerLevels: 5, payPercent: 250, bossItems: ['epic', 'rare'] },
  { name: 'Half healing', healingPercent: 50, playerLevels: 6, payPercent: 300, bossItems: ['epic', 'epic'] },
].map((level) => Object.freeze({ ...level, bossItems: Object.freeze(level.bossItems) })));

export const MAX_DUNGEON_LEVEL = LEVELS.length;

/** A saved run from before levels has none, and is level 1. */
export const runLevel = (state) => state?.level || 1;

const RULES = LEVELS.map((level, index) => Object.freeze(Object.assign({ moreElites: false, skillsReady: false, bossHelper: false, healingPercent: 100 }, ...LEVELS.slice(0, index + 1))));
/** Everything that is different at a level, the twists below it included. */
export const levelRules = (level) => RULES[level - 1];

/** Extra percent of HP and Attack for every monster. Each Dungeon sets its own, so its levels fit its Area. */
export const levelStrength = (content, level) => (level > 1 ? content.levelStrength[level - 2] : 0);

/** The monster that joins the boss: the Dungeon's own healer. */
export function bossHelperId(content) {
  return Object.values(content.enemies).find((enemy) => enemy.combatProfileCode === 'healer').id;
}

export const openLevel = (bestLevel) => Math.min(MAX_DUNGEON_LEVEL, Number(bestLevel || 0) + 1);

export function levelName(content, level) {
  return level > 1 ? `${content.name} level ${level}` : content.name;
}

const TWISTS = Object.freeze([
  () => null,
  () => 'More Elites, and some you must fight',
  () => 'Monsters start every fight with their skill ready',
  (content) => `${content.enemies[bossHelperId(content)].name} stands by the boss and heals it`,
  () => 'Potions, rest and meals heal half',
]);

function bossItemText(rarities) {
  if (!rarities[0]) return 'An item from the boss';
  const labels = rarities.map((rarity) => itemRarity(rarity).label);
  if (labels.length === 1) return `${labels[0]} item or better from the boss`;
  return labels[0] === labels[1] ? `Two ${labels[0]} items or better from the boss` : `${labels.join(' and ')} items or better from the boss`;
}

/** What the entrance shows for every level: what is new, what it pays, and whether it is open. */
export function projectDungeonLevels(content, bestLevel) {
  return LEVELS.map((entry, index) => ({
    level: index + 1,
    name: entry.name || 'The Dungeon as you know it',
    twist: TWISTS[index](content),
    monsters: index ? `Monsters have +${levelStrength(content, index + 1)}% HP and Attack` : null,
    advice: index ? `Best from level ${content.recommendedLevel + entry.playerLevels}, in good upgraded gear` : null,
    pay: entry.payPercent > 100 ? `+${entry.payPercent - 100}% Gold and XP` : 'Normal Gold and XP',
    loot: bossItemText(entry.bossItems),
    open: index < openLevel(bestLevel),
    beaten: index < Number(bestLevel || 0),
  }));
}

/** An Area's own odds with everything below `minimum` taken out. */
export function rarityWeightsFrom(weights, minimum) {
  if (!minimum) return weights;
  const kept = Object.fromEntries(ITEM_RARITY_IDS.slice(ITEM_RARITY_IDS.indexOf(minimum)).map((id) => [id, Number(weights[id] || 0)]));
  return Object.values(kept).some((weight) => weight > 0) ? kept : { [minimum]: 1 };
}
