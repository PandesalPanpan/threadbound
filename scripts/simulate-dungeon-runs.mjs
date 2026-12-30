// Seeded balance check for branching Dungeon runs. No database and no network:
// it plays whole runs through the same rules the server uses.
//   npm run simulate:dungeon-runs -- [runs per lineup] [--json]
//   npm run simulate:dungeon-runs -- [runs] --area      the four Area Dungeons
//   npm run simulate:dungeon-runs -- [runs] --levels    Dungeon levels 1 to 5 for stronger and stronger teams
//   --only=<name> keeps one lineup, or one Dungeon with --area and --levels
import { itemRewardProfileForArea } from '../src/content/AreaContentCatalog.js';
import { FRAYED_HOLLOW_RUN } from '../src/content/FrayedHollowRunContent.js';
import { RUN_DUNGEONS } from '../src/content/RunDungeonCatalog.js';
import { POTION_CATALOG } from '../src/content/PotionCatalog.js';
import { FREE_RECRUITS, PAID_RECRUITS } from '../src/content/TeammateCatalog.js';
import {
  buyOffer, chooseCard, chooseEventOption, chooseNode, continueRun, createRun, drinkPotion, placeTeam, potionsLeft, resolveFight, restTeam, setReady,
} from '../src/domain/DungeonRunPolicy.js';
import { openNodeIds } from '../src/domain/DungeonMapPolicy.js';
import { emptyEquipmentLoadout } from '../src/domain/EquipmentSlotPolicy.js';
import { buildFighter, teammateBaseMaxHealth } from '../src/domain/FighterPolicy.js';
import { ItemGenerator } from '../src/domain/ItemGenerator.js';
import { MAX_DUNGEON_LEVEL, rarityWeightsFrom } from '../src/domain/DungeonLevelPolicy.js';
import { roomEventOptions } from '../src/domain/RunRoomEventPolicy.js';
import { RUN_CARDS } from '../src/domain/RunCardCatalog.js';
import { pathToFileURL } from 'node:url';

const LEADER = 'sim';
const item = (id, slot, bonuses) => ({ id, name: id, slot, effectCode: 'none', effectCodes: ['none'], attackBonus: 0, defenseBonus: 0, maxHpBonus: 0, speedBonus: 0, critChanceBonus: 0, ...bonuses });
const gear = (id, weaponAttack, tier = 1) => ({
  ...emptyEquipmentLoadout(),
  ...(weaponAttack ? { weapon: item(`${id}-weapon`, 'weapon', weaponAttack) } : {}),
  ...(tier >= 1 ? { armor: item(`${id}-armor`, 'armor', { defenseBonus: 1, maxHpBonus: 4 * tier }), helmet: item(`${id}-helmet`, 'helmet', { defenseBonus: 1, maxHpBonus: 4 * (tier - 1) }) } : {}),
  ...(tier >= 2 ? { boots: item(`${id}-boots`, 'boots', { speedBonus: 2, maxHpBonus: 4 }) } : {}),
});
const sword = (attackBonus) => ({ attackBonus, weaponFamily: 'sword', combatProfileCode: 'frontline' });

export function hero({ level = 1, equipment = emptyEquipmentLoadout(), id = LEADER } = {}) {
  return buildFighter({
    id, ownerPlayerId: id, kind: 'hero', name: 'Hero', level, baseAttack: 6,
    baseMaxHealth: teammateBaseMaxHealth(40, level), equipment, hp: Number.MAX_SAFE_INTEGER, visualAssetId: null,
  });
}

export function mate(templateId, { level = 1, equipment = emptyEquipmentLoadout(), suffix = '' } = {}) {
  const template = [...FREE_RECRUITS, ...PAID_RECRUITS].find((entry) => entry.id === templateId);
  return buildFighter({
    id: `${templateId}${suffix}`, ownerPlayerId: LEADER, kind: 'teammate', name: template.title, level, baseAttack: template.baseAttack,
    baseMaxHealth: teammateBaseMaxHealth(template.baseMaxHealth, level), equipment, hp: Number.MAX_SAFE_INTEGER,
    traits: [...template.traits], naturalProfileCode: template.combatProfileCode, skillCode: template.skillCode, visualAssetId: null,
  });
}

