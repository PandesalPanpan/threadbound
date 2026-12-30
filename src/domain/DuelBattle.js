import { simulateArenaCombat } from './ArenaCombatEngine.js';
import { fighterCombatant } from './FighterPolicy.js';
import { applyTeamTraits } from './TraitPolicy.js';

const LAST_TILE = 7;
/** Healers tire as in a Dungeon, so two healers cannot keep a Duel going forever. */
const HEALING_FATIGUE = 2;
/** Both teams are set up from the bottom of the board. The opponent's is turned around to face the other. */
const across = ({ x, y }) => ({ x: LAST_TILE - x, y: LAST_TILE - y });

function side(captain, label) {
  const fighters = captain?.fighters || [];
  if (!captain?.id || fighters[0]?.id !== captain.id) throw new Error(`Duel requires ${label} to lead their own team.`);
  // Everyone steps into the ring rested, whatever a Hunt did to them.
  const rested = fighters.map((fighter) => ({ ...fighterCombatant(fighter), hp: fighter.maxHp, healingFatigue: HEALING_FATIGUE, tags: ['adventurer', label] }));
  return applyTeamTraits(rested, fighters);
}

/**
 * Two teams of adventurers, each led by a Hero, meet at full HP. Both sides follow
 * the same rules in every way: traits, how they are placed, and how they choose
 * whom to attack. The Duel belongs to the captains, so they are who wins or loses,
 * whoever is left standing. Nothing here changes anyone's saved HP.
 */
export function resolveDuelBattle({ challenger, opponent, duelId = null } = {}) {
  if (challenger?.id && challenger.id === opponent?.id) {
    throw Object.assign(new Error('You cannot Duel yourself.'), { code: 'duel_self_target' });
  }
  const players = side(challenger, 'challenger');
  const enemies = side(opponent, 'opponent').map((combatant) => ({ ...combatant, team: 'enemies' }));
  const placements = Object.fromEntries([
    ...challenger.fighters.map((fighter) => [fighter.id, fighter.position]),
    ...opponent.fighters.map((fighter) => [fighter.id, across(fighter.position)]),
  ]);
  const battle = simulateArenaCombat({
    players,
    enemies,
    placements,
    context: { activity: 'duel', battleId: duelId, challengerId: challenger.id, opponentId: opponent.id, evenSides: true, formationSnapshot: placements },
  });
  const outcome = { victory: 'win', defeat: 'loss' }[battle.outcome] || 'draw';
  const winnerId = { win: challenger.id, loss: opponent.id }[outcome] || null;
  const loserId = { win: opponent.id, loss: challenger.id }[outcome] || null;
  return Object.freeze({
    outcome,
    challengerId: challenger.id,
    opponentId: opponent.id,
    winnerId,
    loserId,
    battle: { ...battle, winnerId, loserId },
  });
}
