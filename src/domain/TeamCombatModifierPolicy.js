import { EQUIPMENT_EFFECT_CATALOG } from './EquipmentBattleEffectPolicy.js';

/** Hard limits, so stacked traits and run cards stay inside the engine's contract. */
export const TEAM_MODIFIER_LIMITS = Object.freeze({
  attack: 200, defense: 200, speed: 40, critChance: 0.75, mana: 100, manaGain: 80,
  healingPower: 60, movementSpeed: 2, firstHit: 40, rangeTiles: 6, threat: 1000,
});

const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

/**
 * The single vocabulary traits and run cards use to change a combatant before the
 * simulation. Modifiers are plain data; nothing here touches HP or max HP.
 */
export function addCombatModifier(combatant, modifier) {
  if (!modifier) return combatant;
  const limits = TEAM_MODIFIER_LIMITS;
  const bonuses = combatant.combatBonuses || {};
  const next = {
    ...combatant,
    attack: clamp(combatant.attack + (modifier.attack || 0), 1, limits.attack),
    defense: clamp(combatant.defense + (modifier.defense || 0), 0, limits.defense),
    speed: clamp(combatant.speed + (modifier.speed || 0), 1, Math.max(combatant.speed, limits.speed)),
    critChance: clamp(combatant.critChance + (modifier.critChance || 0), 0, Math.max(combatant.critChance, limits.critChance)),
    mana: clamp((combatant.mana || 0) + (modifier.mana || 0), 0, limits.mana),
    manaGain: clamp((combatant.manaGain ?? 35) + (modifier.manaGain || 0), 0, limits.manaGain),
    firstActionDamageBonus: clamp((combatant.firstActionDamageBonus || 0) + (modifier.firstHit || 0), 0, limits.firstHit),
    threat: clamp((combatant.threat || 0) + (modifier.threat || 0), 0, limits.threat),
    combatBonuses: {
      healingPower: clamp((bonuses.healingPower || 0) + (modifier.healingPower || 0), 0, limits.healingPower),
      movementSpeed: clamp((bonuses.movementSpeed || 0) + (modifier.movementSpeed || 0), 0, limits.movementSpeed),
    },
  };
  if (modifier.range) next.rangeTiles = clamp(combatant.rangeTiles + modifier.range, 1, limits.rangeTiles);
  if (modifier.targetingProfile) next.targetingProfile = modifier.targetingProfile;
  if (modifier.effects) next.effects = [...(combatant.effects || []), ...modifier.effects.map((effect) => ({ ...effect }))];
  if (modifier.onHit) {
    if (!EQUIPMENT_EFFECT_CATALOG[modifier.onHit]) throw new Error(`Unknown on-hit effect: ${modifier.onHit}`);
    next.equipmentEffectCodes = [...new Set([...(combatant.equipmentEffectCodes || []), modifier.onHit])];
  }
  return next;
}
