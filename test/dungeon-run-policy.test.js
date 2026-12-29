import assert from 'node:assert/strict';
import test from 'node:test';
import { planTeamHealing } from '../src/domain/RunHealingPolicy.js';
import { areaLineups, hero, LINEUPS, mate, playRun, summarize } from '../scripts/simulate-dungeon-runs.mjs';
import { modernCharacterAssets } from '../public/character-asset-policy.js';
import { projectCombatLoadout } from '../src/domain/CombatLoadoutPolicy.js';
import { RUN_DUNGEONS } from '../src/content/RunDungeonCatalog.js';
import { FRAYED_HOLLOW_RUN as content } from '../src/content/FrayedHollowRunContent.js';
import { isModernCharacterAssetId, visualAsset } from '../src/content/VisualAssetCatalog.js';
import { simulateArenaCombat } from '../src/domain/ArenaCombatEngine.js';
import { AUTOMATIC_BATTLE_SKILLS } from '../src/domain/AutomaticBattleSkillCatalog.js';
import { generateDungeonMap, openNodeIds } from '../src/domain/DungeonMapPolicy.js';
import {
  buyOffer, chooseCard, chooseNode, continueRun, createRun, drinkPotion, goldShares, leaveRun, placeTeam, resolveFight, restTeam, runCombatants, RUN_RULES, setReady,
} from '../src/domain/DungeonRunPolicy.js';
import { drawCards, publicCard, runCard, RUN_CARDS } from '../src/domain/RunCardCatalog.js';
import { seededRandom } from '../src/domain/SeededRandom.js';
import { deriveCharacterStats } from '../src/domain/CharacterStatPolicy.js';

let itemSerial = 0;
const context = { content, battleId: 'battle', createItem: () => ({ id: `item-${itemSerial += 1}`, name: 'Test Blade', slot: 'weapon', visualAssetId: 'item.repair-kit.v1' }) };
const solo = [{ playerId: 'sim', name: 'Ada' }];
const pair = [...solo, { playerId: 'p2', name: 'Ben' }];
const strong = (fighter) => ({ ...fighter, attack: 60, defense: 40 });
const weak = (fighter) => ({ ...fighter, hp: 1, attack: 1, defense: 0 });
const newRun = ({ team = [hero(), mate('tower-guard'), mate('wall-archer')], players = solo, seed = 'seed' } = {}) => createRun({ id: 'run', seed, content, players, team });
/** Puts a run at the first stop of a type without playing up to it. */
function at(state, type, phase = type) {
  const stop = state.map.nodes.find((node) => node.type === type);
  return { ...structuredClone(state), currentNodeId: stop.id, phase };
}
const throwsCode = (run, code) => assert.throws(run, (error) => error.code === code || assert.fail(`${error.code}: ${error.message}`));

test('maps are deterministic, fully connected, and always hold two elites, a shop, a rest, and one boss', () => {
  const shapes = new Set();
  for (let index = 0; index < 300; index += 1) {
    const map = generateDungeonMap({ seed: `map-${index}`, groups: content.groups });
    assert.deepEqual(map, generateDungeonMap({ seed: `map-${index}`, groups: content.groups }));
    const byId = new Map(map.nodes.map((node) => [node.id, node]));
    const count = (type) => map.nodes.filter((node) => node.type === type).length;
    assert.equal(map.rows, 8);
    assert.equal(count('elite'), 2);
    assert.equal(count('boss'), 1);
    assert.ok(count('shop') >= 1 && count('rest') >= 1);
    const entered = new Set(map.nodes.flatMap((node) => node.next));
    for (const node of map.nodes) {
      assert.equal(node.next.length > 0, node.type !== 'boss', `${node.id} leads onward`);
      assert.ok(node.next.every((id) => byId.get(id).row === node.row + 1));
      assert.ok(node.row === 0 || entered.has(node.id), `${node.id} can be reached`);
      assert.equal(new Set(node.next).size, node.next.length);
    }
    for (const left of map.nodes) for (const right of map.nodes) {
      if (left.row !== right.row || left.col >= right.col || !left.next.length) continue;
      assert.ok(Math.max(...left.next.map((id) => byId.get(id).col)) <= Math.min(...right.next.map((id) => byId.get(id).col)), 'paths never cross');
    }
    shapes.add(JSON.stringify(map));
  }
  assert.ok(shapes.size > 250, 'seeds give different maps');
});

