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

/** Paying the price on the shelf. The item itself appears with the reply. */
export function guessPurchase({ dashboard }, offer) {
  if (dashboard?.activeRun || offer.available === false || offer.cost > carriedGold(dashboard?.character)) return null;
  return { dashboard: (current) => withGold(current, -offer.cost) };
}

/** Putting an item on. The new stats come with the reply. */
export function guessEquip({ dashboard }, item) {
  if (dashboard?.activeRun || !item?.slot || !(dashboard?.inventory || []).some((entry) => entry.id === item.id)) return null;
  return { dashboard: (current) => ({ ...current, character: { ...current.character, equipment: { ...current.character.equipment, [item.slot]: item } } }) };
}

export function guessQuestAccepted(questId) {
  return { quests: (current) => ({ ...current, quests: (current.quests || []).map((quest) => (quest.id === questId && quest.state === 'available' ? { ...quest, state: 'active' } : quest)) }) };
}
