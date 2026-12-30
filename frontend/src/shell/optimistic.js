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
const drink = (potions, potionId) => potions.map((potion) => (potion.id === potionId ? { ...potion, quantity: potion.quantity - 1, ...(potion.owned ? { owned: potion.owned - 1 } : {}) } : potion));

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

const duelsWith = (current, change) => (current?.duels ? { ...current, duels: { ...current.duels, ...change(current.duels) } } : current);
const without = (challenges, id) => challenges.filter((challenge) => challenge.id !== id);

/** Asking for a Duel. Whether they say yes is up to them. */
export const guessDuelAsked = (player) => (current) => duelsWith(current, ({ sent }) => (
  sent.some((challenge) => challenge.player.id === player.id) ? {} : { sent: [{ id: `asking-${player.id}`, player }, ...sent] }
));

/** Saying not now, taking a challenge back, or having seen a Duel: it is off the screen. */
export const guessDuelGone = (id) => (current) => duelsWith(current, ({ received, sent, fought }) => ({ received: without(received, id), sent: without(sent, id), fought: without(fought, id) }));

/** Giving a potion to one fighter in a Dungeon run. */
export function guessRunPotion({ fighterId, potionId }) {
  return (run) => {
    const potion = run.potions?.find((entry) => entry.id === potionId && entry.quantity > 0);
    const fighter = run.team.find((entry) => entry.id === fighterId);
    if (!potion || !fighter || fighter.hp >= fighter.maxHp) return run;
    const uses = Math.max(0, Number(run.potionsLeft ?? 99) - 1);
    return {
      ...run,
      team: run.team.map((entry) => (entry.id === fighterId ? { ...entry, hp: capped(entry.hp, entry.maxHp, potion.heal) } : entry)),
      // Each player has a few uses in one run, whichever potion they pick.
      potions: drink(run.potions, potionId).map((entry) => ({ ...entry, quantity: Math.min(entry.quantity, uses) })),
      ...(run.potionsLeft === undefined ? {} : { potionsLeft: uses }),
      healPlan: (run.healPlan || []).filter((entry) => entry.fighterId !== fighterId),
    };
  };
}

/** Drinking the plan the server wrote for the whole team. */
export function guessRunHeal() {
  return (run) => (run.healPlan || []).reduce((healed, drinkOne) => guessRunPotion(drinkOne)(healed), run);
}

const placed = (fighters, placements) => fighters.map((entry) => (placements[entry.id] ? { ...entry, position: placements[entry.id] } : entry));
const unready = (players) => players.map((player) => ({ ...player, ready: players.length < 2 }));

/** Moving fighters. In a pair, a move asks both players to get ready again. */
export function guessFormation({ placements }) {
  return (run) => ({
    ...run,
    team: placed(run.team, placements),
    players: unready(run.players),
  });
}

export function guessReady(playerId, { ready }) {
  return (run) => ({ ...run, players: run.players.map((player) => (player.playerId === playerId ? { ...player, ready } : player)) });
}

const withNodes = (run, change) => ({ ...run.map, nodes: run.map.nodes.map((node) => ({ ...node, state: change(node) })) });
const healAll = (team, percent) => team.map((fighter) => (fighter.hp > 0 ? { ...fighter, hp: capped(fighter.hp, fighter.maxHp, Math.max(1, Math.floor((fighter.maxHp * percent) / 100))) } : fighter));

const standing = ({ threat, tiles }) => tiles.map(({ id, enemy, x, y }) => ({ ...threat.find((entry) => entry.id === enemy), id, count: 1, position: { x, y } }));

/** Walking into a room the map already shows: its enemies and where they stand are known. A shop's goods are not. */
export function guessMove({ nodeId }) {
  return (run) => {
    const room = run.map.nodes.find((node) => node.id === nodeId);
    if (run.phase !== 'map' || room?.state !== 'open') return run;
    const quiet = room.type === 'shop' || room.type === 'rest' || Boolean(room.event);
    // What a "?" room offers follows the cards, Gold and HP the server last knew of.
    if ((!quiet && !room.tiles?.length) || (room.event && run.guessed)) return run;
    return {
      ...run,
      phase: quiet ? room.type : 'prepare',
      currentNodeId: nodeId,
      map: withNodes(run, (node) => (node.id === nodeId ? 'current' : node.state === 'open' ? 'locked' : node.state)),
      players: unready(run.players),
      enemies: quiet ? [] : standing(room),
      shop: null,
    };
  };
}