test('run content uses existing art, known skills, and at most three enemies', () => {
  for (const enemy of Object.values(content.enemies)) {
    assert.ok(isModernCharacterAssetId(enemy.visualAssetId, enemy.visualAssetId.split('.')[0]), enemy.visualAssetId);
    assert.ok(AUTOMATIC_BATTLE_SKILLS[enemy.skillCode], enemy.skillCode);
  }
  for (const group of Object.values(content.groups).flat()) {
    assert.ok(group.enemyIds.length <= 3 && group.enemyIds.every((id) => content.enemies[id]), group.id);
  }
  const shop = chooseNode({ ...at(newRun(), 'fight', 'map'), currentNodeId: newRun().map.nodes.find((node) => node.next.some((id) => newRun().map.nodes.find((next) => next.id === id).type === 'shop')).id }, 'sim', newRun().map.nodes.find((node) => node.type === 'shop').id, context);
  assert.ok(shop.shop.offers.every((offer) => visualAsset(offer.visualAssetId)));
});

test('a run moves through its phases and refuses commands from the wrong one', () => {
  let state = newRun({ team: [hero(), mate('tower-guard')].map(strong) });
  assert.equal(state.phase, 'map');
  throwsCode(() => resolveFight(state, 'sim', context), 'wrong_phase');
  throwsCode(() => chooseNode(state, 'sim', 'r5c0', context), 'node_not_open');
  const [first] = openNodeIds(state.map, null, 'map');
  state = chooseNode(state, 'sim', first, context);
  assert.equal(state.phase, 'prepare');
  throwsCode(() => chooseNode(state, 'sim', first, context), 'wrong_phase');
  throwsCode(() => setReady(state, 'sim', true), 'solo_run');
  state = resolveFight(state, 'sim', context).state;
  assert.equal(state.phase, 'map');
  assert.ok(state.loot.gold > 0);
  assert.deepEqual(state.cardChoices, [], 'ordinary fights give no card');
  assert.deepEqual(openNodeIds(state.map, state.currentNodeId, 'map'), state.map.nodes.find((node) => node.id === first).next);
  throwsCode(() => restTeam(state, 'sim', 'heal'), 'wrong_phase');
  throwsCode(() => continueRun(state, 'sim'), 'wrong_phase');
});

test('an elite win offers three different cards; one can be taken or skipped', () => {
  const won = resolveFight(at(newRun({ team: [hero(), mate('tower-guard')].map(strong) }), 'elite', 'prepare'), 'sim', context).state;
  assert.equal(won.phase, 'card');
  assert.equal(new Set(won.cardChoices).size, 3);
  assert.equal(won.loot.items.length, 1, 'elites always drop equipment');
  throwsCode(() => chooseCard(won, 'sim', 'not-offered'), 'invalid_card');
  assert.deepEqual(chooseCard(won, 'sim', won.cardChoices[1]).cards, [won.cardChoices[1]]);
  const skipped = chooseCard(won, 'sim', null);
  assert.deepEqual([skipped.cards, skipped.phase], [[], 'map']);
});

test('the boss win ends the run and a lost fight ends it for everyone', () => {
  const won = resolveFight(at(newRun({ team: [hero(), mate('tower-guard')].map(strong) }), 'boss', 'prepare'), 'sim', context).state;
  assert.deepEqual([won.status, won.phase], ['won', 'finished']);
  const lost = resolveFight(at(newRun({ team: [hero(), mate('tower-guard')].map(weak) }), 'boss', 'prepare'), 'sim', context);
  assert.deepEqual([lost.state.status, lost.state.phase], ['lost', 'finished']);
  assert.deepEqual(lost.dead.map((fighter) => fighter.kind), ['teammate'], 'the Hero is never dead');
  assert.equal(lost.state.team[0].hp, 0);
  throwsCode(() => leaveRun(lost.state), 'wrong_phase');
});

