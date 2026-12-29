import { createHash } from 'node:crypto';
import { simulateArenaCombat } from './ArenaCombatEngine.js';
import { generateDungeonMap, openNodeIds } from './DungeonMapPolicy.js';
import { fighterCombatant } from './FighterPolicy.js';
import { bossHelperId, levelRules, levelStrength, runLevel } from './DungeonLevelPolicy.js';
import { drawCards, publicCard, runCard } from './RunCardCatalog.js';
import { assignRoomEvents, roomEventOptions, roomEventResult } from './RunRoomEventPolicy.js';
import { seededRandom } from './SeededRandom.js';
import { addCombatModifier } from './TeamCombatModifierPolicy.js';
import { placeFighters, resolveTeamFormation } from './TeamFormationPolicy.js';
import { applyTeamTraits } from './TraitPolicy.js';

export const RUN_RULES = Object.freeze({
  heroReturnPercent: 20,
  restHealPercent: 50,
  trainAttack: 2,
  potionsPerPlayer: 3,
  cardChoices: 3,
  prices: Object.freeze({ common: 14, uncommon: 20, rare: 28, item: 22, meal: 12 }),
  mealHealPercent: 30,
  /** Healers tire: each basic heal in a fight restores this much less than the last. */
  healingFatigue: 2,
});

const MAX_MANA = 100;
const FIGHTS = new Set(['fight', 'elite', 'boss']);

export function runError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

const next = (state) => structuredClone(state);
const living = (state) => state.team.filter((fighter) => fighter.hp > 0);
const leaderOf = (state) => state.players.find((player) => player.leader);
const playerIn = (state, playerId) => state.players.find((player) => player.playerId === playerId);
const node = (state, nodeId) => state.map.nodes.find((candidate) => candidate.id === nodeId);
const percentOf = (value, percent) => Math.max(1, Math.floor((value * percent) / 100));
/** What a stop gives back of a percent of HP: the last level halves it. */
const healingAt = (state, percent) => Math.floor((percent * levelRules(runLevel(state)).healingPercent) / 100);
const heldCards = (state) => state.cards.map(runCard);

function requirePhase(state, phases, message) {
  if (!phases.includes(state.phase)) throw runError('wrong_phase', message);
}

function requireLeader(state, playerId) {
  if (leaderOf(state).playerId !== playerId) throw runError('leader_only', `${leaderOf(state).name} leads this run and makes that choice.`);
}

/** `bossRage` is the extra percent of HP and Attack a boss that keeps winning brings to this run. */
export function createRun({ id, seed, content, players, team, bossRage = 0, level = 1 }) {
  return {
    id,
    seed,
    dungeonId: content.id,
    level,
    bossRage,
    status: 'active',
    phase: 'map',
    map: assignRoomEvents(generateDungeonMap({ seed, groups: content.groups, moreElites: levelRules(level).moreElites }), { seed, groups: content.groups }),
    currentNodeId: null,
    visited: [],
    players: players.map(({ playerId, name }, index) => ({ playerId, name, leader: index === 0, ready: players.length === 1, potionsUsed: 0 })),
    team: resolveTeamFormation(team),
    fallen: [],
    cards: [],
    cardChoices: [],
    shop: null,
    trainedAttack: 0,
    secondChanceUsed: false,
    loot: { gold: 0, experience: 0, items: [] },
    lastBattle: null,
  };
}

