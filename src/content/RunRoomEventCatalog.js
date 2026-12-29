const event = (definition) => Object.freeze({ ...definition, options: Object.freeze(definition.options.map(Object.freeze)) });

/**
 * The "?" rooms of a Dungeon run. Plain data: `RunRoomEventPolicy` turns each option
 * into the exact effect the player reads on its button. Walking on is always possible.
 *
 * An option may hold: `hurtPercent` and `healPercent` (of max HP, everyone alive),
 * `attack` (rest of the run), `gold` and `cost` (in ordinary fights' worth of Gold),
 * `card` (one named card), `potion` (gives away the leader's smallest potion),
 * `fight` (an Elite waits here), and `chance` ({ percent, gold }), the only thing that is ever random.
 */
export const RUN_ROOM_EVENTS = Object.freeze([
  event({
    id: 'blood-shrine', name: 'Blood Shrine', note: 'Trade HP for a card.', visualAssetId: 'icon.curse.v1', intro: 'The stone is warm. It gives to those who give.',
    options: [{ id: 'kneel', name: 'Kneel', hurtPercent: 15, card: true }, { id: 'warm', name: 'Warm your hands', healPercent: 15 }],
  }),
  event({
    id: 'guarded-chest', name: 'Guarded Chest', note: 'An Elite sits on it. You may walk past.', visualAssetId: 'icon.chest.v1', intro: 'Something large is asleep on the lid.',
    options: [{ id: 'fight', name: 'Fight for it', fight: true }],
  }),
  event({
    id: 'wounded-traveller', name: 'Wounded Traveller', note: 'Needs a potion, and pays for it.', visualAssetId: 'icon.health-potion.v1', intro: '"Spare a potion? I can make it worth your while."',
    options: [
      { id: 'sell', name: 'Take their purse', potion: true, gold: 3 },
      { id: 'learn', name: 'Learn their trick', potion: true, card: true },
    ],
  }),
  event({
    id: 'coin-well', name: 'Coin Well', note: 'Drink, or try your luck.', visualAssetId: 'icon.water.v1', intro: 'Clear water, and Gold at the bottom.',
    options: [
      { id: 'toss', name: 'Toss in Gold', cost: 1, chance: { percent: 50, gold: 3 } },
      { id: 'drink', name: 'Drink', healPercent: 20 },
    ],
  }),
  event({
    id: 'old-camp', name: 'Old Camp', note: 'Food, a whetstone, or their Gold.', visualAssetId: 'icon.camp.v1', intro: 'The fire is still warm. Nobody is coming back.',
    options: [
      { id: 'eat', name: 'Eat what is left', healPercent: 30 },
      { id: 'sharpen', name: 'Use their whetstone', attack: 2 },
      { id: 'search', name: 'Search the bags', gold: 2 },
    ],
  }),
  event({
    id: 'training-post', name: 'Training Post', note: 'Train hard, or patch up.', visualAssetId: 'icon.target.v1', intro: 'Straw enemies. They do not hit back. Much.',
    options: [
      { id: 'train', name: 'Train hard', hurtPercent: 10, attack: 3 },
      { id: 'patch', name: 'Patch up', healPercent: 25 },
    ],
  }),
  event({
    id: 'card-peddler', name: 'Card Peddler', note: 'Two cards, cheaper than a Shop.', visualAssetId: 'icon.quest-scroll.v1', intro: '"One card each. I have a bad knee and a long way up."',
    options: [
      { id: 'first', name: 'Buy the first card', cost: 1.5, card: true },
      { id: 'second', name: 'Buy the second card', cost: 1.5, card: true },
    ],
  }),
]);

const BY_ID = new Map(RUN_ROOM_EVENTS.map((entry) => [entry.id, entry]));

export function runRoomEvent(eventId) {
  const found = BY_ID.get(eventId);
  if (!found) throw new Error(`Unknown run room event: ${eventId}`);
  return found;
}
