/** Plain-language and layout helpers for the play screens. No React, no DOM. */
import { gearGain } from '../../../src/domain/BagPolicy.js';
import { equipmentSetOf, setBonusStats, wornSets } from '../../../src/domain/EquipmentSetPolicy.js';

export const SLOTS = Object.freeze(['weapon', 'helmet', 'armor', 'boots', 'accessory']);
export const SLOT_LABELS = Object.freeze({ weapon: 'Weapon', helmet: 'Helmet', armor: 'Armor', boots: 'Boots', accessory: 'Accessory' });
export const SLOT_ICONS = Object.freeze({ weapon: 'icon.attack-sword.v1', helmet: 'icon.armor-helmet.v1', armor: 'icon.chest-armor.v1', boots: 'icon.boots.v1', accessory: 'icon.magic-ring.v1' });
export const FORMATION_ROWS = Object.freeze([5, 6, 7]);
export const ENEMY_ROWS = Object.freeze([0, 1, 2]);

const STATS = Object.freeze([
  ['attackBonus', 'Attack', 'number'], ['defenseBonus', 'Defense', 'number'], ['maxHpBonus', 'Max HP', 'number'], ['speedBonus', 'Speed', 'number'],
  ['critChanceBonus', 'Crit', 'percent'], ['healingPowerBonus', 'Healing', 'number'], ['attackSpeedBonus', 'Attack speed', 'percent'], ['movementSpeedBonus', 'Move speed', 'number'],
]);

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

