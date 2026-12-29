/**
 * Choices about a whole Bag. Pure and free of imports, because the phone runs the
 * same functions to show what the server will do. Items come from `projectBag`,
 * which adds strength, sellValue, locked, wornBy and the Weapon's combat role.
 */
export const BAG_SELL_LIMIT = 200;
const BAG_SLOTS = Object.freeze(['weapon', 'helmet', 'armor', 'boots', 'accessory']);
const STATS = Object.freeze(['attackBonus', 'defenseBonus', 'maxHpBonus', 'speedBonus', 'critChanceBonus', 'healingPowerBonus', 'attackSpeedBonus', 'movementSpeedBonus']);

/** Two points of strength, for example 2 Defense or 8 Max HP. */
const CLEARLY_STRONGER = 2;

const stat = (item, key) => Number(item[key] || 0);
const roleOf = (item) => item?.combatLoadout?.profileCode || 'frontline';
const effectsOf = (item) => (item.effectCodes || []).filter((code) => code !== 'none');

/** Why an item cannot be sold right now, or null when it can. */
export function sellBlock(item, equipment = {}) {
  if (Object.values(equipment || {}).some((worn) => worn?.id === item.id)) return 'worn';
  if (item.wornBy) return 'teammate';
  if (item.locked) return 'locked';
  return item.sellValue == null ? 'protected' : null;
}

/**
 * The strongest item for each slot, when it beats what the Hero wears. Gear on a
 * teammate stays there. A Weapon also decides how the Hero fights, so only one of
 * the same role is ever swapped in. A stronger one of another role is only named.
 */
export function betterGear(items = [], equipment = {}, role = 'frontline') {
  const strongest = (list) => list.reduce((best, item) => (!best || item.strength > best.strength ? item : best), null);
  const changes = []; let otherWeapon = null;
  for (const slot of BAG_SLOTS) {
    const before = equipment?.[slot] || null;
    const free = items.filter((item) => item.slot === slot && !item.wornBy && item.id !== before?.id && (!before || item.strength > before.strength));
    const item = strongest(slot === 'weapon' ? free.filter((weapon) => roleOf(weapon) === role) : free);
    if (item) changes.push({ slot, item, before });
    if (slot === 'weapon') otherWeapon = strongest(free.filter((weapon) => roleOf(weapon) !== role && weapon.strength > (item || before)?.strength));
  }
  return { changes, otherWeapon };
}

/**
 * True when nobody would miss `item` while `better` is there. Either it is clearly
 * stronger, or it gives at least everything `item` gives. Weapons are only compared
 * within one role and Skill. Healing must always be matched: strength leaves it out
 * for a Hero who cannot heal, and a teammate may.
 */
function covers(better, item) {
  if (better.slot !== item.slot || stat(better, 'healingPowerBonus') < stat(item, 'healingPowerBonus')) return false;
  if (item.slot === 'weapon' && (roleOf(better) !== roleOf(item) || better.combatLoadout?.signatureSkill !== item.combatLoadout?.signatureSkill)) return false;
  return better.strength >= item.strength + CLEARLY_STRONGER
    || (STATS.every((key) => stat(better, key) >= stat(item, key)) && effectsOf(item).every((code) => effectsOf(better).includes(code)));
}

/**
 * Items nobody on the team needs: the player owns something better for every
 * fighter (see `covers`). Of equal items, the ones worn or locked are kept first.
 */
export function spareGear(items = [], equipment = {}, teamSize = 1) {
  const kept = (item) => Number(sellBlock(item, equipment) === null);
  const order = [...items].sort((left, right) => kept(left) - kept(right));
  return order.filter((item, index) => {
    if (sellBlock(item, equipment)) return false;
    let better = 0;
    for (let other = 0; other < order.length && better < teamSize; other += 1) {
      if (other === index || !covers(order[other], item)) continue;
      if (other < index || !covers(item, order[other])) better += 1;
    }
    return better >= teamSize;
  });
}