/** The exact enemies waiting at a stop, scaled by how deep it is and by the run's level. */
export function enemiesAt(state, nodeId, content, groupId = node(state, nodeId)?.groupId) {
  const stop = node(state, nodeId);
  if (!groupId) return [];
  const group = Object.values(content.groups).flat().find((candidate) => candidate.id === groupId);
  const { hpPercent, attackEvery, attackStep = 1 } = content.rowScaling;
  const { skillsReady, bossHelper } = levelRules(runLevel(state));
  const strengthPercent = levelStrength(content, runLevel(state));
  const enemyIds = stop.type === 'boss' && bossHelper ? [...group.enemyIds, bossHelperId(content)] : group.enemyIds;
  return enemyIds.map((enemyId, index) => {
    const definition = content.enemies[enemyId];
    const strength = (1 + (definition.isBoss ? state.bossRage || 0 : 0) / 100) * (1 + strengthPercent / 100);
    const hp = Math.round(definition.hp * (1 + (stop.row * hpPercent) / 100) * strength);
    return {
      ...definition,
      definitionId: definition.id,
      id: `${stop.id}:${index + 1}:${definition.id}`,
      displayName: definition.name,
      hp,
      maxHp: hp,
      attack: Math.round((definition.attack + Math.floor(stop.row / attackEvery) * attackStep) * strength),
      ...(skillsReady ? { mana: MAX_MANA } : {}),
      tags: definition.isBoss ? ['boss'] : [],
    };
  });
}

export function chooseNode(state, playerId, nodeId, { content, createItem }) {
  requireLeader(state, playerId);
  requirePhase(state, ['map'], 'Finish this stop before choosing the next one.');
  if (!openNodeIds(state.map, state.currentNodeId, state.phase).includes(nodeId)) {
    throw runError('node_not_open', 'You cannot reach that stop from here.');
  }
  const after = next(state);
  const stop = node(after, nodeId);
  after.currentNodeId = nodeId;
  after.phase = FIGHTS.has(stop.type) ? 'prepare' : stop.type;
  if (after.players.length > 1) for (const player of after.players) player.ready = false;
  if (stop.type === 'shop') after.shop = stockShop(after, content, createItem);
  return after;
}

/** Percent of max HP that a rest and a Team Meal give back in this run. */
export const restHealing = (state) => ({ rest: healingAt(state, RUN_RULES.restHealPercent), meal: healingAt(state, RUN_RULES.mealHealPercent) });

/** A potion as it works in this run. */
export const potionInRun = (state, potion) => ({ ...potion, heal: Math.max(1, healingAt(state, potion.heal)) });

function stockShop(state, content, createItem) {
  const random = seededRandom(`${state.seed}:shop:${state.currentNodeId}`);
  // Later Areas pay more Gold per fight, so their shops ask for more.
  const mealPercent = restHealing(state).meal;
  const prices = Object.fromEntries(Object.entries(RUN_RULES.prices).map(([kind, price]) => [kind, Math.round(price * (content.priceMultiplier || 1))]));
  const item = createItem({ random, content });
  return {
    offers: [
      ...drawCards(state.cards, 2, random).map((cardId) => {
        const { name, rarity } = publicCard(cardId);
        return { sku: `card-${cardId}`, name, price: prices[rarity], kind: 'card', sold: false, visualAssetId: 'item.honey-rune-tome.v1', cardId };
      }),
      { sku: 'team-meal', name: `Team Meal · +${mealPercent}% HP`, price: prices.meal, kind: 'heal', healPercent: mealPercent, sold: false, visualAssetId: 'item.ember-stew.v1' },
      { sku: `item-${state.currentNodeId}`, name: item.name, price: prices.item, kind: 'item', sold: false, visualAssetId: item.visualAssetId, item },
    ],
  };
}

export function placeTeam(state, playerId, placements) {
  requirePhase(state, ['map', 'prepare'], 'You can move fighters on the map or before a fight.');
  const after = next(state);
  after.team = placeFighters(after.team, placements, playerId);
  // A partner who was ready agreed to the old formation.
  if (after.players.length > 1) for (const player of after.players) player.ready = false;
  return after;
}

export function setReady(state, playerId, ready) {
  requirePhase(state, ['prepare'], 'You can get ready once a fight is chosen.');
  if (state.players.length === 1) throw runError('solo_run', 'You are alone in this run. Start the fight when you like.');
  if (typeof ready !== 'boolean') throw runError('invalid_ready', 'Choose ready or not ready.');
  const after = next(state);
  playerIn(after, playerId).ready = ready;
  return after;
}

