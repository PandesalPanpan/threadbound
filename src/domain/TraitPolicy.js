import { addCombatModifier } from './TeamCombatModifierPolicy.js';

const tier = (count, text, forCombatant) => Object.freeze({ count, text, forCombatant });
const isRole = (role) => (combatant) => combatant.combatRole === role;
const onlyFor = (matches, modifier) => (combatant) => (matches(combatant) ? modifier : null);
const everyone = (modifier) => () => modifier;

/** Tiers replace each other: the highest tier reached is the one that applies. */
export const TRAITS = Object.freeze([
  Object.freeze({
    id: 'shieldwall', name: 'Shieldwall', summary: 'Frontline fighters gain Defense',
    tiers: Object.freeze([
      tier(2, '+2', onlyFor(isRole('frontline'), { defense: 2 })),
      tier(4, '+4', onlyFor(isRole('frontline'), { defense: 4 })),
    ]),
  }),
  Object.freeze({
    id: 'deadeye', name: 'Deadeye', summary: 'Ranged fighters gain Attack',
    tiers: Object.freeze([
      tier(2, '+4', onlyFor(isRole('ranged'), { attack: 4 })),
      tier(4, '+6', onlyFor(isRole('ranged'), { attack: 6 })),
    ]),
  }),
  Object.freeze({
    id: 'spellbound', name: 'Spellbound', summary: 'The team starts each fight with Mana and builds more with each attack',
    tiers: Object.freeze([
      tier(2, '90 and +20', everyone({ mana: 90, manaGain: 20 })),
      tier(4, '100 and +20', everyone({ mana: 100, manaGain: 20 })),
    ]),
  }),
  Object.freeze({
    id: 'lifebinder', name: 'Lifebinder', summary: 'Healing is stronger and everyone gains Defense',
    tiers: Object.freeze([tier(2, '+1 healing, +1 Defense', everyone({ healingPower: 1, defense: 1 }))]),
  }),
  Object.freeze({
    id: 'swift', name: 'Swift', summary: 'The team gains Speed',
    tiers: Object.freeze([tier(2, '+2', everyone({ speed: 2 }))]),
  }),
  Object.freeze({
    id: 'wild', name: 'Wild', summary: 'The team gains critical hit chance',
    tiers: Object.freeze([tier(2, '+12%', everyone({ critChance: 0.12 }))]),
  }),
]);

const HERO_TRAIT_BY_PROFILE = Object.freeze({
  frontline: 'shieldwall',
  ranged: 'deadeye',
  healer: 'lifebinder',
  'mana-support': 'spellbound',
});

/** The Hero's trait follows their Weapon, so gear changes which bonus they feed. */
export function heroTraits(combatProfileCode) {
  return [HERO_TRAIT_BY_PROFILE[combatProfileCode]].filter(Boolean);
}

function activeTier(trait, count) {
  return [...trait.tiers].reverse().find((candidate) => count >= candidate.count) || null;
}

function traitCounts(fighters) {
  const counts = new Map();
  for (const fighter of fighters) {
    for (const id of new Set(fighter.traits || [])) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

export function projectTeamTraits(fighters) {
  const counts = traitCounts(fighters);
  return TRAITS.filter((trait) => counts.has(trait.id)).map((trait) => {
    const count = counts.get(trait.id);
    return {
      id: trait.id,
      name: trait.name,
      summary: trait.summary,
      description: `${trait.summary}: ${trait.tiers.map((entry) => `${entry.count} fighters ${entry.text}`).join(', ')}.`,
      count,
      nextAt: trait.tiers.find((entry) => entry.count > count)?.count ?? null,
      active: Boolean(activeTier(trait, count)),
      tiers: trait.tiers.map((entry) => ({ count: entry.count, text: entry.text, reached: count >= entry.count })),
      memberIds: fighters.filter((fighter) => (fighter.traits || []).includes(trait.id)).map((fighter) => fighter.id),
    };
  });
}

export function applyTeamTraits(combatants, fighters) {
  const counts = traitCounts(fighters);
  const tiers = TRAITS.map((trait) => activeTier(trait, counts.get(trait.id) || 0)).filter(Boolean);
  return combatants.map((combatant) => tiers.reduce(
    (current, active) => addCombatModifier(current, active.forCombatant(current)),
    combatant,
  ));
}