const preparedTeam = (ids, { level = 3, tier = 1, weapon = 1 } = {}) => [
  hero({ level: level + 1, equipment: gear('hero', sword(weapon), tier) }),
  ...ids.map((id, index) => mate(id, { level, equipment: gear(`${id}-${index}`, null, tier), suffix: `-${index}` })),
];
const BALANCED = ['tower-guard', 'wall-archer', 'wayfarer-healer'];
const badFormation = (team) => Object.fromEntries(team.map((fighter, index) => [fighter.id, { x: 2 + index, y: fighter.role === 'frontline' ? 7 : 5 }]));

export const LINEUPS = Object.freeze({
  'Unprepared solo Hero': { team: () => [hero()], potions: 1 },
  'Hero + 3 free recruits': { team: () => [hero(), mate('field-hand'), mate('stable-hand'), mate('fence-lookout')], potions: 1 },
  'Prepared team': { team: () => preparedTeam(BALANCED), potions: 3 },
  'Prepared, bad formation': { team: () => preparedTeam(BALANCED), potions: 3, formation: badFormation },
  'Prepared, no traits': { team: () => preparedTeam(BALANCED).map((fighter) => ({ ...fighter, traits: [] })), potions: 3 },
  'Prepared, avoids elites': { team: () => preparedTeam(BALANCED), potions: 3, avoidElites: true },
  'Build: 4 frontline': { team: () => preparedTeam(['tower-guard', 'road-sellsword', 'mine-breaker']), potions: 3 },
  'Build: 3 ranged': { team: () => preparedTeam(['wall-archer', 'trail-hunter', 'ash-reader']), potions: 3 },
  'Build: 2 healers': { team: () => preparedTeam(['tower-guard', 'wayfarer-healer', 'herb-mystic']), potions: 3 },
  'Build: wild strikers': { team: () => preparedTeam(['mine-breaker', 'chain-brawler', 'trail-hunter']), potions: 3 },
  'Build: spellbound': { team: () => preparedTeam(['tower-guard', 'ash-reader', 'rune-novice']), potions: 3 },
  'Over-levelled team': { team: () => preparedTeam(BALANCED, { level: 9, tier: 2, weapon: 3 }), potions: 3 },
});

/** What a player usually wears after playing in each Area: about one good piece per slot. */
const AREA_GEAR = [null,
  { weapon: 2, armor: [1, 4], helmet: [1, 2], speed: 1 },
  { weapon: 4, armor: [1, 10], helmet: [2, 8], speed: 2 },
  { weapon: 5, armor: [2, 14], helmet: [3, 10], speed: 2 },
  { weapon: 6, armor: [3, 18], helmet: [4, 13], speed: 3 },
];
const bow = (attackBonus) => ({ attackBonus, weaponFamily: 'bow', combatProfileCode: 'ranged' });
function areaGear(id, areaNumber, weapon) {
  const { weapon: attack, armor, helmet, speed } = AREA_GEAR[areaNumber];
  return {
    ...emptyEquipmentLoadout(),
    ...(weapon ? { weapon: item(`${id}-weapon`, 'weapon', weapon(attack)) } : {}),
    armor: item(`${id}-armor`, 'armor', { defenseBonus: armor[0], maxHpBonus: armor[1] }),
    helmet: item(`${id}-helmet`, 'helmet', { defenseBonus: helmet[0], maxHpBonus: helmet[1] }),
    boots: item(`${id}-boots`, 'boots', { speedBonus: speed }),
  };
}