/** Back on the map with this room behind you, and the next ones open. */
function backToMap(run) {
  const here = run.map.nodes.find((node) => node.id === run.currentNodeId);
  return {
    ...run,
    phase: 'map',
    shop: null,
    cardChoices: [],
    map: withNodes(run, (node) => (node.id === here?.id ? 'done' : here?.next.includes(node.id) ? 'open' : node.state)),
  };
}

const inPhase = (phases, change) => (run) => (phases.includes(run.phase) ? change(run) : run);

/** The screen says what each choice does: half the HP back, or training that shows in the next fight. */
export const guessRest = ({ choice }) => inPhase(['rest'], (run) => backToMap(choice === 'heal' ? { ...run, team: healAll(run.team, run.restHealPercent ?? 50), healPlan: [] } : run));
export const guessContinue = () => inPhase(['shop', 'rest', 'event'], backToMap);

/** A "?" room says on each button what it does. Only a choice with odds waits for the server. */
export const guessEvent = ({ optionId }) => inPhase(['event'], (run) => {
  const room = run.map.nodes.find((node) => node.id === run.currentNodeId);
  const option = room?.event?.options.find((entry) => entry.id === optionId);
  if (!option?.changes.certain || option.blocked) return run;
  const { fight, card, hurtPercent, healPercent, gold, potionId, result } = option.changes;
  if (fight) {
    const elite = { ...room, type: 'elite', ...fight };
    delete elite.event;
    return { ...run, phase: 'prepare', enemies: standing(elite), map: { ...run.map, nodes: run.map.nodes.map((node) => (node === room ? elite : node)) } };
  }
  const hurt = (fighter) => (hurtPercent && fighter.hp > 0 ? { ...fighter, hp: Math.max(1, fighter.hp - Math.max(1, Math.floor((fighter.maxHp * hurtPercent) / 100))) } : fighter);
  const team = run.team.map(hurt);
  const potions = potionId ? drink(run.potions, potionId).map((potion) => ({ ...potion, quantity: Math.min(potion.owned ?? potion.quantity, run.potionsLeft ?? 99) })).filter((potion) => potion.quantity > 0) : run.potions;
  return backToMap({
    ...run,
    team: healPercent ? healAll(team, healPercent) : team,
    loot: { ...run.loot, gold: run.loot.gold + gold },
    cards: card ? [...run.cards, card] : run.cards,
    potions,
    healPlan: [],
    lastEvent: { nodeId: room.id, text: result },
  });
});

export const guessCard = ({ cardId }) => inPhase(['card'], (run) => {
  const card = run.cardChoices.find((entry) => entry.id === cardId);
  return backToMap(card ? { ...run, cards: [...run.cards, card] } : run);
});

/** Everything on the shelf has its price and its effect written on it. */
export const guessRunPurchase = ({ sku }) => inPhase(['shop'], (run) => {
  const offer = run.shop?.offers.find((entry) => entry.sku === sku && !entry.sold);
  if (!offer || offer.price > run.loot.gold || (offer.kind === 'heal' && !offer.healPercent)) return run;
  return {
    ...run,
    shop: { ...run.shop, offers: run.shop.offers.map((entry) => (entry === offer ? { ...entry, sold: true } : entry)) },
    loot: { gold: run.loot.gold - offer.price, items: offer.kind === 'item' ? [...run.loot.items, offer.item] : run.loot.items },
    ...(offer.kind === 'heal' ? { team: healAll(run.team, offer.healPercent), healPlan: [] } : {}),
    ...(offer.kind === 'card' ? { cards: [...run.cards, { id: offer.sku.replace(/^card-/, ''), name: offer.name, description: offer.description }] } : {}),
  };
});

/** Leaving always works between fights, and everything found comes along. */
export const guessLeave = () => (run) => (run.phase === 'finished' ? run : { ...run, status: 'left', phase: 'finished', shop: null, cardChoices: [], enemies: [], potions: [], healPlan: [] });

