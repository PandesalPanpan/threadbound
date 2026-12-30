import { RUN_ROOM_EVENTS, runRoomEvent } from '../content/RunRoomEventCatalog.js';
import { levelRules, runLevel } from './DungeonLevelPolicy.js';
import { drawCards, publicCard } from './RunCardCatalog.js';
import { seededRandom, shuffled } from './SeededRandom.js';

/** Gives every "?" room of a new map its own event. A Guarded Chest also gets the Elite that waits there. */
export function assignRoomEvents(map, { seed, groups }) {
  const random = seededRandom(`events:${seed}`);
  const events = shuffled(RUN_ROOM_EVENTS, random);
  for (const node of map.nodes) {
    if (node.type !== 'event') continue;
    const event = events.pop();
    node.eventId = event.id;
    if (event.options.some((option) => option.fight)) node.eventGroupId = shuffled(groups.elite, random)[0].id;
  }
  return map;
}

const line = (tone, text, extra = {}) => ({ tone, text, ...extra });

/**
 * What each option of a "?" room does, worked out in full before anyone chooses.
 * `effects` is what the button says and `changes` is what happens: the same numbers.
 * Only `chance` is left open, and its odds are written on the button.
 */
export function roomEventOptions(state, stop, { content, potions = [] }) {
  const event = runRoomEvent(stop.eventId);
  const fightGold = content.rewards.fight.gold;
  const earned = (times) => Math.round((fightGold * times * levelRules(runLevel(state)).payPercent) / 100);
  const wantsCard = event.options.filter((option) => option.card);
  const cards = wantsCard.length ? drawCards(state.cards, wantsCard.length, seededRandom(`${state.seed}:event:${stop.id}`)) : [];
  const potion = potions.length ? potions.reduce((least, entry) => (entry.heal < least.heal ? entry : least)) : null;
  return event.options.map((option) => {
    const cost = option.cost ? Math.round(fightGold * option.cost) : 0;
    const gold = option.gold ? earned(option.gold) : 0;
    const cardId = option.card ? cards[wantsCard.indexOf(option)] || null : null;
    const card = cardId ? publicCard(cardId) : null;
    const chance = option.chance ? { percent: option.chance.percent, gold: earned(option.chance.gold) } : null;
    const changes = {
      hurtPercent: option.hurtPercent || 0, healPercent: option.healPercent || 0, attack: option.attack || 0,
      gold: gold - cost, cardId, potionId: option.potion ? potion?.id || null : null,
      fight: Boolean(option.fight), chance,
    };
    const effects = [
      changes.hurtPercent && line('bad', `Everyone loses ${changes.hurtPercent}% HP`),
      option.potion && line('bad', `Give away 1 ${potion?.name || 'potion'}`),
      cost && line('bad', `−${cost} Gold`),
      changes.fight && line('bad', 'Fight an Elite now'),
      changes.fight && line('good', 'Win its Gold, an item and a card'),
      changes.healPercent && line('good', `Everyone heals ${changes.healPercent}% HP`),
      changes.attack && line('good', `+${changes.attack} Attack for the rest of this run`),
      gold && line('good', `+${gold} Gold`),
      card && line('good', `${card.name}: ${card.description}`),
      chance && line('chance', `${chance.percent}% chance: +${chance.gold} Gold`),
      chance && line('chance', `${100 - chance.percent}% chance: nothing`),
    ].filter(Boolean);
    const blocked = cost > state.loot.gold ? `You need ${cost} Gold found in this run`
      : option.potion && !potion ? 'You have no potion to give'
        : option.card && !card ? 'You already have every card'
          : changes.healPercent && state.team.every((fighter) => fighter.hp >= fighter.maxHp) ? 'Everyone is at full HP' : null;
    return { id: option.id, name: option.name, effects, blocked, changes };
  });
}

/** The words for what an option did, for the chat and for the map afterwards. */
export function roomEventResult(changes, { won = null } = {}) {
  const gold = changes.gold + (won ? changes.chance.gold : 0);
  return [
    changes.hurtPercent && `−${changes.hurtPercent}% HP each`,
    changes.healPercent && `+${changes.healPercent}% HP each`,
    changes.potionId && '−1 potion',
    gold && `${gold > 0 ? '+' : '−'}${Math.abs(gold)} Gold`,
    changes.attack && `+${changes.attack} Attack this run`,
    changes.cardId && publicCard(changes.cardId).name,
  ].filter(Boolean).join(' · ');
}
