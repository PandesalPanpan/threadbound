import { isCharacterKind, isModernCharacterAsset } from '../../../public/character-asset-kind.js';
import { isLegacyGenericItemAsset, legacyItemVisualAssetId } from '../../../public/item-asset-policy.js';

export const COMMAND_ALIASES = Object.freeze({
  help: 'help',
  status: 'status',
  st: 'status',
  profile: 'status',
  hunt: 'hunt',
  dungeon: 'dungeon',
  dg: 'dungeon',
  dungeons: 'dungeon',
  adventures: 'dungeon',
  run: 'dungeon',
  adventure: 'adventure',
  adv: 'adventure',
  attack: 'attack',
  continue: 'continue',
  cont: 'continue',
  leave: 'retreat',
  retreat: 'retreat',
  lv: 'retreat',
  guard: 'guard',
  interrupt: 'interrupt',
  mend: 'mend',
  revive: 'revive',
  heal: 'heal',
  potion: 'heal',
  pot: 'heal',
  rest: 'heal',
  shop: 'shop',
  sh: 'shop',
  buy: 'shop',
  bank: 'bank',
  bk: 'bank',
  inventory: 'inventory',
  inv: 'inventory',
  gear: 'inventory',
  party: 'party',
  pt: 'party',
  area: 'area',
  ar: 'area',
  town: 'area',
  talk: 'talk',
  speak: 'speak',
  quest: 'quest',
  quests: 'quest',
  gambling: 'gambling',
  casino: 'gambling',
  blackjack: 'blackjack',
  bj: 'blackjack',
  hit: 'hit',
  stand: 'stand',
  coinflip: 'coinflip',
  cf: 'coinflip',
  slots: 'slots',
  sl: 'slots',
  leaderboard: 'leaderboard',
  lb: 'leaderboard',
  duel: 'leaderboard',
  world: 'world',
  achievements: 'world',
  honey: 'honey',
  wallet: 'honey',
  codex: 'codex',
  cx: 'codex',
  news: 'news',
  updates: 'news',
  changelog: 'news',
});

export const QUICK_COMMANDS = Object.freeze([
  Object.freeze({ command: 'hunt', label: 'Hunt', icon: '✦', hint: 'Quick battle' }),
  Object.freeze({ command: 'dungeon', label: 'Dungeon', icon: '⌁', hint: 'Go deeper' }),
  Object.freeze({ command: 'inventory', label: 'Inventory', icon: '▣', hint: 'Equipment and HP' }),
  Object.freeze({ command: 'quest', label: 'Quest', icon: '◇', hint: 'What to do next' }),
  Object.freeze({ command: 'party', label: 'Party', icon: '◎', hint: 'Play with a friend' }),
  Object.freeze({ command: 'shop', label: 'Shop', icon: '◌', hint: 'Potions and Equipment' }),
  Object.freeze({ command: 'area', label: 'Area', icon: '⌖', hint: 'Travel and Town' }),
  Object.freeze({ command: 'bank', label: 'Bank', icon: '▤', hint: 'Keep Gold safe' }),
]);

export const COMMAND_SUGGESTIONS = Object.freeze([
  'help', 'status', 'st', 'hunt', 'adventure', 'adv', 'dungeon', 'dg', 'inventory', 'inv', 'shop', 'sh', 'bank', 'bk', 'party', 'pt', 'area', 'ar', 'talk', 'speak', 'quest', 'leaderboard', 'lb', 'gambling', 'blackjack', 'bj', 'coinflip', 'cf', 'slots', 'sl', 'heal', 'pot', 'continue', 'cont', 'retreat', 'lv', 'world', 'honey', 'codex', 'cx',
]);

function stableIndex(value, length) {
  if (!length) return 0;
  let hash = 2166136261;
  for (const character of String(value || 'threadbound')) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % length;
}

export function normalizeCommand(value) {
  const raw = String(value || '').trim();
  if (!raw) return { raw: '', name: '', args: [] };
  const tokens = raw.split(/\s+/g);
  const token = tokens.shift().toLowerCase();
  const key = token.replace(/^\/+/, '');
  const canonical = (key === 'profile' && tokens.length > 0)
    ? 'profile'
    : COMMAND_ALIASES[key] || key;
  return { raw, name: canonical, args: tokens, token };
}

