import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA_CONTENT, itemRewardProfileForArea } from '../src/content/AreaContentCatalog.js';
import { ItemGenerator } from '../src/domain/ItemGenerator.js';
import { seededRandom } from '../src/domain/SeededRandom.js';
import { betterGear, gearGain, loadoutStrength, spareGear } from '../src/domain/BagPolicy.js';
import { deriveCharacterStats } from '../src/domain/CharacterStatPolicy.js';
import { BIGGEST_SET_STEP, EQUIPMENT_SETS, equipmentSetOf, setBonusStats, wornSets } from '../src/domain/EquipmentSetPolicy.js';
import { EQUIPMENT_SLOTS } from '../src/domain/EquipmentSlotPolicy.js';
import { equipmentStrength } from '../src/domain/EquipmentStrengthPolicy.js';
import { SimulatedAdventurer } from '../src/domain/SimulatedAdventurer.js';
import { SHOP_OFFERS } from '../src/content/ShopCatalog.js';
import { GameService } from '../src/application/GameService.js';
import { InventoryService } from '../src/application/InventoryService.js';
import { TeamReader } from '../src/application/TeamReader.js';
import { TeamService } from '../src/application/TeamService.js';
import { SQLiteInventoryRepository } from '../src/infrastructure/SQLiteInventoryRepository.js';
import { SQLiteSimulatedAdventurerRepository } from '../src/infrastructure/SQLiteSimulatedAdventurerRepository.js';
import { compareItems, itemSet, setLines } from '../frontend/src/screens/presentation.js';
import { gameFixture, key } from './team-fixture.js';

const piece = (slot, materialFamily, stats = {}, extra = {}) => {
  const item = { sellValue: 5, id: `${slot}-${materialFamily}-${JSON.stringify(stats)}`, slot, materialFamily, ...stats, ...extra };
  return { ...item, strength: equipmentStrength(item) };
};
const guard = { weapon: piece('weapon', 'iron', { attackBonus: 2 }), armor: piece('armor', 'steel', { defenseBonus: 2 }), helmet: piece('helmet', 'steel', { defenseBonus: 2 }) };

test('every material belongs to one set, every bonus is worth what it says, and every set can be completed from drops', () => {
  const materials = EQUIPMENT_SETS.flatMap((set) => set.materials);
  assert.equal(new Set(materials).size, materials.length);
  for (const { bonuses } of EQUIPMENT_SETS) for (const { stats, strength } of bonuses) {
    assert.equal(equipmentStrength({ slot: 'weapon', ...stats }), strength);
    assert.ok(strength <= BIGGEST_SET_STEP);
  }
  const slots = new Map(EQUIPMENT_SETS.map((set) => [set, new Set()]));
  for (const area of AREA_CONTENT) for (const [rarity, options] of Object.entries(itemRewardProfileForArea(area.number).equipmentOptionsByRarity)) {
    if (area.rarityWeights[rarity]) for (const [slot, items] of Object.entries(options)) for (const item of items) slots.get(equipmentSetOf(item)).add(slot);
  }
  for (const [set, covered] of slots) assert.ok(covered.size >= 3, `${set.name} drops in ${[...covered]}`);
});

test('two pieces give the first bonus, three or more give both, and they are part of the stats', () => {
  const { weapon, armor, helmet } = guard;
  assert.deepEqual(wornSets({ weapon }).map(({ name, worn, active, next }) => [name, worn, active.length, next.pieces]), [['Guard', 1, 0, 2]]);
  assert.equal(deriveCharacterStats({ equipment: { weapon } }).defense, 2);
  assert.equal(deriveCharacterStats({ equipment: { weapon, armor } }).maxHp, 40 + 4);
  const full = deriveCharacterStats({ equipment: guard });
  assert.deepEqual([full.defense, full.maxHp, full.attack], [2 + 4 + 1, 40 + 4, 6 + 2]);
  assert.equal(deriveCharacterStats({ equipment: { ...guard, accessory: piece('accessory', 'silver') } }).maxHp, 44, 'a fourth piece adds nothing more');
  assert.deepEqual(setBonusStats({ weapon, boots: null }), { attackBonus: 0, defenseBonus: 0, maxHpBonus: 0, speedBonus: 0, critChanceBonus: 0 });
  assert.equal(deriveCharacterStats({ equipment: { boots: piece('boots', 'unknown-stuff') } }).defense, 2);
});

