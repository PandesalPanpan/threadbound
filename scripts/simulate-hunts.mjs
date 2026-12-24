// Seeded Hunt pacing check: how long Hunts last and how much HP they cost by team size.
import { PAID_RECRUITS, FREE_RECRUITS } from '../src/content/TeammateCatalog.js';
import { areaContentForNumber } from '../src/content/AreaContentCatalog.js';
import { emptyEquipmentLoadout } from '../src/domain/EquipmentSlotPolicy.js';
import { buildFighter, fighterCombatant, teammateBaseMaxHealth } from '../src/domain/FighterPolicy.js';
import { resolveAutomaticHunt } from '../src/domain/HuntEncounter.js';
import { resolveTeamFormation } from '../src/domain/TeamFormationPolicy.js';
import { applyTeamTraits } from '../src/domain/TraitPolicy.js';

const runs = Number(process.argv[2] || 100);
const hero = (level) => buildFighter({
  id: 'hero', ownerPlayerId: 'hero', kind: 'hero', name: 'Hero', level, baseAttack: 6, baseMaxHealth: 40 + (level - 1) * 3,
  equipment: emptyEquipmentLoadout(), hp: 999, visualAssetId: null,
});
const mate = (id, level) => {
  const template = [...PAID_RECRUITS, ...FREE_RECRUITS].find((entry) => entry.id === id);
  return buildFighter({
    id, ownerPlayerId: 'hero', kind: 'teammate', name: template.title, level, baseAttack: template.baseAttack,
    baseMaxHealth: teammateBaseMaxHealth(template.baseMaxHealth, level), equipment: emptyEquipmentLoadout(), hp: 999,
    traits: template.traits, naturalProfileCode: template.combatProfileCode, skillCode: template.skillCode, visualAssetId: null,
  });
};
const teams = {
  'Hero alone': [hero(1)],
  'Hero + 1 free': [hero(1), mate('field-hand', 1)],
  'Hero + 3 free': [hero(1), mate('field-hand', 1), mate('stable-hand', 1), mate('fence-lookout', 1)],
  'Hero + 2 paid': [hero(3), mate('tower-guard', 3), mate('wall-archer', 3)],
  'Hero + 3 paid': [hero(3), mate('tower-guard', 3), mate('wall-archer', 3), mate('wayfarer-healer', 3)],
};
for (const [label, fighters] of Object.entries(teams)) {
  const team = resolveTeamFormation(fighters);
  const [player, ...teammates] = applyTeamTraits(team.map(fighterCombatant), team);
  const placements = Object.fromEntries(team.map((fighter) => [fighter.id, fighter.position]));
  const totals = { wins: 0, seconds: 0, heroLoss: 0, teamLoss: 0, fights: 0, gold: 0 };
  for (const encounter of areaContentForNumber(1).huntEncounters) for (let run = 0; run < runs; run += 1) {
    const result = resolveAutomaticHunt({ player, teammates, currentHealth: player.maxHp, encounter, placements, context: { battleId: `hunt-${run}` } });
    totals.fights += 1;
    totals.wins += Number(result.victory);
    totals.seconds += result.battle.durationMs / 1000;
    totals.heroLoss += result.damageTaken / player.maxHp;
    totals.teamLoss += result.team.reduce((sum, member) => sum + member.startingHp - member.hp, 0) / Math.max(1, result.team.reduce((sum, member) => sum + member.maxHp, 0));
    totals.gold += result.gold;
  }
  const average = (value, digits = 1) => (value / totals.fights).toFixed(digits);
  console.log(`${label.padEnd(16)} wins ${Math.round((totals.wins / totals.fights) * 100)}%  ${average(totals.seconds)}s  Hero −${average(totals.heroLoss * 100, 0)}% HP  teammates −${average(totals.teamLoss * 100, 0)}% HP  ${average(totals.gold)} Gold`);
}