function applyCards(state, combatants, fighters) {
  const cards = heldCards(state);
  return combatants.map((combatant, index) => {
    const context = { fighter: fighters[index], team: fighters };
    const trained = addCombatModifier(combatant, { attack: state.trainedAttack });
    return cards.reduce((current, held) => addCombatModifier(current, held.modifier?.(context)), trained);
  });
}

export function runCombatants(state, content) {
  const fighters = living(state);
  const enemyChanges = heldCards(state).map((held) => held.enemyModifier).filter(Boolean);
  const tiring = (combatant) => ({ ...combatant, healingFatigue: RUN_RULES.healingFatigue });
  return {
    players: applyCards(state, applyTeamTraits(fighters.map(fighterCombatant), fighters), fighters).map(tiring),
    enemies: enemiesAt(state, state.currentNodeId, content).map((enemy) => tiring(Object.assign(enemy, ...enemyChanges))),
    placements: Object.fromEntries(fighters.map((fighter) => [fighter.id, fighter.position])),
  };
}

/**
 * Resolves the chosen fight: simulation, deaths, rewards, and what comes next.
 * Only a win keeps the run alive; a fight that hits the time limit is a loss.
 */
export function resolveFight(state, playerId, { content, battleId, createItem }) {
  requirePhase(state, ['prepare'], 'Choose a fight on the map first.');
  const waiting = state.players.find((player) => !player.ready);
  if (waiting) throw runError('not_ready', waiting.playerId === playerId ? 'Get ready first.' : `Waiting for ${waiting.name} to get ready.`);

  const after = next(state);
  const stop = node(after, after.currentNodeId);
  const seed = `${after.seed}:fight:${stop.id}`;
  // Replays reach the browser. A hash keeps the run seed, and so later shops and cards, secret.
  const battleSeed = createHash('sha256').update(seed).digest('hex').slice(0, 32);
  const battle = simulateArenaCombat({
    ...runCombatants(after, content),
    seed: battleSeed,
    context: { activity: 'dungeon', battleId: battleSeed, dungeonId: content.id, dungeonName: content.name, roomIndex: stop.row, stopType: stop.type },
  });
  const won = battle.outcome === 'victory';
  const hpAfter = new Map(battle.combatants.map((unit) => [unit.id, unit.hp]));
  const hpBefore = after.team.reduce((sum, fighter) => sum + fighter.hp, 0);
  for (const fighter of after.team) fighter.hp = hpAfter.get(fighter.id);

  const cards = heldCards(after);
  if (won) {
    const saved = !after.secondChanceUsed && cards.some((held) => held.savesTeammateOnce)
      && after.team.find((fighter) => fighter.kind === 'teammate' && fighter.hp <= 0);
    if (saved) {
      saved.hp = 1;
      after.secondChanceUsed = true;
    }
    for (const fighter of after.team) {
      if (fighter.kind === 'hero' && fighter.hp <= 0) fighter.hp = percentOf(fighter.maxHp, RUN_RULES.heroReturnPercent);
    }
  }
  const dead = after.team.filter((fighter) => fighter.kind === 'teammate' && fighter.hp <= 0);
  after.fallen.push(...dead);
  after.team = after.team.filter((fighter) => !dead.includes(fighter));
  for (const fighter of dead) {
    for (const item of Object.values(fighter.equipment)) {
      if (item) after.loot.items.push({ item, ownerPlayerId: fighter.ownerPlayerId, recovered: true });
    }
  }
  const hpLost = Math.max(0, hpBefore - after.team.reduce((sum, fighter) => sum + fighter.hp, 0));

  const rewards = { gold: 0, experience: 0, items: [] };
  if (won) {
    const random = seededRandom(`${seed}:rewards`);
    const table = content.rewards[stop.type];
    const goldPercent = 100 + cards.reduce((sum, held) => sum + (held.goldPercent || 0), 0);
    const { payPercent, bossItems } = levelRules(runLevel(after));
    rewards.gold = Math.floor(((table.gold + table.goldPerRow * stop.row) * goldPercent * payPercent) / 10_000);
    rewards.experience = Math.floor((table.experience * payPercent) / 100);
    if (random() < table.itemChance) {
      for (const minimumRarity of stop.type === 'boss' ? bossItems : [null]) rewards.items.push(createItem({ random, content, minimumRarity }));
    }
    after.loot.gold += rewards.gold;
    after.loot.experience += rewards.experience;
    for (const item of rewards.items) after.loot.items.push({ item, ownerPlayerId: nextLootOwner(after), recovered: false });
    const healPercent = cards.reduce((sum, held) => sum + (held.healAfterWinPercent || 0), 0);
    if (healPercent) healTeam(after, healPercent);
  }

  after.lastBattle = { id: battleId, nodeId: stop.id, outcome: battle.outcome, deaths: dead.map((fighter) => fighter.id), rewards };
  after.visited.push(stop.id);
  if (after.players.length > 1) for (const player of after.players) player.ready = false;
  if (!won) finish(after, 'lost');
  else if (stop.type === 'boss') finish(after, 'won');
  else if (stop.type === 'elite') {
    after.cardChoices = drawCards(after.cards, RUN_RULES.cardChoices, seededRandom(`${seed}:cards`));
    after.phase = after.cardChoices.length ? 'card' : 'map';
  } else after.phase = 'map';
  return { state: after, battle, dead, hpLost };
}

