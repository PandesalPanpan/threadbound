import { BIGGEST_SET_STEP, equipmentSetOf, setBonusStrength } from './EquipmentSetPolicy.js';

/**
 * Choices about a whole Bag. Pure and light, because the phone runs the same
 * functions to show what the server will do. Items come from `projectBag`, which adds strength, sellValue,
 * locked, wornBy and the Weapon's combat role.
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

/** Everything worn together: each item's strength, and what the sets add. */
export function loadoutStrength(equipment = {}) {
  return Object.values(equipment || {}).reduce((sum, item) => sum + (item?.strength || 0), setBonusStrength(equipment));
}

/** How much stronger or weaker the Hero gets by wearing `item`, set bonuses included. */
export function gearGain(item, equipment = {}) {
  const gain = loadoutStrength({ ...equipment, [item.slot]: item }) - loadoutStrength(equipment);
  return Math.round(gain * 10) / 10;
}

const strongest = (list) => list.reduce((best, item) => (!best || item.strength > best.strength ? item : best), null);

/**
 * Items worth trying in one slot: the strongest, and the strongest of each set that
 * is close enough. One piece never earns more than `BIGGEST_SET_STEP`, so a weaker
 * item cannot be part of the best outfit. What is worn comes first and wins a tie.
 */
function candidates(before, free) {
  const best = Math.max(before?.strength || 0, strongest(free)?.strength || 0);
  const bySet = new Map();
  for (const item of free) {
    const key = equipmentSetOf(item)?.id;
    if (item.strength >= best - BIGGEST_SET_STEP && item.strength > (bySet.get(key)?.strength ?? -1)) bySet.set(key, item);
  }
  // An empty slot is always filled when there is something for it.
  return before || !bySet.size ? [before, ...bySet.values()] : [...bySet.values()];
}

/**
 * The strongest outfit the Hero can put on, as the changes it takes. Set bonuses
 * count, so it never breaks a set for less than the set gives, and may pick a weaker
 * item that completes one. Gear on a teammate stays there. A Weapon also decides how
 * the Hero fights, so only one of the same role is ever swapped in. A stronger one of
 * another role is only named, unless the hands are empty.
 */
export function betterGear(items = [], equipment = {}, role = 'frontline') {
  const free = (slot) => items.filter((item) => item.slot === slot && !item.wornBy && item.id !== equipment?.[slot]?.id);
  const fitting = free('weapon').filter((weapon) => roleOf(weapon) === role);
  // Any Weapon beats bare hands, so the first one goes on whatever its role.
  const weapons = fitting.length || equipment?.weapon ? fitting : free('weapon');
  let outfits = [{}];
  for (const slot of BAG_SLOTS) {
    const choices = candidates(equipment?.[slot] || null, slot === 'weapon' ? weapons : free(slot));
    outfits = outfits.flatMap((outfit) => choices.map((item) => ({ ...outfit, [slot]: item })));
  }
  const changesOf = (outfit) => BAG_SLOTS.filter((slot) => outfit[slot] && outfit[slot].id !== equipment?.[slot]?.id);
  let best = { outfit: outfits[0], strength: loadoutStrength(outfits[0]), swaps: 0 };
  for (const outfit of outfits) {
    const strength = loadoutStrength(outfit);
    if (strength < best.strength - 0.001) continue;
    const swaps = changesOf(outfit).length;
    if (strength > best.strength + 0.001 || swaps < best.swaps) best = { outfit, strength, swaps };
  }
  const changes = changesOf(best.outfit).map((slot) => ({ slot, item: best.outfit[slot], before: equipment?.[slot] || null }));
  const weapon = best.outfit.weapon;
  const otherWeapon = strongest(free('weapon').filter((other) => roleOf(other) !== role && other.strength > weapon?.strength));
  return { changes, otherWeapon };
}

/**
 * True when nobody would miss `item` while `better` is there. Either it is clearly
 * stronger, or it gives at least everything `item` gives. Weapons are only compared
 * within one role and Skill. Healing must always be matched: strength leaves it out
 * for a Hero who cannot heal, and a teammate may. A piece of another set must be beaten
 * by more than that set could ever give for it.
 */
function covers(better, item) {
  if (better.slot !== item.slot || stat(better, 'healingPowerBonus') < stat(item, 'healingPowerBonus')) return false;
  if (item.slot === 'weapon' && (roleOf(better) !== roleOf(item) || better.combatLoadout?.signatureSkill !== item.combatLoadout?.signatureSkill)) return false;
  const set = equipmentSetOf(item);
  const sameSet = !set || equipmentSetOf(better) === set;
  return better.strength >= item.strength + CLEARLY_STRONGER + (sameSet ? 0 : BIGGEST_SET_STEP)
    || (sameSet && STATS.every((key) => stat(better, key) >= stat(item, key)) && effectsOf(item).every((code) => effectsOf(better).includes(code)));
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