/** The Hero alone wins while the others are certain to fall first. */
const fragileTeam = () => {
  const guard = { ...mate('tower-guard'), hp: 1, defense: 0, attack: 1, position: { x: 3, y: 5 } };
  guard.equipment = { ...guard.equipment, armor: { id: 'worn-armor', name: 'Worn Coat', slot: 'armor' } };
  return [{ ...strong(hero()), attack: 12, position: { x: 7, y: 7 } }, guard];
};

test('a teammate at 0 HP in a won fight dies for good and their equipment becomes loot', () => {
  const { state, dead } = resolveFight(at(newRun({ team: fragileTeam() }), 'fight', 'prepare'), 'sim', context);
  assert.equal(state.status, 'active');
  assert.deepEqual(dead.map((fighter) => fighter.id), ['tower-guard']);
  assert.deepEqual(state.fallen.map((fighter) => fighter.id), ['tower-guard']);
  assert.deepEqual(state.team.map((fighter) => fighter.id), ['sim']);
  assert.deepEqual(state.loot.items.filter((entry) => entry.recovered).map((entry) => [entry.item.id, entry.ownerPlayerId]), [['worn-armor', 'sim']]);
  assert.deepEqual(state.lastBattle.deaths, ['tower-guard']);
});

test('a Hero at 0 HP in a won fight returns with 20% HP', () => {
  const fallingHero = { ...hero(), hp: 1, defense: 0, attack: 1, position: { x: 3, y: 5 } };
  const { state } = resolveFight(at(newRun({ team: [fallingHero, { ...strong(mate('tower-guard')), attack: 12, position: { x: 7, y: 7 } }] }), 'fight', 'prepare'), 'sim', context);
  assert.equal(state.status, 'active');
  assert.equal(state.team[0].hp, Math.floor(fallingHero.maxHp * RUN_RULES.heroReturnPercent / 100));
});

test('Second Chance saves one teammate once, and only in a win', () => {
  const saved = resolveFight({ ...at(newRun({ team: fragileTeam() }), 'fight', 'prepare'), cards: ['second-chance'] }, 'sim', context);
  assert.deepEqual(saved.dead, []);
  assert.equal(saved.state.team.find((fighter) => fighter.id === 'tower-guard').hp, 1);
  const again = resolveFight({ ...at(saved.state, 'fight', 'prepare'), cards: ['second-chance'] }, 'sim', context);
  assert.equal(again.dead.length, 1);
});

test('there are at least 15 cards with unique ids, plain text, and a real effect', () => {
  assert.ok(RUN_CARDS.length >= 15);
  assert.equal(new Set(RUN_CARDS.map((card) => card.id)).size, RUN_CARDS.length);
  for (const card of RUN_CARDS) {
    assert.deepEqual(Object.keys(publicCard(card.id)), ['id', 'name', 'description', 'rarity']);
    assert.ok(card.modifier || card.enemyModifier || card.healAfterWinPercent || card.savesTeammateOnce || card.goldPercent, card.id);
  }
  const random = seededRandom('draw');
  assert.deepEqual(drawCards(RUN_CARDS.slice(1).map((card) => card.id), 3, random), [RUN_CARDS[0].id], 'never offers a card twice');
});

