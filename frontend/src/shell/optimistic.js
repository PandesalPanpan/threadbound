import { sellBlock } from '../../../src/domain/BagPolicy.js';

/**
 * What a tap will almost certainly do, shown at once while the server decides.
 * A guess is a function laid over the last answer. It never replaces that answer:
 * it is dropped when the reply lands, and dropped when the command is refused.
 *
 * Only outcomes the player can already read on the screen belong here (a potion
 * says how much it heals). Fights, loot and games of chance are never guessed.
 */

const capped = (hp, maxHp, heal) => Math.min(maxHp, hp + heal);
const drink = (potions, potionId) => potions.map((potion) => (potion.id === potionId ? { ...potion, quantity: potion.quantity - 1 } : potion));

function selectedPotion(character, selection) {
  const potions = (character?.potions || []).filter((potion) => potion.quantity > 0 && potion.unlocked !== false);
  if (!selection) return potions[0] || null;
  return potions.find((potion) => potion.id === selection) || null;
}

/** Drinking a potion outside a Dungeon. Returns null when the server should explain why not. */
export function guessPotion(dashboard, selection = null) {
  const character = dashboard?.character;
  const potion = selectedPotion(character, selection);
  if (!potion || dashboard.activeRun || !(Number(character.currentHealth) < Number(character.maxHealth))) return null;
  return (current) => {
    const now = current?.character;
    if (!selectedPotion(now, potion.id)) return current;
    return { ...current, character: { ...now, currentHealth: capped(Number(now.currentHealth), Number(now.maxHealth), potion.heal), potions: drink(now.potions, potion.id) } };
  };
}

/** Giving a potion to one fighter in a Dungeon run. */
export function guessRunPotion({ fighterId, potionId }) {
  return (run) => {
    const potion = run.potions?.find((entry) => entry.id === potionId && entry.quantity > 0);
    const fighter = run.team.find((entry) => entry.id === fighterId);
    if (!potion || !fighter || fighter.hp >= fighter.maxHp) return run;
    return {
      ...run,
      team: run.team.map((entry) => (entry.id === fighterId ? { ...entry, hp: capped(entry.hp, entry.maxHp, potion.heal) } : entry)),
      potions: drink(run.potions, potionId),
    };
  };
}

/** Moving fighters. In a pair, a move asks both players to get ready again. */
export function guessFormation({ placements }) {
  return (run) => ({
    ...run,
    team: run.team.map((entry) => (placements[entry.id] ? { ...entry, position: placements[entry.id] } : entry)),
    players: run.players.length > 1 ? run.players.map((player) => ({ ...player, ready: false })) : run.players,
  });
}

export function guessReady(playerId, { ready }) {
  return (run) => ({ ...run, players: run.players.map((player) => (player.playerId === playerId ? { ...player, ready } : player)) });
}

/** The guess for one run command, or null when only the server can know. */
export function guessRunCommand(action, body, playerId) {
  if (action === 'potion') return guessRunPotion(body);
  if (action === 'formation') return guessFormation(body);
  if (action === 'ready') return guessReady(playerId, body);
  return null;
}

/** Lays every open guess over the last answer, oldest first. */
/** A guess is a function over one answer, or an object of them when it changes more than the dashboard. */
export const withGuesses = (answer, guesses, part = 'dashboard') => (answer ? guesses.reduce((shown, guess) => {
  const change = typeof guess === 'function' ? (part === 'dashboard' ? guess : null) : guess[part];
  return change ? change(shown) : shown;
}, answer) : answer);

const carriedGold = (character) => Number(character?.gold ?? character?.threadDust ?? 0);
const withGold = (dashboard, change) => {
  const gold = Math.max(0, carriedGold(dashboard.character) + change);
  return { ...dashboard, character: { ...dashboard.character, gold, threadDust: gold } };
};