/** Found items alternate between players, starting with the leader. */
function nextLootOwner(state) {
  const found = state.loot.items.filter((entry) => !entry.recovered).length;
  return state.players[found % state.players.length].playerId;
}

function healTeam(state, percent) {
  let healed = 0;
  for (const fighter of living(state)) {
    const hp = Math.min(fighter.maxHp, fighter.hp + percentOf(fighter.maxHp, percent));
    healed += hp - fighter.hp;
    fighter.hp = hp;
  }
  return healed;
}

function finish(state, status) {
  state.status = status;
  state.phase = 'finished';
  state.cardChoices = [];
  state.shop = null;
}

export function chooseCard(state, playerId, cardId) {
  requireLeader(state, playerId);
  requirePhase(state, ['card'], 'There is no card to choose right now.');
  if (cardId !== null && !state.cardChoices.includes(cardId)) throw runError('invalid_card', 'Pick one of the cards shown, or skip.');
  const after = next(state);
  if (cardId !== null) after.cards.push(cardId);
  after.cardChoices = [];
  after.phase = 'map';
  return after;
}

/** The shop takes only Gold found in this run. Carried and banked Gold stay out of it. */
export function buyOffer(state, playerId, sku) {
  requireLeader(state, playerId);
  requirePhase(state, ['shop'], 'You are not at a shop.');
  const after = next(state);
  const offer = after.shop.offers.find((candidate) => candidate.sku === sku);
  if (!offer) throw runError('invalid_offer', 'This shop does not sell that.');
  if (offer.sold) throw runError('already_sold', 'You already bought that.');
  if (after.loot.gold < offer.price) {
    throw runError('insufficient_gold', `You need ${offer.price} Gold found in this run. You have ${after.loot.gold}.`);
  }
  let healed = 0;
  if (offer.kind === 'heal') {
    healed = healTeam(after, offer.healPercent);
    if (healed === 0) throw runError('already_healthy', 'Everyone is already at full HP.');
  }
  if (offer.kind === 'card') after.cards.push(offer.cardId);
  if (offer.kind === 'item') after.loot.items.push({ item: offer.item, ownerPlayerId: nextLootOwner(after), recovered: false });
  after.loot.gold -= offer.price;
  offer.sold = true;
  return { state: after, offer, healed };
}

