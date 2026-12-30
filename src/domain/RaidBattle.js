import { simulateArenaCombat } from './ArenaCombatEngine.js';
import { fighterCombatant } from './FighterPolicy.js';
import { applyTeamTraits } from './TraitPolicy.js';

/** Long enough for a team to show what it can do, short enough to watch three times. */
export const RAID_FIGHT_MS = 20_000;
/** Healers tire as in a Dungeon and a Duel. */
const HEALING_FATIGUE = 2;
export const RAID_BOSS_UNIT = 'raid-boss';

/**
 * The boss has no Defense, so everyone's hits count. How hard it hits follows the
 * Hero's level and the size of the team, so a new Hero alone lasts long enough to
 * help, and a full team still needs someone in front and someone who heals.
 */
const TEAM_SHARE = Object.freeze([0, 0.32, 0.5, 0.75, 1]);
const bossAttack = ({ level, size, power }) => Math.max(1, Math.round((9 + level * 0.9) * TEAM_SHARE[size] * power));

/**
 * One team against a boss that already has everyone else's wounds. The team steps
 * in rested, whatever a Hunt did to them, and nothing here changes their saved HP.
 */
export function resolveRaidAttack({ fighters, boss, hp, maxHp, attackId }) {
  const rested = fighters.map((fighter) => ({ ...fighterCombatant(fighter), hp: fighter.maxHp, healingFatigue: HEALING_FATIGUE, tags: ['adventurer'] }));
  const placements = Object.fromEntries(fighters.map((fighter) => [fighter.id, fighter.position]));
  const battle = simulateArenaCombat({
    players: applyTeamTraits(rested, fighters),
    enemies: [{
      id: RAID_BOSS_UNIT, name: boss.name, hp, maxHp, attack: bossAttack({ level: fighters[0].level, size: fighters.length, power: boss.power }), defense: 0, speed: boss.pace, critChance: 0.05,
      skillCode: boss.skillCode, targetingProfile: boss.targetingProfile, visualAssetId: boss.visualAssetId, isBoss: true, tags: ['boss'],
    }],
    placements,
    durationMs: RAID_FIGHT_MS,
    context: { activity: 'raid', battleId: attackId, formationSnapshot: placements },
  });
  // The boss never has less than nothing, so the last blow counts only for what was left.
  const left = battle.enemies[0].hp;
  return Object.freeze({ damage: hp - left, hp: left, battle });
}