export function itemStat(item, key) {
  const alias = key === 'maxHpBonus' ? 'maxHealthBonus' : key;
  const value = item?.[key] ?? item?.stats?.[key] ?? item?.item?.[key] ?? item?.[alias] ?? item?.item?.[alias] ?? 0;
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function amount(value, format) {
  const sign = value > 0 ? '+' : '−';
  const size = Math.abs(value);
  if (format === 'percent') return `${sign}${Math.round(size * 1000) / 10}%`;
  return `${sign}${Math.round(size * 100) / 100}`;
}

export function itemStats(item) {
  return STATS.map(([key, label, format]) => ({ label, value: itemStat(item, key), format }))
    .filter((entry) => entry.value).map((entry) => ({ label: entry.label, text: amount(entry.value, entry.format) }));
}

const ROLE_COPY = Object.freeze({ frontline: 'Holds the line and hits up close.', ranged: 'Attacks from a distance.', healer: 'Heals the team and attacks from a distance.' });
export const roleCopy = (role) => ROLE_COPY[String(role || '').toLowerCase()] || '';

/** One line about an item: what it is, then what it gives. */
export function itemSummary(item) {
  const role = item?.combatLoadout?.role;
  const kind = item?.slot === 'weapon' && role && role !== 'Frontline' ? `${role} weapon` : SLOT_LABELS[item?.slot] || 'Equipment';
  return [kind, ...itemStats(item).map((stat) => `${stat.text} ${stat.label}`)].join(', ');
}

/** What changes if `next` replaces `worn` in `equipment`: better, worse, or the same, per stat. Set bonuses won or lost count too. */
export function compareItems(next, worn, equipment = {}) {
  const setsNow = setBonusStats(equipment); const setsThen = setBonusStats({ ...equipment, [next.slot]: next });
  return STATS.map(([key, label, format]) => {
    const before = itemStat(worn, key) + (setsNow[key] || 0); const after = itemStat(next, key) + (setsThen[key] || 0);
    const change = Math.round((after - before) * 10000) / 10000;
    if (!change && !itemStat(worn, key) && !itemStat(next, key)) return null;
    return { label, change, tone: change > 0 ? 'up' : change < 0 ? 'down' : 'same', text: change ? amount(change, format) : 'same' };
  }).filter(Boolean);
}

const bonusText = ({ stats }) => STATS.filter(([key]) => stats[key]).map(([key, label, format]) => `${amount(stats[key], format)} ${label}`).join(', ');

/** The sets worth showing for someone's gear: a bonus is on, or one more piece turns it on. */
export function setLines(equipment = {}) {
  return wornSets(equipment).filter(({ worn }) => worn > 1).map(({ id, name, worn, active, next }) => ({
    id, name, worn, bonus: active.map(bonusText).join(', '), next: next ? `${next.pieces} pieces: ${bonusText(next)}` : null,
  }));
}

/** The set one item belongs to, as it would be with that item on: pieces, and each bonus on or off. */
export function itemSet(item, equipment = {}) {
  const own = equipmentSetOf(item);
  if (!own) return null;
  const { worn } = wornSets({ ...equipment, [item.slot]: item }).find(({ id }) => id === own.id);
  return { name: own.name, worn, bonuses: own.bonuses.map((bonus) => ({ pieces: bonus.pieces, text: bonusText(bonus), on: worn >= bonus.pieces })) };
}

export function isEquipped(item, equipment = {}) {
  return Object.values(equipment || {}).some((worn) => worn && worn.id === item?.id);
}

/** The Bag arrives newest first. Gear a teammate wears goes last, because it is in use. */
export function sortBag(items = [], order = 'new') {
  return [...items].sort((left, right) => Number(Boolean(left.wornBy)) - Number(Boolean(right.wornBy))
    || (order === 'strong' ? Number(right.strength || 0) - Number(left.strength || 0) : 0));
}

/** The line under an item in the Bag: who has it, how the Hero would fight with it, or how it compares. */
export function bagStatus(item, equipment, role) {
  if (item.wornBy) return { note: `On ${item.wornBy}`, tone: '' };
  if (item.slot === 'weapon' && item.combatLoadout && item.combatLoadout.profileCode !== role) return { note: item.combatLoadout.role, tone: '' };
  const change = gearGain(item, equipment);
  return change > 0 ? { note: `Better +${change}`, tone: 'is-up' } : change < 0 ? { note: `Worse −${-change}`, tone: 'is-down' } : { note: 'Equal', tone: '' };
}

/** Sorts the bag so better gear for the slot comes first. */
export function bagForSlot(items = [], slot, worn) {
  const weight = (item) => STATS.reduce((sum, [key, , format]) => sum + (itemStat(item, key) - itemStat(worn, key)) * (format === 'percent' ? 20 : 1), 0);
  return items.filter((item) => item.slot === slot && item.id !== worn?.id).sort((left, right) => weight(right) - weight(left));
}

export const tileKey = (x, y) => `${x},${y}`;

/** Moves a fighter to a tile, swapping with a friend already there. */
export function placeFighter(fighters, fighterId, x, y) {
  if (!FORMATION_ROWS.includes(y) || x < 0 || x > 7) return null;
  const mover = fighters.find((fighter) => fighter.id === fighterId);
  if (!mover || (mover.position?.x === x && mover.position?.y === y)) return null;
  return fighters.map((fighter) => {
    if (fighter.id === fighterId) return { ...fighter, position: { x, y } };
    if (fighter.position?.x === x && fighter.position?.y === y) return { ...fighter, position: { ...mover.position } };
    return fighter;
  });
}

/** Only the sender's own fighters may be placed. */
export function placementsFor(fighters, ownerPlayerId = null) {
  return Object.fromEntries(fighters.filter((fighter) => fighter.position && (!ownerPlayerId || fighter.ownerPlayerId === ownerPlayerId))
    .map((fighter) => [fighter.id, { x: fighter.position.x, y: fighter.position.y }]));
}

/** The threshold a trait is on, as filled and empty marks. */
export function traitProgress(trait) {
  const count = Number(trait.count || 0);
  const goal = Math.max(count, Number(trait.nextAt || count || 1));
  return {
    marks: Array.from({ length: Math.min(goal, 6) }, (_, index) => index < count),
    note: trait.nextAt ? `${Math.max(0, trait.nextAt - count)} more` : 'Full strength',
  };
}

export const NODE_KINDS = Object.freeze({
  fight: { name: 'Fight', icon: 'icon.battle.v1', note: 'A pack of enemies. Win Gold and gear.' },
  elite: { name: 'Elite', icon: 'icon.enemy-banner.v1', note: 'Harder than a normal fight. Win and pick a card.' },
  shop: { name: 'Shop', icon: 'icon.gold.v1', note: 'Spend Gold before you go deeper.' },
  rest: { name: 'Rest stop', icon: 'icon.campfire.v1', note: 'Heal the team, or train.' },
  event: { name: 'Something else', icon: 'icon.quest-scroll.v1', note: 'You choose what happens. You see it all first.' },
  boss: { name: 'Boss', icon: 'icon.curse.v1', note: 'The end of the road. Nothing here is weak.' },
});

/** What to call a room, and its picture. A "?" room goes by what is in it. */
export function roomKind(room) {
  const kind = NODE_KINDS[room?.type] || NODE_KINDS.fight;
  return room?.event ? { name: room.event.name, icon: room.event.visualAssetId, note: room.event.note } : kind;
}

/** Percentage positions for the map, first row at the bottom. */
export function layoutMap(map) {
  const nodes = map?.nodes || [];
  const rows = Math.max(1, Number(map?.rows) || Math.max(0, ...nodes.map((node) => node.row)) + 1);
  const first = Math.min(...nodes.map((node) => node.row), Infinity);
  const base = Number.isFinite(first) ? first : 0;
  const placed = nodes.map((node) => {
    const siblings = nodes.filter((other) => other.row === node.row).sort((left, right) => left.col - right.col);
    const index = siblings.findIndex((other) => other.id === node.id);
    const sway = siblings.length === 1 ? 0 : ((node.row * 7 + index * 5) % 5 - 2) * 1.6;
    return { ...node, x: ((index + 0.5) / siblings.length) * 84 + 8 + sway, step: node.row - base };
  });
  const byId = new Map(placed.map((node) => [node.id, node]));
  const paths = placed.flatMap((node) => (node.next || []).map((id) => byId.get(id)).filter(Boolean).map((to) => ({
    id: `${node.id}-${to.id}`, from: node, to,
    state: node.state === 'done' && to.state === 'done' ? 'walked' : ['done', 'current'].includes(node.state) && ['open', 'current'].includes(to.state) ? 'open' : 'far',
  })));
  return { rows, nodes: placed, paths };
}

/** One entry per kind of enemy, whether the server sends them grouped or one by one. */
export function groupThreat(threat = []) {
  const groups = new Map();
  for (const enemy of threat) {
    const key = `${enemy.name}|${enemy.maxHp}|${enemy.attack}`;
    const known = groups.get(key);
    if (known) known.count += Number(enemy.count || 1);
    else groups.set(key, { ...enemy, count: Number(enemy.count || 1) });
  }
  return [...groups.values()];
}

const count = (value) => Array.isArray(value) ? value.length : Number(value || 0);

/** The honest cost of losing, one line per thing. */
export function riskLines(risk = {}, team = []) {
  const teammates = team.filter((fighter) => fighter.kind === 'teammate' && fighter.hp > 0).map((fighter) => fighter.name);
  const named = teammates.length ? teammates : Array.isArray(risk.teammates) ? risk.teammates.map((mate) => mate?.name).filter(Boolean) : [];
  const mates = named.length || count(risk.teammates);
  const lines = [];
  if (mates) lines.push({ id: 'teammates', icon: 'icon.curse.v1', text: named.length ? `${joinNames(named)} ${named.length === 1 ? 'dies' : 'die'} for good` : `${plural(mates, 'teammate')} ${mates === 1 ? 'dies' : 'die'} for good` });
  if (count(risk.carriedGold)) lines.push({ id: 'carried', icon: 'icon.gold.v1', text: `${count(risk.carriedGold)} Gold you carry is lost` });
  const items = count(risk.lootItems); const gold = count(risk.lootGold);
  if (gold || items) lines.push({ id: 'loot', icon: 'icon.chest.v1', text: `${[gold ? `${gold} Gold` : '', items ? plural(items, 'item') : ''].filter(Boolean).join(' and ')} found in here ${items === 1 && !gold ? 'is' : 'are'} lost` });
  return lines;
}

export function joinNames(names = []) {
  if (names.length < 2) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Bound and bought Equipment is never destroyed, even when the whole team falls. */
export function survivesDeath(item) {
  return [item, item?.effect].some((entry) => entry?.bound === true || entry?.protected === true)
    || ['bound', 'protected'].includes(String(item?.effect?.lossProtection || '').toLowerCase())
    || String(item?.source || '').toLowerCase() === 'honey-purchase';
}

/** One player's part of the Gold found: an even split, with the odd coin to the leader. */
export function goldShare(run, playerId) {
  const gold = count(run?.loot?.gold); const players = run?.players || [];
  if (players.length < 2) return gold;
  const even = Math.floor(gold / players.length);
  const leader = players.find((player) => player.leader) || players[0];
  return leader.playerId === playerId ? gold - even * (players.length - 1) : even;
}

/**
 * How a run finished, in the player's terms. A finished run no longer says how
 * much Gold was carried in, so the screen passes the last amount it saw.
 */
export function runEnding(run = {}, { viewerId = null, carriedGold = null } = {}) {
  const loot = run.loot || {};
  const items = (loot.items || []).filter((item) => !viewerId || !item.ownerPlayerId || item.ownerPlayerId === viewerId);
  const kept = run.status !== 'lost';
  const gold = goldShare(run, viewerId);
  const outOfTime = !kept && run.lastBattle?.outcome === 'draw';
  const fallen = run.fallen || [];
  return {
    title: run.status === 'won' ? `${run.name}${run.level > 1 ? ` level ${run.level}` : ''} cleared` : run.status === 'left' ? 'You got out' : outOfTime ? 'Time ran out' : 'Everyone fell',
    copy: run.status === 'won' ? 'You beat the boss and carried everything out.' : run.status === 'left' ? 'You walked away with what you found.' : outOfTime ? 'A fight that reaches 60 seconds is lost, and the run with it.' : fallen.length ? 'Your Hero crawled home. Nobody else did.' : 'Your Hero crawled home with nothing.',
    kept, gold, items, fallen,
    shared: (run.players || []).length > 1,
    lostGold: kept ? 0 : gold + count(carriedGold),
    carriedUnknown: !kept && carriedGold === null,
    lostItems: kept ? [] : items.filter((item) => !survivesDeath(item)),
    savedItems: kept ? [] : items.filter(survivesDeath),
  };
}

/** True while two versions of a run show the same room with everyone on the same tiles. */
export function sameRoom(before, after) {
  const spots = (run) => (run?.team || []).map((fighter) => `${fighter.id}:${fighter.position?.x},${fighter.position?.y}`).sort().join('|');
  return Boolean(after) && before.phase === 'prepare' && after.phase === 'prepare' && before.currentNodeId === after.currentNodeId && spots(before) === spots(after);
}

/** HP each fighter lost in a fight, read from its replay. */
export function battleCost(battle) {
  const after = new Map((battle?.arenaReplay?.finalCombatants || []).map((unit) => [unit.id, Number(unit.hp || 0)]));
  return new Map((battle?.arenaReplay?.combatants || []).filter((unit) => after.has(unit.id)).map((unit) => [unit.id, Math.max(0, Number(unit.hp || 0) - after.get(unit.id))]));
}

/** The rooms the team can walk into from here, also while a card is still being picked. */
export function nextRooms(run) {
  const nodes = run?.map?.nodes || [];
  const ahead = new Set(nodes.find((node) => node.id === run.currentNodeId)?.next || []);
  return nodes.filter((node) => ahead.has(node.id));
}

/** Which part of the Dungeon to show, holding results back until the fight has played. */
export function runStage(run, { seenBattleId = null, aftermathId = null } = {}) {
  if (!run) return 'chooser';
  const battle = run.lastBattle;
  if (battle?.id && battle.arenaReplay && battle.id !== seenBattleId) return 'fight';
  if (battle?.id && battle.id !== aftermathId && run.phase !== 'finished') return 'aftermath';
  return ['map', 'prepare', 'card', 'shop', 'rest', 'event', 'finished'].includes(run.phase) ? run.phase : 'map';
}

export function canFight(run, playerId) {
  const me = (run.players || []).find((player) => player.playerId === playerId);
  const others = (run.players || []).filter((player) => player.playerId !== playerId);
  if (others.length && !me?.leader) return { ok: false, reason: 'The leader starts the fight.' };
  const waiting = (run.players || []).filter((player) => !player.ready);
  if (others.length && waiting.length) return { ok: false, reason: `Waiting for ${joinNames(waiting.map((player) => (player.playerId === playerId ? 'you' : player.name)))} to be ready.` };
  return { ok: true, reason: null };
}

export function timeUntil(value, now = Date.now()) {
  const minutes = Math.round((new Date(value).valueOf() - now) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) return 'soon';
  if (minutes < 60) return `in ${plural(minutes, 'minute')}`;
  return `in ${plural(Math.round(minutes / 60), 'hour')}`;
}

/** Quest text without the machine-written objective tail. */
export function questStory(quest) {
  return String(quest?.description || '').replace(/\s*Objective:.*$/i, '').trim() || 'Help out around the Area.';
}

const SERVICE_COPY = Object.freeze({
  shop: 'Sells gear and potions', upgrade: 'Improves your Equipment', bank: 'Keeps Gold safe', heal: 'Patches you up', quest: 'Has work for you',
  cook: 'Cooks meals that help in fights', guild_hall: 'Runs the Leaderboard', gambling: 'Runs the games',
});
export const serviceCopy = (service) => SERVICE_COPY[service] || 'Lives here';
