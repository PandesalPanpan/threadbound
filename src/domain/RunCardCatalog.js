const FRONT_ROW = 5;
const BACK_ROW = 7;
const role = (name, modifier) => ({ fighter }) => (fighter.role === name ? modifier : null);
const everyone = (modifier) => () => modifier;
const row = (y, modifier) => ({ fighter }) => (fighter.position.y === y ? modifier : null);
const allyBeside = ({ fighter, team }) => team.some((ally) => ally.id !== fighter.id
  && Math.max(Math.abs(ally.position.x - fighter.position.x), Math.abs(ally.position.y - fighter.position.y)) === 1);
const card = (definition) => Object.freeze(definition);

/**
 * Cards last for one run. `modifier` changes a fighter before each fight and can
 * read the starting formation; the other fields change enemies or run rules.
 */
export const RUN_CARDS = Object.freeze([
  // Formation cards: where fighters stand decides who gains.
  card({ id: 'hold-the-line', name: 'Hold the Line', rarity: 'common', description: 'Front row fighters gain +3 Defense.', modifier: row(FRONT_ROW, { defense: 3 }) }),
  card({ id: 'back-row-drills', name: 'Back Row Drills', rarity: 'common', description: 'Back row fighters gain +4 Attack.', modifier: row(BACK_ROW, { attack: 4 }) }),
  card({ id: 'shoulder-to-shoulder', name: 'Shoulder to Shoulder', rarity: 'common', description: 'Fighters who start next to an ally gain +2 Defense and +1 Attack.', modifier: (context) => (allyBeside(context) ? { defense: 2, attack: 1 } : null) }),
  card({ id: 'lone-wolf', name: 'Lone Wolf', rarity: 'uncommon', description: 'Fighters who start with no ally next to them gain +4 Attack and +2 Speed.', modifier: (context) => (allyBeside(context) ? null : { attack: 4, speed: 2 }) }),
  card({ id: 'flankers', name: 'Flankers', rarity: 'uncommon', description: 'Fighters who start in the two outer columns on either side gain +3 Speed and +15% critical hits.', modifier: ({ fighter }) => (fighter.position.x <= 1 || fighter.position.x >= 6 ? { speed: 3, critChance: 0.15 } : null) }),
  // Tactics cards: how a fight plays out.
  card({ id: 'challenge', name: 'Challenge', rarity: 'uncommon', description: 'Enemies that hunt your back row attack the closest fighter instead.', enemyModifier: { targetingProfile: 'nearest' } }),
  card({ id: 'long-reach', name: 'Long Reach', rarity: 'common', description: 'Ranged fighters and healers reach 1 tile farther and gain +2 Attack.', modifier: ({ fighter }) => (fighter.role === 'frontline' ? null : { range: 1, attack: 2 }) }),
  card({ id: 'opening-volley', name: 'Opening Volley', rarity: 'common', description: 'Each fighter’s first hit deals +8 damage.', modifier: everyone({ firstHit: 8 }) }),
  card({ id: 'ember-oil', name: 'Ember Oil', rarity: 'uncommon', description: 'Frontline attacks set enemies on fire.', modifier: role('frontline', { onHit: 'ember_edge' }) }),
  card({ id: 'frost-tips', name: 'Frost Tips', rarity: 'uncommon', description: 'Ranged attacks slow enemies.', modifier: role('ranged', { onHit: 'frost_edge' }) }),
  card({ id: 'venom-coating', name: 'Venom Coating', rarity: 'rare', description: 'Every fighter’s attacks poison enemies.', modifier: everyone({ onHit: 'venom_edge' }) }),
  card({ id: 'battle-hymn', name: 'Battle Hymn', rarity: 'uncommon', description: 'The team starts each fight with 50 Mana.', modifier: everyone({ mana: 50 }) }),
  card({ id: 'deep-focus', name: 'Deep Focus', rarity: 'rare', description: 'Every attack builds 15 more Mana.', modifier: everyone({ manaGain: 15 }) }),
  card({ id: 'last-stand', name: 'Last Stand', rarity: 'rare', description: 'With 3 or fewer fighters left, everyone gains +4 Attack and +2 Defense.', modifier: ({ team }) => (team.length <= 3 ? { attack: 4, defense: 2 } : null) }),
  card({ id: 'reckless-charge', name: 'Reckless Charge', rarity: 'common', description: 'Frontline fighters gain +5 Attack but lose 2 Defense.', modifier: role('frontline', { attack: 5, defense: -2 }) }),
  // Survival cards: change the run itself.
  card({ id: 'steady-hands', name: 'Steady Hands', rarity: 'common', description: 'Healing in fights restores +4 HP each time.', modifier: everyone({ healingPower: 4 }) }),
  card({ id: 'field-medic', name: 'Field Medic', rarity: 'uncommon', description: 'Everyone still standing recovers 12% of max HP after each win.', healAfterWinPercent: 12 }),
  card({ id: 'second-chance', name: 'Second Chance', rarity: 'rare', description: 'Once per run, the first teammate who would die in a won fight survives with 1 HP.', savesTeammateOnce: true }),
  card({ id: 'treasure-sense', name: 'Treasure Sense', rarity: 'common', description: 'Fights give 50% more Gold.', goldPercent: 50 }),
]);

const BY_ID = new Map(RUN_CARDS.map((entry) => [entry.id, entry]));

export function runCard(cardId) {
  const found = BY_ID.get(cardId);
  if (!found) throw new Error(`Unknown run card: ${cardId}`);
  return found;
}

export function publicCard(cardId) {
  const { id, name, description, rarity } = runCard(cardId);
  return { id, name, description, rarity };
}

const RARITY_WEIGHT = Object.freeze({ common: 5, uncommon: 3, rare: 1.5 });

/** Up to `count` different cards the team does not hold yet. */
export function drawCards(ownedCardIds, count, random) {
  const pool = RUN_CARDS.filter((entry) => !ownedCardIds.includes(entry.id));
  const drawn = [];
  while (drawn.length < count && pool.length > 0) {
    let roll = random() * pool.reduce((sum, entry) => sum + RARITY_WEIGHT[entry.rarity], 0);
    const index = pool.findIndex((entry) => (roll -= RARITY_WEIGHT[entry.rarity]) < 0);
    drawn.push(pool.splice(Math.max(0, index), 1)[0].id);
  }
  return drawn;
}
