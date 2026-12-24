import { maxHpGrowthForLevels } from './CharacterGrowthPolicy.js';
import { deriveCharacterStats } from './CharacterStatPolicy.js';
import { projectCombatLoadout } from './CombatLoadoutPolicy.js';
import { heroTraits } from './TraitPolicy.js';

const HERO_DEFAULT_SKILL = 'threadsong';

/** Teammates grow by level exactly like the Hero: more max HP, never free Attack. */
export function teammateBaseMaxHealth(baseMaxHealth, level) {
  return baseMaxHealth + maxHpGrowthForLevels(level - 1);
}

/**
 * One fighter snapshot for Heroes and hired teammates, built from the canonical
 * stat, growth, Equipment, and loadout policies. `traits` is omitted for Heroes
 * because their trait follows the equipped Weapon.
 */
export function buildFighter({
  id, ownerPlayerId, kind, name, level, baseAttack, baseMaxHealth, equipment, hp,
  position = null, traits = null, naturalProfileCode = null, skillCode = null, visualAssetId,
}) {
  const stats = deriveCharacterStats({ baseAttack, maxHealth: baseMaxHealth, equipment });
  const weapon = equipment.weapon || null;
  const loadout = projectCombatLoadout({
    equipment,
    equippedItem: weapon,
    combatant: {
      team: 'players',
      combatProfileCode: weapon ? null : naturalProfileCode,
      skillCode: skillCode || (weapon?.weaponFamily ? null : HERO_DEFAULT_SKILL),
    },
  });
  const skill = loadout.signatureSkill;
  return {
    id,
    ownerPlayerId,
    kind,
    name,
    level,
    role: loadout.role,
    roleLabel: loadout.roleLabel,
    visualAssetId,
    hp: Math.max(0, Math.min(stats.maxHp, hp)),
    maxHp: stats.maxHp,
    attack: stats.attack,
    defense: stats.defense,
    speed: stats.speed,
    critChance: stats.critChance,
    traits: traits || heroTraits(loadout.profileCode),
    skill: skill ? { id: skill.id, name: skill.name, description: skill.description } : null,
    equipment,
    position,
    combatProfileCode: loadout.profileCode,
    attackRangeTiles: loadout.attackRangeTiles,
  };
}

/** Public contract shape: drops combat-only fields kept on run snapshots. */
export function publicFighter({ combatProfileCode, attackRangeTiles, ...fighter }) {
  return structuredClone(fighter);
}

export function fighterCombatant(fighter) {
  return {
    id: fighter.id,
    playerId: fighter.id,
    combatantId: fighter.id,
    name: fighter.name,
    displayName: fighter.name,
    team: 'players',
    hp: fighter.hp,
    maxHp: fighter.maxHp,
    attack: fighter.attack,
    defense: fighter.defense,
    speed: fighter.speed,
    critChance: fighter.critChance,
    combatProfileCode: fighter.combatProfileCode,
    combatRole: fighter.role,
    rangeTiles: fighter.attackRangeTiles,
    skillCode: fighter.skill?.id || null,
    equipment: fighter.equipment,
    equippedItem: fighter.equipment.weapon || null,
    visualAssetId: fighter.visualAssetId,
  };
}