test('the Hero, the Bag, the saved HP and teammates all count the same bonus', () => {
  const f = gameFixture();
  const { repository, playerId } = f;
  const teams = new TeamService({ repository, now: f.now });
  // Bought and older items never stored a material. Their art tells it.
  const coat = SHOP_OFFERS.find((offer) => offer.sku === 'bronzeweave-coat').itemTemplate;
  const sword = SHOP_OFFERS.find((offer) => offer.sku === 'bronze-sword').itemTemplate;
  const ring = { ...coat, definitionId: 'old-ring', name: 'Old Ring', slot: 'accessory', maxHpBonus: 0, defenseBonus: 0, effect: { code: 'none', name: 'Plain', description: '' }, visualAssetId: 'item.copperloop-ring.v1' };
  const add = (suffix) => [sword, coat, ring].map((item, index) => repository.addItem(playerId, { ...item, id: `${suffix}-${index}`, source: 'shop' }));
  for (const item of add('hero')) teams.equip(playerId, { fighterId: playerId, itemId: item.id }, key());

  const { character } = new GameService({ repository, eventBus: { publish() {}, subscribe() {} } }).dashboard(playerId);
  const expected = { maxHp: 40 + 4 + 4, defense: 2 + 1 + 1 };
  const stats = ({ maxHp, defense }) => ({ maxHp, defense });
  assert.deepEqual(wornSets(character.equipment).map(({ name, worn }) => [name, worn]), [['Guard', 3]]);
  assert.deepEqual(stats(character.stats), expected);
  assert.equal(repository.getPlayer(playerId).maxHealth, expected.maxHp);
  assert.deepEqual(stats(new TeamReader({ repository }).hero(playerId)), expected);
  assert.equal(setLines(character.equipment)[0].bonus, '+4 Max HP, +1 Defense');

  const offer = teams.view(playerId).roster.offers.find((entry) => entry.price === 0);
  teams.hire(playerId, { offerId: offer.id }, key());
  const mate = () => teams.view(playerId).fighters.find((fighter) => fighter.kind === 'teammate');
  const bare = mate();
  for (const item of add('mate')) teams.equip(playerId, { fighterId: bare.id, itemId: item.id }, key());
  assert.deepEqual(stats(mate()), { maxHp: bare.maxHp + 8, defense: bare.defense + 2 });

  // Taking a piece off takes the bonus with it, and HP never stays above the new maximum.
  repository.setPlayerHealth(playerId, 48, new Date().toISOString());
  teams.unequip(playerId, { fighterId: playerId, slot: 'armor' }, key());
  const after = repository.getPlayer(playerId);
  assert.deepEqual([after.maxHealth, after.currentHealth], [44, 44]);
  f.close();
});

test('a rival in a set keeps the same stats through a save', () => {
  const f = gameFixture();
  const rivals = new SQLiteSimulatedAdventurerRepository({ database: f.repository.db });
  const equipment = Object.fromEntries(Object.entries(guard).map(([slot, item]) => [slot, { ...item, templateId: `rival-${slot}`, name: slot, rarity: 'rare', effects: ['none'], requiredLevel: 1, areaNumber: 1 }]));
  const rival = new SimulatedAdventurer({ id: 'rival-1', name: 'Vale', equipment });
  assert.equal(rival.stats.maxHp, 44);
  rivals.save(rival);
  assert.deepEqual(rivals.get('rival-1').adventurer.stats, rival.stats);
  f.close();
});

