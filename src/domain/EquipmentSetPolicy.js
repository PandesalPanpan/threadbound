/**
 * Named Equipment sets. Free of imports, because the phone shows the same numbers
 * from the same rules. An item belongs to the set of its material, which every
 * generated item already has, so gear players own counts too.
 *
 * `strength` is what a bonus adds in the weights of `equipmentStrength`.
 */
const set = (id, name, materials, two, three) => Object.freeze({
  id,
  name,
  materials: Object.freeze(materials),
  bonuses: Object.freeze([{ pieces: 2, ...two }, { pieces: 3, ...three }].map(({ stats, ...bonus }) => Object.freeze({ ...bonus, stats: Object.freeze(stats) }))),
});

export const EQUIPMENT_SETS = Object.freeze([
  set('traveler', 'Traveler', ['wood', 'leather', 'lucky'], { stats: { speedBonus: 1 }, strength: 1 }, { stats: { maxHpBonus: 4 }, strength: 1 }),
  set('guard', 'Guard', ['iron', 'steel', 'white', 'silver'], { stats: { maxHpBonus: 4 }, strength: 1 }, { stats: { defenseBonus: 1 }, strength: 1 }),
  set('orchard', 'Orchard', ['nature', 'royal'], { stats: { maxHpBonus: 8 }, strength: 2 }, { stats: { defenseBonus: 1 }, strength: 1 }),
  set('ember', 'Ember', ['fire', 'sun'], { stats: { attackBonus: 1 }, strength: 1 }, { stats: { critChanceBonus: 0.02 }, strength: 2 }),
  set('frost', 'Frost', ['ice', 'moon', 'water'], { stats: { speedBonus: 1 }, strength: 1 }, { stats: { defenseBonus: 2 }, strength: 2 }),
  set('star', 'Star', ['arcane', 'gold', 'angel'], { stats: { critChanceBonus: 0.02 }, strength: 2 }, { stats: { attackBonus: 2 }, strength: 2 }),
  set('night', 'Night', ['void'], { stats: { critChanceBonus: 0.02 }, strength: 2 }, { stats: { maxHpBonus: 8 }, strength: 2 }),
  set('dawn', 'Dawn', ['holy'], { stats: { maxHpBonus: 8 }, strength: 2 }, { stats: { defenseBonus: 2 }, strength: 2 }),
]);

/** The most a single piece can add by reaching the next bonus. */
export const BIGGEST_SET_STEP = Math.max(...EQUIPMENT_SETS.flatMap(({ bonuses }) => bonuses.map((bonus) => bonus.strength)));

const SET_BY_MATERIAL = new Map(EQUIPMENT_SETS.flatMap((entry) => entry.materials.map((material) => [material, entry])));

export function equipmentSetOf(item) {
  return SET_BY_MATERIAL.get(item?.materialFamily || item?.effect?.equipmentTemplate?.materialFamily) || null;
}

/** Every set with a piece in `equipment`, most pieces first: its bonuses, and the next one. */
export function wornSets(equipment = {}) {
  const pieces = new Map();
  for (const item of Object.values(equipment || {})) {
    const own = equipmentSetOf(item);
    if (own) pieces.set(own, (pieces.get(own) || 0) + 1);
  }
  return [...pieces].map(([{ id, name, bonuses }, worn]) => ({
    id, name, worn,
    active: bonuses.filter((bonus) => worn >= bonus.pieces),
    next: bonuses.find((bonus) => worn < bonus.pieces) || null,
  })).sort((left, right) => right.worn - left.worn || left.name.localeCompare(right.name));
}

const activeBonuses = (equipment) => wornSets(equipment).flatMap(({ active }) => active);

/** All set bonuses added up, one number per stat. */
export function setBonusStats(equipment) {
  const total = { attackBonus: 0, defenseBonus: 0, maxHpBonus: 0, speedBonus: 0, critChanceBonus: 0 };
  for (const { stats } of activeBonuses(equipment)) for (const [stat, value] of Object.entries(stats)) total[stat] += value;
  return total;
}

export const setBonusStrength = (equipment) => activeBonuses(equipment).reduce((sum, bonus) => sum + bonus.strength, 0);