test('formation cards depend on where fighters stand, and tactics cards change enemies', () => {
  const base = at(newRun({ team: [{ ...hero(), position: { x: 3, y: 5 } }, { ...mate('tower-guard'), position: { x: 4, y: 5 } }, { ...mate('wall-archer'), position: { x: 0, y: 7 } }] }), 'fight', 'prepare');
  const stats = (cards) => runCombatants({ ...base, cards }, content);
  const gain = (cardId, stat) => stats([cardId]).players.map((unit, index) => Math.round((unit[stat] - stats([]).players[index][stat]) * 100) / 100);
  assert.deepEqual(gain('hold-the-line', 'defense'), [3, 3, 0]);
  assert.deepEqual(gain('back-row-drills', 'attack'), [0, 0, 4]);
  assert.deepEqual(gain('shoulder-to-shoulder', 'defense'), [2, 2, 0]);
  assert.deepEqual(gain('lone-wolf', 'attack'), [0, 0, 4]);
  assert.deepEqual(gain('flankers', 'speed'), [0, 0, 3]);
  assert.deepEqual(gain('reckless-charge', 'defense'), [-2, -2, 0]);
  const hunters = at({ ...base, map: { ...base.map, nodes: base.map.nodes.map((node) => (node.type === 'fight' ? { ...node, groupId: 'bat-pair' } : node)) } }, 'fight', 'prepare');
  assert.deepEqual(runCombatants(hunters, content).enemies.map((enemy) => enemy.targetingProfile), ['backline', 'backline']);
  assert.deepEqual(runCombatants({ ...hunters, cards: ['challenge'] }, content).enemies.map((enemy) => enemy.targetingProfile), ['nearest', 'nearest']);
});

test('every card can be used together in a real fight without breaking engine limits', () => {
  const state = { ...at(newRun(), 'boss', 'prepare'), cards: RUN_CARDS.map((card) => card.id), trainedAttack: 6 };
  assert.doesNotThrow(() => resolveFight(state, 'sim', context));
});

test('the shop takes only Gold found in the run, sells each offer once, and healing needs a wound', () => {
  const shopNode = newRun().map.nodes.find((node) => node.type === 'shop');
  const before = newRun().map.nodes.find((node) => node.next.includes(shopNode.id));
  const poor = chooseNode({ ...newRun(), currentNodeId: before.id }, 'sim', shopNode.id, context);
  assert.deepEqual(poor.shop.offers.map((offer) => offer.kind), ['card', 'card', 'heal', 'item']);
  throwsCode(() => buyOffer(poor, 'sim', 'team-meal'), 'insufficient_gold');
  const rich = { ...poor, loot: { ...poor.loot, gold: 100 } };
  throwsCode(() => buyOffer(rich, 'sim', 'team-meal'), 'already_healthy');
  throwsCode(() => buyOffer(rich, 'sim', 'nothing'), 'invalid_offer');
  const [card] = rich.shop.offers;
  const bought = buyOffer(rich, 'sim', card.sku).state;
  assert.equal(bought.loot.gold, 100 - card.price);
  assert.deepEqual(bought.cards, [card.cardId]);
  throwsCode(() => buyOffer(bought, 'sim', card.sku), 'already_sold');
  const gear = buyOffer(rich, 'sim', rich.shop.offers[3].sku).state;
  assert.equal(gear.loot.items.length, 1);
  assert.deepEqual([continueRun(bought, 'sim').phase, continueRun(bought, 'sim').shop], ['map', null]);
});

test('resting heals or trains once, then returns to the map', () => {
  const resting = at(newRun({ team: [{ ...hero(), hp: 10 }] }), 'rest');
  const healed = restTeam(resting, 'sim', 'heal');
  assert.equal(healed.state.team[0].hp, 10 + Math.floor(resting.team[0].maxHp * RUN_RULES.restHealPercent / 100));
  assert.equal(healed.state.phase, 'map');
  const trained = restTeam(resting, 'sim', 'train').state;
  const attack = (state) => runCombatants(at(state, 'fight', 'prepare'), content).players[0].attack;
  assert.equal(attack(trained), attack(resting) + RUN_RULES.trainAttack);
  throwsCode(() => restTeam(resting, 'sim', 'nap'), 'invalid_choice');
});

test('potions are limited per run and never waste a full fighter', () => {
  let state = newRun({ team: [{ ...hero(), hp: 1 }, mate('tower-guard')] });
  throwsCode(() => drinkPotion(state, 'sim', 'tower-guard', { heal: 8 }), 'already_healthy');
  for (let use = 0; use < RUN_RULES.potionsPerPlayer; use += 1) state = drinkPotion(state, 'sim', 'sim', { heal: 8 }).state;
  assert.equal(state.team[0].hp, 25);
  throwsCode(() => drinkPotion(state, 'sim', 'sim', { heal: 8 }), 'no_potions_left');
});