export function restTeam(state, playerId, choice) {
  requireLeader(state, playerId);
  requirePhase(state, ['rest'], 'You are not at a rest stop.');
  if (choice !== 'heal' && choice !== 'train') throw runError('invalid_choice', 'Choose to heal or to train.');
  const after = next(state);
  const healed = choice === 'heal' ? healTeam(after, restHealing(after).rest) : 0;
  if (choice === 'train') after.trainedAttack += RUN_RULES.trainAttack;
  return { state: leaveStop(after), healed };
}

/** One option of a "?" room. Everything it does was on the button, odds included. */
export function chooseEventOption(state, playerId, optionId, { content, potions = [] }) {
  requireLeader(state, playerId);
  requirePhase(state, ['event'], 'There is nothing to choose here.');
  const after = next(state);
  const stop = node(after, after.currentNodeId);
  const option = roomEventOptions(after, stop, { content, potions }).find((candidate) => candidate.id === optionId);
  if (!option) throw runError('invalid_choice', 'Pick one of the choices shown, or walk on.');
  if (option.blocked) throw runError('option_blocked', `${option.blocked}.`);
  const { changes } = option;
  if (changes.fight) {
    // From here on this is an Elite room like any other.
    stop.type = 'elite';
    stop.groupId = stop.eventGroupId;
    after.phase = 'prepare';
    return { state: after, option, text: null };
  }
  for (const fighter of living(after)) {
    if (changes.hurtPercent) fighter.hp = Math.max(1, fighter.hp - percentOf(fighter.maxHp, changes.hurtPercent));
  }
  if (changes.healPercent) healTeam(after, changes.healPercent);
  const won = changes.chance ? seededRandom(`${after.seed}:event:${stop.id}:luck`)() * 100 < changes.chance.percent : null;
  after.loot.gold += changes.gold + (won ? changes.chance.gold : 0);
  after.trainedAttack += changes.attack;
  if (changes.cardId) after.cards.push(changes.cardId);
  const text = roomEventResult(changes, { won });
  after.lastEvent = { nodeId: stop.id, text };
  return { state: leaveStop(after), option, text };
}

export function continueRun(state, playerId) {
  requireLeader(state, playerId);
  requirePhase(state, ['shop', 'rest', 'event'], 'There is nothing to move on from.');
  return leaveStop(next(state));
}

function leaveStop(after) {
  after.visited.push(after.currentNodeId);
  after.shop = null;
  after.phase = 'map';
  return after;
}

export function potionsLeft(state, playerId) {
  return RUN_RULES.potionsPerPlayer - playerIn(state, playerId).potionsUsed;
}

export function drinkPotion(state, playerId, fighterId, potion) {
  if (state.phase === 'finished') throw runError('wrong_phase', 'This run is over.');
  if (potionsLeft(state, playerId) <= 0) throw runError('no_potions_left', `You can use ${RUN_RULES.potionsPerPlayer} potions in one run.`);
  const after = next(state);
  const fighter = after.team.find((candidate) => candidate.id === fighterId);
  if (!fighter) throw runError('fighter_not_found', 'That fighter is not in this run.');
  if (fighter.hp >= fighter.maxHp) throw runError('already_healthy', `${fighter.name} is already at full HP.`);
  const hp = Math.min(fighter.maxHp, fighter.hp + potionInRun(state, potion).heal);
  const healed = hp - fighter.hp;
  fighter.hp = hp;
  playerIn(after, playerId).potionsUsed += 1;
  return { state: after, fighter, healed };
}

/** Either player may end a run: nothing is lost, and nobody can be left stuck in one. */
export function leaveRun(state) {
  if (state.phase === 'finished') throw runError('wrong_phase', 'This run is already over.');
  const after = next(state);
  finish(after, 'left');
  return after;
}

/** Splits found Gold evenly; the leader takes any odd coin. */
export function goldShares(state) {
  const share = Math.floor(state.loot.gold / state.players.length);
  return new Map(state.players.map((player, index) => [player.playerId, share + (index === 0 ? state.loot.gold - share * state.players.length : 0)]));
}