/** Moving Gold in or out of the Bank. */
export function guessBank({ dashboard, shop }, kind, amount) {
  const available = kind === 'deposit' ? carriedGold(dashboard?.character) : Number(shop?.bank?.bankedGold || 0);
  if (dashboard?.activeRun || !(amount > 0) || amount > available) return null;
  const carried = kind === 'deposit' ? -amount : amount;
  return {
    dashboard: (current) => withGold(current, carried),
    shop: (current) => ({ ...current, bank: { ...current.bank, bankedGold: Math.max(0, Number(current.bank?.bankedGold || 0) - carried) } }),
  };
}

/** Paying the price on the shelf. Potions join the ones you have; a new item appears with the reply. */
export function guessPurchase({ dashboard }, offer, count = 1) {
  const cost = offer.cost * count;
  if (dashboard?.activeRun || offer.available === false || cost > carriedGold(dashboard?.character)) return null;
  return {
    dashboard: (current) => {
      const paid = withGold(current, -cost);
      const potions = paid.character.potions?.map((potion) => (potion.id === offer.potionId ? { ...potion, quantity: Number(potion.quantity || 0) + offer.quantity * count } : potion));
      return potions ? { ...paid, character: { ...paid.character, potions } } : paid;
    },
  };
}

/** Putting an item on. The new stats come with the reply. */
export function guessEquip({ dashboard }, item) {
  if (dashboard?.activeRun || !item?.slot || !(dashboard?.inventory || []).some((entry) => entry.id === item.id)) return null;
  return { dashboard: (current) => ({ ...current, character: { ...current.character, equipment: { ...current.character.equipment, [item.slot]: item } } }) };
}

/** Wearing the strongest item in several slots at once. */
export function guessWearBest({ dashboard }, changes) {
  if (dashboard?.activeRun || !changes.length) return null;
  return { dashboard: (current) => ({ ...current, character: { ...current.character, equipment: { ...current.character.equipment, ...Object.fromEntries(changes.map(({ slot, item }) => [slot, item])) } } }) };
}

/** Selling at the prices the server sent with the Bag. */
export function guessSell({ dashboard }, items) {
  const owned = new Map((dashboard?.inventory || []).map((item) => [item.id, item]));
  const equipment = dashboard?.character?.equipment;
  if (dashboard?.activeRun || !items.length || items.some(({ id }) => !owned.has(id) || owned.get(id).settling || sellBlock(owned.get(id), equipment))) return null;
  const sold = new Set(items.map((item) => item.id));
  return {
    dashboard: (current) => {
      const gone = current.inventory.filter((item) => sold.has(item.id));
      return withGold({ ...current, inventory: current.inventory.filter((item) => !sold.has(item.id)) }, gone.reduce((sum, item) => sum + item.sellValue, 0));
    },
  };
}

/** Changes one owned item wherever it is shown: in the Bag and on the Hero. */
const withItem = (dashboard, id, change) => ({
  ...dashboard,
  inventory: (dashboard.inventory || []).map((item) => (item.id === id ? change(item) : item)),
  character: { ...dashboard.character, equipment: Object.fromEntries(Object.entries(dashboard.character.equipment || {}).map(([slot, item]) => [slot, item?.id === id ? change(item) : item])) },
});

/** One Upgrade. Its price and gain came with the item; the next ones come with the reply, so the item waits for that. */
export function guessUpgrade({ dashboard }, item) {
  const next = (dashboard?.inventory || []).find((entry) => entry.id === item.id)?.nextUpgrade;
  if (dashboard?.activeRun || !next || next.cost > carriedGold(dashboard.character)) return null;
  return {
    dashboard: (current) => withGold(withItem(current, item.id, (entry) => ({
      ...entry, [next.statKey]: Number(entry[next.statKey] || 0) + next.statIncrease, nextUpgrade: null, settling: true,
      progression: { ...entry.progression, level: Number(entry.progression?.level || 0) + 1 },
    })), -next.cost),
  };
}

export function guessLock(item, locked) {
  return { dashboard: (current) => withItem(current, item.id, (entry) => ({ ...entry, locked })) };
}

export function guessQuestAccepted(questId) {
  return { quests: (current) => ({ ...current, quests: (current.quests || []).map((quest) => (quest.id === questId && quest.state === 'available' ? { ...quest, state: 'active' } : quest)) }) };
}