test('with two players the leader decides, each places their own, and both must be ready', () => {
  const partner = { ...hero(), id: 'p2', ownerPlayerId: 'p2', name: 'Ben' };
  let state = newRun({ players: pair, team: [strong(hero()), strong(partner)] });
  const [first] = openNodeIds(state.map, null, 'map');
  throwsCode(() => chooseNode(state, 'p2', first, context), 'leader_only');
  state = chooseNode(state, 'sim', first, context);
  throwsCode(() => placeTeam(state, 'p2', { sim: { x: 0, y: 7 } }), 'invalid_formation');
  throwsCode(() => resolveFight(state, 'sim', context), 'not_ready');
  state = setReady(state, 'p2', true);
  state = placeTeam(state, 'sim', { sim: { x: 0, y: 7 } });
  assert.equal(state.players[1].ready, false, 'moving someone asks both players again');
  state = setReady(setReady(state, 'p2', true), 'sim', true);
  assert.equal(resolveFight(state, 'p2', context).state.status, 'active', 'either player can start once both are ready');
  assert.deepEqual([...goldShares({ ...state, loot: { ...state.loot, gold: 9 } })], [['sim', 5], ['p2', 4]]);
});

test('position targeting: enemies hit the closest fighter or hunt the back row, and stay on target', () => {
  const unit = (id, position, extra = {}) => [{ id, name: id, hp: 200, maxHp: 200, attack: 4, defense: 0, speed: 10, ...extra }, position];
  const fight = (targetingProfile) => {
    const [front, frontAt] = unit('front', { x: 3, y: 5 });
    const [back, backAt] = unit('back', { x: 3, y: 7 });
    const [enemy, enemyAt] = unit('enemy', { x: 3, y: 2 }, { targetingProfile, combatProfileCode: 'frontline' });
    const { replay } = simulateArenaCombat({ players: [front, back], enemies: [enemy], placements: { front: frontAt, back: backAt, enemy: enemyAt }, seed: 'target', durationMs: 10_000 });
    return new Set(replay.events.filter((event) => event.actorId === 'enemy' && event.damageEvents?.length).map((event) => event.targetId));
  };
  assert.deepEqual([...fight('nearest')], ['front']);
  assert.deepEqual([...fight('backline')], ['back']);
});

test('healers tire only where a fight asks for it', () => {
  const heals = (healingFatigue) => {
    const healer = { id: 'healer', name: 'Healer', hp: 40, maxHp: 40, attack: 6, defense: 30, speed: 10, combatProfileCode: 'healer', ...(healingFatigue ? { healingFatigue } : {}) };
    const tank = { id: 'tank', name: 'Tank', hp: 100, maxHp: 1000, attack: 1, defense: 30, speed: 10 };
    const enemy = { id: 'enemy', name: 'Enemy', hp: 9000, maxHp: 9000, attack: 1, defense: 0, speed: 10 };
    const { replay } = simulateArenaCombat({ players: [healer, tank], enemies: [enemy], seed: 'heal', durationMs: 8000 });
    return replay.events.filter((event) => event.actorId === 'healer' && !event.skillId).flatMap((event) => event.healingEvents || []).filter((event) => event.targetId === 'tank').map((event) => event.healing);
  };
  const steady = heals(0);
  assert.equal(new Set(steady).size, 1);
  const tired = heals(2);
  assert.equal(tired[0], steady[0]);
  assert.ok(tired.at(-1) < tired[0] && tired.at(-1) >= 1);
});

test('the same seed and choices replay the same run', () => {
  const lineup = LINEUPS['Prepared team'];
  assert.deepEqual(playRun({ seed: 'same', lineup }), playRun({ seed: 'same', lineup }));
});