const COMMAND_NAMES = new Set([...Object.values(COMMAND_ALIASES), 'profile', 'recovery']);
const COMMANDS_WITH_WORDS = new Set(['profile', 'talk', 'speak', 'heal']);
const COMMANDS_WITH_WAGER = new Set(['blackjack', 'coinflip', 'slots']);

/** Only an exact command plays. "hunt with me?" is something to say, not a Hunt. A leading / always means a command. */
export function isPlainChat({ raw, name, args }) {
  if (raw.startsWith('/')) return false;
  if (!COMMAND_NAMES.has(name)) return true;
  if (!args.length || COMMANDS_WITH_WORDS.has(name)) return false;
  return !(COMMANDS_WITH_WAGER.has(name) && Number.isFinite(Number(args[0])));
}

export function commandLabel(command) {
  return String(command || '')
    .replace(/^\//, '')
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(' ') || 'Command';
}

const PENDING_COPY = Object.freeze({
  hunt: 'Finding a fight', adventure: 'Setting out', dungeon: 'Finding a Dungeon', shop: 'Opening the Shop', bank: 'Opening the Bank',
  inventory: 'Opening Inventory', status: 'Opening Profile', profile: 'Opening Profile', leaderboard: 'Opening the Leaderboard', quest: 'Reading the board', area: 'Opening the map',
  heal: 'Healing', talk: 'Finding them', speak: 'Finding them', blackjack: 'Dealing', hit: 'Dealing', stand: 'Dealing', coinflip: 'Flipping', slots: 'Spinning',
  continue: 'Going deeper', retreat: 'Leaving', say: 'Sending',
});

/** What the game is doing while the player waits for a command. */
export function pendingCopy(command) {
  return `${PENDING_COPY[normalizeCommand(command).name] || 'One moment'}…`;
}

export function entryBody(entry) {
  return String(entry?.body || entry?.message || entry?.text || 'Something happened.');
}

export function entryKind(entry) {
  return entry?.kind === 'chat' ? 'chat' : 'system';
}

export function entryKey(entry) {
  return entry?.id || `${entry?.createdAt || 'now'}-${entryBody(entry)}`;
}

export function formatEntryTime(value) {
  if (!value) return 'now';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return 'now';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function resolveShellAsset(entity, assets = [], preferredKinds = []) {
  const explicitId = entity?.visualAssetId || entity?.assetId;
  const characterPresentation = preferredKinds.some((kind) => isCharacterKind(kind));
  const kinds = preferredKinds.length ? preferredKinds : ['item', 'icon', 'character', 'npc', 'mob'];
  if (explicitId) {
    const explicit = assets.find((asset) => asset.id === explicitId) || null;
    const retiredGenericItem = isLegacyGenericItemAsset(explicit) && kinds.includes('item');
    if (explicit && !retiredGenericItem && (!characterPresentation || isModernCharacterAsset(explicit))) return explicit;
  }
  const candidates = assets.filter((asset) => kinds.includes(asset.kind)
    && (!isCharacterKind(asset.kind) || isModernCharacterAsset(asset, asset.kind)));
  if (kinds.includes('item') || kinds.includes('icon')) {
    const fallback = legacyItemAsset(entity, assets);
    if (fallback && kinds.includes(fallback.kind)) return fallback;
  }
  return candidates[stableIndex(entity?.id || entity?.playerId || entity?.name, candidates.length)] || null;
}

function legacyItemAsset(entity, assets) {
  const compatibleId = legacyItemVisualAssetId(entity, assets);
  if (compatibleId) {
    const match = assets.find((asset) => asset.id === compatibleId);
    if (match) return match;
  }
  return null;
}

export function goldValue(character) {
  return Number(character?.gold ?? character?.threadDust ?? 0) || 0;
}

export function healthValue(character) {
  return {
    current: Number(character?.currentHealth ?? 0) || 0,
    max: Number(character?.maxHealth ?? character?.maxHp ?? 1) || 1,
  };
}

export function currentAreaName(areas, dashboard) {
  return areas?.currentArea?.name || dashboard?.world?.currentArea?.name || 'Area 1';
}

export function activeQuest(quests) {
  return (quests?.quests || []).find((quest) => ['active', 'claimable'].includes(quest.state)) || null;
}

export function findDungeon(dungeons = [], dungeonId = null) {
  if (!dungeons.length) return null;
  return dungeons.find((dungeon) => dungeon.id === dungeonId) || dungeons[0];
}

export function compactText(value, fallback = '—') {
  const text = String(value ?? '').trim();
  return text || fallback;
}