/** Two Heroes with one teammate each, or one Hero with three, at the level the Dungeon asks for. */
export function areaLineups(content) {
  const geared = (id, { level = content.recommendedLevel, gear: from = content.areaNumber } = {}) => mate(id, { level, equipment: areaGear(id, from, null) });
  const heroes = ({ level = content.recommendedLevel, gear: from = content.areaNumber } = {}) => [
    hero({ level, equipment: areaGear('one', from, sword) }),
    hero({ id: 'partner', level, equipment: areaGear('two', from, bow) }),
  ];
  const two = {
    'Two prepared players': { team: () => [...heroes(), geared('tower-guard'), geared('wayfarer-healer')], potions: 5 },
    'Two, no healer': { team: () => [...heroes(), geared('tower-guard'), geared('trail-hunter')], potions: 5 },
    'Two, no teammates': { team: () => heroes(), potions: 5 },
    'Two, 3 levels early': { team: () => [...heroes({ level: content.recommendedLevel - 3 }), geared('tower-guard', { level: content.recommendedLevel - 3 }), geared('wayfarer-healer', { level: content.recommendedLevel - 3 })], potions: 2 },
  };
  if (content.requiredPlayers > 1) return two;
  return { ...two, 'One prepared player': { team: () => [heroes()[0], geared('tower-guard'), geared('trail-hunter'), geared('wayfarer-healer')], potions: 3 } };
}

/** Stat points of the better drops in each Area: Uncommon, Rare, Rare, Epic. */
const GOOD_DROPS = [0, 2, 3, 3, 4];

/** One piece in every slot, as `ItemGenerator` would roll it, with the upgrades a returning player has paid for. */
function rolledGear(id, areaNumber, points, upgrades, weapon) {
  const budget = points + areaNumber - 1;
  const helmet = Math.floor(budget * 0.6); const armor = Math.floor(budget * 0.4);
  return {
    ...emptyEquipmentLoadout(),
    ...(weapon ? { weapon: item(`${id}-weapon`, 'weapon', weapon(budget + upgrades)) } : {}),
    helmet: item(`${id}-helmet`, 'helmet', { defenseBonus: helmet + upgrades, maxHpBonus: (budget - helmet) * 4 }),
    armor: item(`${id}-armor`, 'armor', { defenseBonus: armor, maxHpBonus: (budget - armor + upgrades) * 4 }),
    boots: item(`${id}-boots`, 'boots', { speedBonus: Math.ceil(budget * 0.6) + upgrades }),
    accessory: item(`${id}-accessory`, 'accessory', { critChanceBonus: (budget + upgrades) / 100 }),
  };
}

/** Who comes back for more: the fitting team, the same team well equipped, and one that has farmed this Dungeon for Epic drops. */
export function levelLineups(content) {
  const two = content.mustBeInArea;
  const team = (level, wear) => () => (two
    ? [hero({ level, equipment: wear('one', sword) }), hero({ id: 'partner', level, equipment: wear('two', bow) }), mate('tower-guard', { level, equipment: wear('guard') }), mate('wayfarer-healer', { level, equipment: wear('healer') })]
    : [hero({ level, equipment: wear('one', sword) }), ...BALANCED.map((id) => mate(id, { level: level - 1, equipment: wear(id) }))]);
  const potions = two ? 5 : 3;
  const rolled = (points, upgrades) => (id, weapon) => rolledGear(id, content.areaNumber, points, upgrades, weapon);
  return {
    Fitting: two ? areaLineups(content)['Two prepared players'] : LINEUPS['Prepared team'],
    'Well equipped': { team: team(content.recommendedLevel + 3, rolled(GOOD_DROPS[content.areaNumber], 2)), potions },
    Veteran: { team: team(content.recommendedLevel + 6, rolled(Math.max(4, GOOD_DROPS[content.areaNumber] + 1), 3)), potions },
  };
}

const health = (state) => state.team.reduce((sum, fighter) => sum + fighter.hp, 0) / state.team.reduce((sum, fighter) => sum + fighter.maxHp, 0);

