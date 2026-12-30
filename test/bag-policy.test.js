import test from 'node:test';
import assert from 'node:assert/strict';
import { betterGear, sellBlock, spareGear } from '../src/domain/BagPolicy.js';
import { equipmentStrength } from '../src/domain/EquipmentStrengthPolicy.js';
import { bagStatus, sortBag } from '../frontend/src/screens/presentation.js';

const gear = (id, slot, stats = {}, extra = {}) => {
  const item = { id, slot, effectCodes: ['none'], sellValue: 5, locked: false, wornBy: null, ...stats, ...extra };
  return { ...item, strength: equipmentStrength(item, { role: extra.combatLoadout?.profileCode }) };
};
const weapon = (id, attackBonus, profileCode = 'frontline', signatureSkill = null) => gear(id, 'weapon', { attackBonus }, { combatLoadout: { profileCode, role: profileCode, signatureSkill } });
const ids = (items) => items.map((item) => item.id);

test('strength follows the item budget and leaves out what the wearer cannot use', () => {
  assert.equal(equipmentStrength({ slot: 'armor', defenseBonus: 2, maxHpBonus: 8 }), 4);
  assert.equal(equipmentStrength({ slot: 'accessory', critChanceBonus: 0.03, effectCodes: ['poison'] }), 4);
  assert.equal(equipmentStrength({ slot: 'helmet', attackBonus: 9, defenseBonus: 1 }), 1);
  assert.equal(equipmentStrength({ slot: 'accessory', healingPowerBonus: 3 }), 0);
  assert.equal(equipmentStrength({ slot: 'accessory', healingPowerBonus: 3 }, { role: 'healer' }), 6);
});

test('the best gear beats what is worn, fills empty slots, and never takes from a teammate', () => {
  const worn = gear('old', 'helmet', { defenseBonus: 2 });
  const items = [worn, gear('same', 'helmet', { defenseBonus: 2 }), gear('good', 'helmet', { defenseBonus: 4 }), gear('mates', 'helmet', { defenseBonus: 9 }, { wornBy: 'Orla' }), gear('boots', 'boots', { speedBonus: 1 })];
  const { changes } = betterGear(items, { helmet: worn });
  assert.deepEqual(changes.map(({ slot, item, before }) => [slot, item.id, before?.id || null]), [['helmet', 'good', 'old'], ['boots', 'boots', null]]);
  assert.deepEqual(betterGear([worn, items[1]], { helmet: worn }).changes, []);
});

test('a Weapon is only swapped for one of the same role, and a stronger other one is named', () => {
  const sword = weapon('sword', 2);
  const items = [sword, weapon('axe', 3), weapon('bow', 7, 'ranged')];
  const { changes, otherWeapon } = betterGear(items, { weapon: sword }, 'frontline');
  assert.deepEqual(ids(changes.map((change) => change.item)), ['axe']);
  assert.equal(otherWeapon.id, 'bow');
  assert.equal(betterGear([sword, weapon('axe', 3), weapon('weak-bow', 1, 'ranged')], { weapon: sword }, 'frontline').otherWeapon, null);
});

test('spare gear leaves something better for every fighter, and never lists worn, locked or bound items', () => {
  const worn = gear('worn', 'helmet', { defenseBonus: 5 });
  const items = [worn, gear('mid', 'helmet', { defenseBonus: 3 }), gear('low', 'helmet', { defenseBonus: 1 }),
    gear('locked', 'helmet', {}, { locked: true }), gear('bound', 'helmet', {}, { sellValue: null }), gear('mates', 'helmet', {}, { wornBy: 'Orla' })];
  assert.deepEqual(ids(spareGear(items, { helmet: worn }, 1)), ['mid', 'low']);
  assert.deepEqual(ids(spareGear(items, { helmet: worn }, 2)), ['low']);
  assert.deepEqual(ids(spareGear(items, { helmet: worn }, 3)), []);
  assert.deepEqual(items.map((item) => sellBlock(item, { helmet: worn })), ['worn', null, null, 'locked', 'protected', 'teammate']);
});

test('spare keeps one of equal items, a nearly equal item with its own strong point, other roles, and healing', () => {
  assert.deepEqual(ids(spareGear([gear('a', 'boots', { speedBonus: 2 }), gear('b', 'boots', { speedBonus: 2 })])), ['b']);
  const twin = gear('b', 'boots', { speedBonus: 2 });
  assert.deepEqual(ids(spareGear([gear('a', 'boots', { speedBonus: 2 }), twin], { boots: twin })), ['a']);
  assert.deepEqual(spareGear([gear('a', 'boots', { speedBonus: 3 }), gear('b', 'boots', { defenseBonus: 2 })]), []);
  assert.deepEqual(spareGear([gear('a', 'boots', { speedBonus: 3 }), gear('b', 'boots', { speedBonus: 2 }, { effectCodes: ['poison'] })]), []);
  assert.deepEqual(spareGear([weapon('sword', 9), weapon('bow', 1, 'ranged'), weapon('axe', 1, 'frontline', 'Iron Bloom')]), []);
  assert.deepEqual(spareGear([gear('ring', 'accessory', { critChanceBonus: 0.09 }), gear('charm', 'accessory', { healingPowerBonus: 2 })]), []);
});

test('the Bag sorts by strength on request, keeps teammates’ gear last, and says how an item compares', () => {
  const worn = gear('worn', 'helmet', { defenseBonus: 3 });
  const items = [gear('new', 'helmet', { defenseBonus: 1 }), gear('mates', 'helmet', { defenseBonus: 9 }, { wornBy: 'Orla' }), gear('strong', 'helmet', { defenseBonus: 5 })];
  assert.deepEqual(ids(sortBag(items)), ['new', 'strong', 'mates']);
  assert.deepEqual(ids(sortBag(items, 'strong')), ['strong', 'new', 'mates']);
  assert.deepEqual(sortBag(items).map((item) => bagStatus(item, { helmet: worn }, 'frontline').note), ['Worse −2', 'Better +2', 'On Orla']);
  assert.equal(bagStatus(weapon('bow', 9, 'ranged'), {}, 'frontline').note, 'ranged');
});