test('the best outfit is never weaker than what is worn, keeps a set that is worth it, and completes one', () => {
  const { weapon, armor, helmet } = guard;
  const slightly = piece('helmet', 'fire', { defenseBonus: 2, maxHpBonus: 2 });
  assert.equal(gearGain(slightly, guard), -0.5);
  assert.deepEqual(betterGear([weapon, armor, helmet, slightly], guard).changes, [], 'half a point does not pay for the lost bonus');
  const much = piece('helmet', 'fire', { defenseBonus: 5 });
  assert.deepEqual(betterGear([weapon, armor, helmet, much], guard).changes.map(({ item }) => item.id), [much.id]);

  const plain = piece('helmet', 'fire', { defenseBonus: 2, maxHpBonus: 2 });
  assert.deepEqual(betterGear([weapon, armor, plain, helmet], { weapon, armor, helmet: plain }).changes.map(({ item, before }) => [item.id, before.id]), [[helmet.id, plain.id]], 'a weaker item that completes a set can make the Hero stronger');
  // Spare gear may be sold, so a piece that could finish a set is only spare next to something clearly stronger.
  assert.deepEqual(spareGear([piece('helmet', 'fire', { defenseBonus: 5 }), piece('helmet', 'steel', { defenseBonus: 2 })]), []);
  assert.equal(spareGear([piece('helmet', 'fire', { defenseBonus: 7 }), piece('helmet', 'steel', { defenseBonus: 2 })]).length, 1);
});

test('against every possible outfit, the choice is the strongest', () => {
  for (let round = 0; round < 60; round += 1) {
    const rng = seededRandom(`outfit-${round}`);
    const generator = new ItemGenerator({ rng, idFactory: () => `i-${rng()}` });
    const items = Array.from({ length: 14 }, () => {
      const item = generator.generateReward(itemRewardProfileForArea(1 + Math.floor(rng() * 4)));
      return { ...item, strength: equipmentStrength(item) };
    });
    const worn = Object.fromEntries(EQUIPMENT_SLOTS.map((slot) => [slot, items.find((item) => item.slot === slot && rng() < 0.7) || null]));
    const outfits = EQUIPMENT_SLOTS.reduce((all, slot) => all.flatMap((outfit) => [worn[slot], ...items.filter((item) => item.slot === slot)].map((item) => ({ ...outfit, [slot]: item }))), [{}]);
    const { changes } = betterGear(items, worn);
    const chosen = loadoutStrength({ ...worn, ...Object.fromEntries(changes.map(({ slot, item }) => [slot, item])) });
    assert.ok(Math.abs(chosen - Math.max(...outfits.map(loadoutStrength))) < 0.01, `round ${round}`);
    assert.ok(chosen >= loadoutStrength(worn));
  }
});

test('the server wears that same choice', () => {
  const f = gameFixture();
  const { repository, playerId } = f;
  for (const slot of EQUIPMENT_SLOTS) for (const seed of ['one', 'two', 'three']) f.giveItem(slot, playerId, seed);
  const game = new GameService({ repository, eventBus: { publish() {}, subscribe() {} } });
  const service = new InventoryService({ gameRepository: repository, inventoryRepository: new SQLiteInventoryRepository({ database: repository.db }), eventBus: { publish() {} } });
  const before = game.dashboard(playerId);
  const shown = betterGear(before.inventory, before.character.equipment, before.character.combatLoadout.profileCode).changes;
  assert.deepEqual(service.wearBest(playerId, key()).view.worn.map(({ item }) => item.id), shown.map(({ item }) => item.id));
  const after = game.dashboard(playerId).character;
  assert.deepEqual(betterGear(before.inventory, after.equipment, after.combatLoadout.profileCode).changes, []);
  f.close();
});

test('the Bag says what a set gives now, what comes next, and what a swap wins or loses', () => {
  const { weapon, armor, helmet } = guard;
  assert.deepEqual(setLines({ weapon }), []);
  assert.deepEqual(setLines({ weapon, armor }), [{ id: 'guard', name: 'Guard', worn: 2, bonus: '+4 Max HP', next: '3 pieces: +1 Defense' }]);
  assert.deepEqual(itemSet(helmet, { weapon, armor }), { name: 'Guard', worn: 3, bonuses: [{ pieces: 2, text: '+4 Max HP', on: true }, { pieces: 3, text: '+1 Defense', on: true }] });
  assert.deepEqual(compareItems(helmet, null, { weapon, armor }).map(({ label, text }) => [label, text]), [['Defense', '+3']]);
  assert.deepEqual(compareItems(piece('helmet', 'fire', { defenseBonus: 2 }), helmet, guard).map(({ label, text }) => [label, text]), [['Defense', '−1']]);
});