/** A careful but simple player: no lookahead, no perfect play, never leaves early. */
export function playRun({ seed, lineup, cardIds = null, content = FRAYED_HOLLOW_RUN, level = 1 }) {
  const context = { content, createItem: ({ random, minimumRarity }) => {
    const profile = itemRewardProfileForArea(content.areaNumber);
    return new ItemGenerator({ rng: random, idFactory: () => `item-${random()}` }).generateReward({ ...profile, rarityWeights: rarityWeightsFrom(profile.rarityWeights, minimumRarity) });
  } };
  const team = lineup.team();
  const players = team.filter((fighter) => fighter.kind === 'hero').map(({ id, name }) => ({ playerId: id, name }));
  const potion = POTION_CATALOG.findLast((entry) => entry.requiredArea <= content.areaNumber);
  let state = createRun({ id: seed, seed, content, players, team, level });
  if (lineup.formation) state = placeTeam(state, LEADER, lineup.formation(state.team));
  if (cardIds) state.cards.push(...cardIds);
  let potions = lineup.potions;
  const stats = { status: 'active', deaths: 0, fights: 0, seconds: 0, lostAtRow: null, timeouts: 0, elites: 0, gold: 0 };
  while (state.status === 'active') {
    if (state.phase === 'map') {
      const open = openNodeIds(state.map, state.currentNodeId, state.phase).map((id) => state.map.nodes.find((node) => node.id === id));
      const want = (type) => {
        if (type === 'elite') return !lineup.avoidElites && health(state) > 0.7 ? 0 : 3;
        if (type === 'rest') return health(state) < 0.75 ? 0 : 2;
        if (type === 'event') return 1.5;
        return 1;
      };
      open.sort((left, right) => want(left.type) - want(right.type) || left.col - right.col);
      state = chooseNode(state, LEADER, open[0].id, context);
    } else if (state.phase === 'prepare') {
      const drinker = () => players.find(({ playerId }) => potionsLeft(state, playerId) > 0)?.playerId;
      for (let hurt; potions > 0 && drinker() && (hurt = [...state.team].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]).hp / hurt.maxHp < 0.45;) {
        state = drinkPotion(state, drinker(), hurt.id, potion).state;
        potions -= 1;
      }
      if (players.length > 1) for (const { playerId } of players) state = setReady(state, playerId, true);
      const row = state.map.nodes.find((node) => node.id === state.currentNodeId).row;
      const result = resolveFight(state, LEADER, { ...context, battleId: `${seed}:${row}` });
      state = result.state;
      stats.fights += 1;
      stats.seconds += result.battle.durationMs / 1000;
      stats.deaths += result.dead.length;
      stats.timeouts += Number(result.battle.outcome === 'draw');
      if (state.status === 'lost') stats.lostAtRow = row;
      if (state.phase === 'card') stats.elites += 1;
    } else if (state.phase === 'card') {
      state = chooseCard(state, LEADER, state.cardChoices[0]);
    } else if (state.phase === 'shop') {
      for (const kind of health(state) < 0.75 ? ['heal', 'card'] : ['card', 'heal']) {
        const offer = state.shop.offers.find((entry) => entry.kind === kind && !entry.sold && entry.price <= state.loot.gold);
        if (offer && (kind !== 'heal' || health(state) < 0.95)) state = buyOffer(state, LEADER, offer.sku).state;
      }
      state = continueRun(state, LEADER);
    } else if (state.phase === 'event') {
      const held = potions > 0 ? [potion] : [];
      const options = roomEventOptions(state, state.map.nodes.find((node) => node.id === state.currentNodeId), { content, potions: held }).filter((option) => !option.blocked);
      const pick = options.find(({ changes }) => (changes.healPercent && health(state) < 0.75)
        || (changes.hurtPercent && health(state) > 0.7) || (changes.fight && !lineup.avoidElites && health(state) > 0.7) || (!changes.hurtPercent && (changes.cardId || changes.attack)));
      if (pick) {
        state = chooseEventOption(state, LEADER, pick.id, { content, potions: held }).state;
        potions -= Number(Boolean(pick.changes.potionId));
      } else state = continueRun(state, LEADER);
    } else {
      state = restTeam(state, LEADER, health(state) < 0.8 ? 'heal' : 'train').state;
    }
  }
  stats.status = state.status;
  if (state.status !== 'lost') stats.gold = state.loot.gold;
  return stats;
}