test('balance guard: preparation, formation, and traits decide runs, and no lineup is safe by default', () => {
  const wins = (name, runs = 16) => summarize(LINEUPS[name], runs).winPercent;
  assert.ok(wins('Unprepared solo Hero', 8) === 0);
  assert.ok(wins('Hero + 3 free recruits', 12) <= 20);
  const prepared = summarize(LINEUPS['Prepared team'], 16);
  assert.ok(prepared.winPercent >= 35 && prepared.winPercent <= 80, `prepared ${prepared.winPercent}%`);
  assert.ok(prepared.winsWithDeathPercent >= 20, `deaths ${prepared.winsWithDeathPercent}%`);
  assert.ok(wins('Prepared, bad formation') <= prepared.winPercent - 15);
  assert.ok(wins('Prepared, no traits') <= prepared.winPercent - 15);
});

test('simulated fighters use the canonical character stats', () => {
  assert.equal(hero().maxHp, deriveCharacterStats({ baseAttack: 6, maxHealth: 40 }).maxHp);
  assert.equal(runCard('challenge').name, 'Challenge');
});

test('every Dungeon is complete: known art and skills, a job for each enemy, and groups that exist', () => {
  assert.deepEqual(RUN_DUNGEONS.map((dungeon) => dungeon.areaNumber), [1, 1, 2, 3, 4]);
  for (const dungeon of RUN_DUNGEONS) {
    const used = new Set(Object.values(dungeon.groups).flat().flatMap((group) => group.enemyIds));
    assert.deepEqual([...used].sort(), Object.keys(dungeon.enemies).sort(), `${dungeon.id} uses every enemy it defines`);
    assert.ok(Object.values(dungeon.groups).flat().every((group) => group.enemyIds.length <= 3));
    for (const enemy of Object.values(dungeon.enemies)) {
      assert.ok(modernCharacterAssets(enemy.isBoss ? 'boss' : 'mob').some((asset) => asset.id === enemy.visualAssetId), `${enemy.id} has current art`);
      assert.equal(projectCombatLoadout({ combatant: enemy }).signatureSkill?.id, enemy.skillCode, `${enemy.id} has a known skill`);
    }
  }
});

test('each Area Dungeon is a fair but risky fight for two prepared players, and no place to go under-levelled', () => {
  for (const content of RUN_DUNGEONS.filter((dungeon) => dungeon.mustBeInArea)) {
    const lineups = areaLineups(content);
    const { winPercent } = summarize(lineups['Two prepared players'], 12, { content });
    assert.ok(winPercent >= 25 && winPercent <= 90, `${content.id} wins ${winPercent}%`);
    assert.ok(summarize(lineups['Two, no teammates'], 6, { content }).winPercent <= 20, `${content.id} is not for two bare Heroes`);
  }
});

test('healing the team wastes nothing and uses the fewest potions', () => {
  const fighter = (id, missing) => ({ id, hp: 100 - missing, maxHp: 100 });
  const plan = (missing, potions, uses = 9) => planTeamHealing({ team: missing.map((hurt, index) => fighter(`f${index}`, hurt)), potions, uses }).map(({ fighterId, potionId }) => `${fighterId}:${potionId}`);
  const small = { id: 'small', heal: 8, quantity: 9 };
  const big = { id: 'big', heal: 40, quantity: 1 };
  assert.deepEqual(plan([0, 0], [small]), []);
  assert.deepEqual(plan([3], [small]), [], 'a scratch is not worth a potion');
  assert.deepEqual(plan([8, 40], [small, big]), ['f1:big', 'f0:small']);
  assert.deepEqual(plan([60, 40], [small, big]).slice(0, 1), ['f1:big'], 'the big one goes where it finishes the job');
  assert.deepEqual(plan([8], [{ ...big, heal: 12 }, small]), ['f0:small'], 'the smaller one is enough');
  assert.equal(plan([50, 50], [small], 3).length, 3, 'never more than the run allows');
  assert.equal(plan([50], [{ ...small, quantity: 2 }]).length, 2);
  assert.deepEqual(planTeamHealing({ team: [{ id: 'gone', hp: 0, maxHp: 30 }], potions: [small], uses: 3 }), []);
});
