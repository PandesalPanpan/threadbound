/**
 * Both sides in their places, before anything has happened. It holds only what
 * the room already showed, so it says nothing about how the fight will go.
 */
export function standingReplay({ team, enemies }) {
  const unit = (fighter, side, extra) => ({
    id: fighter.id, team: side, displayName: fighter.name, name: fighter.name, visualAssetId: fighter.visualAssetId,
    hp: fighter.maxHp, maxHp: fighter.maxHp, mana: 0, maxMana: 100, shield: 0, effects: [], x: fighter.position.x, y: fighter.position.y, ...extra,
  });
  return {
    combatants: [
      ...team.filter((fighter) => fighter.hp > 0 && fighter.position).map((fighter) => unit(fighter, 'players', { hp: fighter.hp, signatureSkill: fighter.skill })),
      ...enemies.filter((enemy) => enemy.position).map((enemy) => unit(enemy, 'enemies', { isBoss: enemy.role === 'boss' || String(enemy.visualAssetId).startsWith('boss.') })),
    ],
    events: [],
    durationMs: 1000,
    context: { activity: 'dungeon', battleId: 'waiting' },
  };
}