export function summarize(lineup, runs, options = {}) {
  const results = Array.from({ length: runs }, (_, index) => playRun({ seed: `balance-${index}`, lineup, ...options }));
  const total = (pick) => results.reduce((sum, result) => sum + pick(result), 0);
  const wins = results.filter((result) => result.status === 'won');
  const fights = total((result) => result.fights);
  const losses = results.filter((result) => result.status === 'lost');
  return {
    runs,
    winPercent: Math.round((wins.length / runs) * 100),
    winsWithDeathPercent: wins.length ? Math.round((wins.filter((result) => result.deaths > 0).length / wins.length) * 100) : null,
    deathsPerWin: wins.length ? Number((wins.reduce((sum, result) => sum + result.deaths, 0) / wins.length).toFixed(1)) : null,
    secondsPerFight: Number((total((result) => result.seconds) / fights).toFixed(1)),
    goldPerWin: wins.length ? Math.round(wins.reduce((sum, result) => sum + result.gold, 0) / wins.length) : null,
    fightsPerRun: Number((fights / runs).toFixed(1)),
    timeouts: total((result) => result.timeouts),
    bossLossPercent: losses.length ? Math.round((losses.filter((result) => result.lostAtRow === 7).length / losses.length) * 100) : null,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runs = Number(process.argv.find((value) => /^\d+$/.test(value)) || 60);
  const only = process.argv.find((value) => value.startsWith('--only='))?.slice(7);
  const report = {};
  const show = (name, row) => console.log(`${name.padEnd(26)} wins ${String(row.winPercent).padStart(3)}%  wins with a death ${String(row.winsWithDeathPercent ?? '-').padStart(3)}%  deaths/win ${row.deathsPerWin ?? '-'}  ${row.secondsPerFight}s/fight  ${row.fightsPerRun} fights  timeouts ${row.timeouts}  losses at boss ${row.bossLossPercent ?? '-'}%`);
  if (process.argv.includes('--area')) {
    for (const content of RUN_DUNGEONS.filter((dungeon) => dungeon.mustBeInArea && dungeon.id.includes(only || ''))) {
      console.log(`\n${content.name} (level ${content.recommendedLevel})`);
      for (const [name, lineup] of Object.entries(areaLineups(content))) show(name, summarize(lineup, runs, { content }));
    }
    process.exit(0);
  }
  if (process.argv.includes('--levels')) {
    for (const content of RUN_DUNGEONS.filter((dungeon) => dungeon.id.includes(only || ''))) {
      console.log(`\n${content.name}`);
      for (const [name, lineup] of Object.entries(levelLineups(content))) {
        const rows = Array.from({ length: MAX_DUNGEON_LEVEL }, (_, index) => summarize(lineup, runs, { content, level: index + 1 }));
        console.log(`${name.padEnd(14)} ${rows.map((row, index) => `L${index + 1} ${String(row.winPercent).padStart(3)}% (${row.goldPerWin ?? '-'} Gold, ${row.secondsPerFight}s, ${row.timeouts} timeouts)`).join('  ')}`);
      }
    }
    process.exit(0);
  }
  for (const [name, lineup] of Object.entries(LINEUPS)) {
    if (only && !name.includes(only)) continue;
    report[name] = summarize(lineup, runs);
    const row = report[name];
    if (!process.argv.includes('--json')) {
      show(name, row);
    }
  }
  if (process.argv.includes('--cards')) {
    const base = summarize(LINEUPS['Prepared team'], runs).winPercent;
    for (const card of RUN_CARDS) {
      const { winPercent } = summarize(LINEUPS['Prepared team'], runs, { cardIds: [card.id] });
      report[`card:${card.id}`] = winPercent - base;
      if (!process.argv.includes('--json')) console.log(`${card.name.padEnd(22)} ${winPercent - base >= 0 ? '+' : ''}${winPercent - base} points`);
    }
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
}