const RUN_GUESSES = Object.freeze({
  potion: guessRunPotion, heal: guessRunHeal, formation: guessFormation, move: guessMove, rest: guessRest,
  continue: guessContinue, event: guessEvent, card: guessCard, buy: guessRunPurchase, leave: guessLeave,
});

/** The guess for one run command, or null when only the server can know, as with every fight. */
export function guessRunCommand(run, action, body, playerId) {
  const guess = action === 'ready' ? guessReady(playerId, body) : RUN_GUESSES[action]?.(body || {});
  if (!guess || guess(run) === run) return null;
  return (current) => { const next = guess(current); return next === current ? current : { ...next, guessed: true }; };
}

const NEW_FIGHTER = 'new:';
/** True for a fighter who is on screen but not yet confirmed. Nothing can be sent about them. */
export const isArriving = (fighter) => String(fighter?.id || '').startsWith(NEW_FIGHTER);

/** Hiring from today's list at the price shown. Who offers next comes with the reply. */
export function guessHire({ offerId }) {
  return (team) => {
    const offer = team.roster?.offers.find((entry) => entry.id === offerId && !entry.hired);
    const mates = team.fighters.filter((fighter) => fighter.kind === 'teammate').length;
    if (!offer || team.locked || mates >= team.maxTeammates || offer.price > team.gold) return team;
    return {
      ...team,
      gold: team.gold - offer.price,
      fighters: [...team.fighters, { ...offer.fighter, id: `${NEW_FIGHTER}${offer.id}`, kind: 'teammate', position: null }],
      roster: { ...team.roster, offers: team.roster.offers.map((entry) => (entry === offer ? { ...entry, hired: true } : entry)) },
    };
  };
}

export const guessTeamFormation = ({ placements }) => (team) => ({ ...team, fighters: placed(team.fighters, placements) });
export const guessDismiss = ({ fighterId }) => (team) => ({ ...team, fighters: team.fighters.filter((fighter) => fighter.id !== fighterId || fighter.kind === 'hero') });

const wearing = (fighter, slot, item) => ({ ...fighter, equipment: { ...fighter.equipment, [slot]: item } });
/** An item moves from whoever wears it. The new stats come with the reply. */
export const guessTeamEquip = ({ fighterId, item }) => (team) => ({
  ...team,
  fighters: team.fighters.map((fighter) => (fighter.id === fighterId ? wearing(fighter, item.slot, item) : fighter.equipment?.[item.slot]?.id === item.id ? wearing(fighter, item.slot, null) : fighter)),
});
export const guessTeamUnequip = ({ fighterId, slot }) => (team) => ({ ...team, fighters: team.fighters.map((fighter) => (fighter.id === fighterId ? wearing(fighter, slot, null) : fighter)) });

/** Sending the team out starts from zero. Every fight and find comes from the server. */
export const guessAutoHuntStart = (settings, team, now = Date.now()) => (view) => ({
  ...view,
  autoHunt: {
    id: 'new', status: 'hunting', startedAt: new Date(now).toISOString(), endsAt: new Date(now + settings.maxMinutes * 60_000).toISOString(), settings, stopReason: null, stopText: null, team,
    totals: { fights: 0, wins: 0, gold: 0, goldLost: 0, xp: 0, potions: 0, itemCount: 0, items: [] },
  },
});
export const guessAutoHuntStop = () => ({ autoHunt, ...view }) => ({ ...view, autoHunt: autoHunt && { ...autoHunt, status: 'finished', stopReason: 'stopped', stopText: 'You called them back' } });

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

/** Looks and titles the player has already opened. The Profile knows which those are. */
export const guessLook = (look) => ({ dashboard: (current) => ({ ...current, character: { ...current.character, visualAssetId: look.visualAssetId } }) });
export const guessTitlesSeen = () => ({ dashboard: (current) => ({ ...current, titleNews: [] }) });
/** `title` null takes it off. */
export const guessTitle = (title) => ({ dashboard: (current) => ({ ...current, titleNews: [], character: { ...current.character, title: title?.name || null } }) });
