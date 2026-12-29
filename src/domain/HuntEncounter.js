import { simulateArenaCombat } from './ArenaCombatEngine.js';
import { hpAfterHunt, huntGroupForTeam } from './HuntTeamPolicy.js';
import { rareMonster } from './RareMonsterPolicy.js';

export const HUNT_ENEMIES = Object.freeze([
  Object.freeze({ id: 'frayed-mite', name: 'Frayed Mite', hp: 8, attack: 4, defense: 0, speed: 10, critChance: 0, retaliation: 2, gold: 1, experience: 10, dropChance: 0.24, visualAssetId: 'mob.mold-mite.v1' }),
  Object.freeze({ id: 'hollow-crow', name: 'Hollow Crow', hp: 12, attack: 5, defense: 0, speed: 10, critChance: 0, retaliation: 3, gold: 2, experience: 15, dropChance: 0.30, visualAssetId: 'mob.ash-raven.v1' }),
  Object.freeze({ id: 'thread-wolf', name: 'Thread Wolf', hp: 18, attack: 6, defense: 0, speed: 10, critChance: 0, retaliation: 4, gold: 3, experience: 20, dropChance: 0.36, visualAssetId: 'mob.ridge-wolf.v1' }),
]);

function clampRoll(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(0.999999, numeric));
}

export function pickHuntEnemy(roll = 0) {
  const index = Math.floor(clampRoll(roll) * HUNT_ENEMIES.length);
  return HUNT_ENEMIES[index] || HUNT_ENEMIES[0];
}

function positiveInteger(value, label) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`Hunt requires positive ${label}.`);
  return value;
}

/**
 * Canonical Hunt combat on the shared automatic battle engine.
 * Hunt owns encounter selection/reward projection while AutomaticBattleSimulator
 * owns HP mutation, initiative, Crit, effects, resistances, and turn history.
 *
 * A `rare` Hunt meets one golden monster. In a group it leads ordinary ones.
 */
export function resolveAutomaticHunt({ player, currentHealth, teammates = [], enemyRoll = 0, encounter = null, rare = false, context = {}, placements = {}, random = Math.random } = {}) {
  if (!player || typeof player !== 'object') throw new Error('Hunt requires a player combatant.');
  const playerId = String(player.id || '').trim();
  if (!playerId) throw new Error('Hunt requires a player id.');
  const maxHp = positiveInteger(player.maxHp, 'Health');
  if (!Number.isInteger(currentHealth) || currentHealth <= 0 || currentHealth > maxHp) {
    throw new Error('Hunt requires current Health between 1 and maximum Health.');
  }

  const ordinary = encounter ? { ...encounter } : pickHuntEnemy(enemyRoll);
  const enemy = rare ? rareMonster(ordinary) : ordinary;
  const enemyId = `hunt-enemy:${enemy.id}`;
  const signatureSkillsEnabled = Boolean(enemy.skillCode
    || player.weaponFamily
    || player.equipment?.weapon?.weaponFamily
    || player.equippedItem?.weaponFamily);
  const playerCombatant = {
    ...player,
    id: playerId,
    hp: currentHealth,
    maxHp,
    ...(signatureSkillsEnabled && !player.skillCode && !player.signatureSkillId && !player.weaponFamily
      && !player.equipment?.weapon?.weaponFamily && !player.equippedItem?.weaponFamily
      ? { skillCode: 'threadsong' }
      : {}),
  };
  const combatant = (monster) => ({
    ...monster,
    id: enemyId,
    displayName: monster.name,
    maxHp: monster.maxHp || monster.hp,
    tags: ['hunt-enemy', ...(monster.tags || [])],
    ...(!monster.skillCode && signatureSkillsEnabled ? { skillCode: 'threadsong' } : {}),
  });
  const group = huntGroupForTeam(1 + teammates.length);
  const enemies = Array.from({ length: group.count }, (_, index) => {
    const leads = rare && index === 0;
    const monster = combatant(leads ? enemy : ordinary);
    if (teammates.length === 0) return monster;
    const id = index === 0 ? enemyId : `${enemyId}:${index + 1}`;
    const hp = Math.round(monster.maxHp * group.hp);
    const name = leads ? enemy.name : `${ordinary.name} ${rare ? index : index + 1}`;
    return { ...monster, id, name, displayName: name, hp, maxHp: hp, attack: monster.attack + group.attack };
  });
  const battle = simulateArenaCombat({
    players: [playerCombatant, ...teammates],
    enemies,
    placements,
    context: { ...context, activity: 'hunt', playerId, enemyId: enemy.id, formationSnapshot: placements },
  });

  const playerAfter = battle.combatants.find((combatant) => combatant.id === playerId);
  const victory = battle.outcome === 'victory';
  const remainingHp = hpAfterHunt(Number(playerAfter?.hp || 0), victory);
  const enemyIds = new Set(enemies.map((candidate) => candidate.id));
  const attacksRequired = battle.turns.filter((turn) => turn.actorId === playerId && enemyIds.has(turn.targetId)).length;
  const team = teammates.map((teammate) => ({
    id: teammate.id,
    name: teammate.name,
    startingHp: teammate.hp,
    hp: hpAfterHunt(battle.combatants.find((combatant) => combatant.id === teammate.id).hp, victory),
    maxHp: teammate.maxHp,
  }));
  const damageTaken = Math.max(0, currentHealth - remainingHp);
  const attackPower = Math.max(1, Math.floor(Number(player.attack || 1)));
  const gold = victory ? Math.round(enemy.gold * group.reward) : 0;
  const experience = victory ? Math.round(enemy.experience * group.reward) : 0;

  return {
    enemy: { ...enemy },
    enemyCount: group.count,
    rare: Boolean(rare),
    team,
    attackPower,
    maxHealth: maxHp,
    startingHp: currentHealth,
    attacksRequired,
    damageTaken,
    remainingHp,
    victory,
    gold,
    experience,
    xp: experience,
    threadDust: gold,
    dropChance: victory ? enemy.dropChance : 0,
    battle,
  };
}

/**
 * Legacy compatibility helper retained for focused migration callers/tests.
 * New Hunt application flow uses resolveAutomaticHunt above.
 */
export function resolveHunt({ attackPower, maxHealth, currentHealth = maxHealth, enemyRoll = 0 }) {
  if (!Number.isInteger(attackPower) || attackPower <= 0) throw new Error('Hunt requires positive Attack.');
  if (!Number.isInteger(maxHealth) || maxHealth <= 0) throw new Error('Hunt requires positive Health.');
  if (!Number.isInteger(currentHealth) || currentHealth <= 0 || currentHealth > maxHealth) throw new Error('Hunt requires current Health between 1 and maximum Health.');

  const enemy = pickHuntEnemy(enemyRoll);
  const attacksRequired = Math.max(1, Math.ceil(enemy.hp / attackPower));
  const enemyHits = Math.max(0, attacksRequired - 1);
  const damageTaken = enemyHits * enemy.retaliation;
  const remainingHp = Math.max(0, currentHealth - damageTaken);
  const victory = remainingHp > 0;
  const gold = victory ? enemy.gold : 0;
  const experience = victory ? enemy.experience : 0;

  return {
    enemy: { ...enemy },
    attackPower,
    maxHealth,
    startingHp: currentHealth,
    attacksRequired,
    damageTaken,
    remainingHp,
    victory,
    gold,
    experience,
    xp: experience,
    threadDust: gold,
    dropChance: victory ? enemy.dropChance : 0,
  };
}
