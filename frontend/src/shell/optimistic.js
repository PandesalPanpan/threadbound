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
export const withGuesses = (answer, guesses) => (answer ? guesses.reduce((shown, guess) => guess(shown), answer) : answer);
