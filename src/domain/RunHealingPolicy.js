/** A potion that mostly heals nothing is better kept: at least this share of it must count. */
const WORTH_IT = 0.5;

/**
 * Which potions bring the whole team back with the fewest drinks, or as close as
 * the player's potions allow. A scratch no potion is worth is left alone, so a
 * plan never quietly empties the bag. The player sees its length before using it.
 */
export function planTeamHealing({ team, potions, uses }) {
  const missing = new Map(team.filter((fighter) => fighter.hp > 0 && fighter.hp < fighter.maxHp).map((fighter) => [fighter.id, fighter.maxHp - fighter.hp]));
  const left = potions.map(({ id, heal, quantity }) => ({ id, heal, quantity }));
  const plan = [];
  while (plan.length < uses) {
    let best = null;
    for (const potion of left) {
      if (potion.quantity <= 0) continue;
      for (const [fighterId, hurt] of missing) {
        const heal = Math.min(hurt, potion.heal);
        if (heal < potion.heal * WORTH_IT) continue;
        const option = { potion, fighterId, heal, finishes: heal === hurt };
        // The biggest heal first. When equal: finish someone, then spend the smaller potion.
        const better = !best || option.heal > best.heal
          || (option.heal === best.heal && (Number(option.finishes) - Number(best.finishes) || best.potion.heal - potion.heal) > 0);
        if (better) best = option;
      }
    }
    if (!best) break;
    best.potion.quantity -= 1;
    missing.set(best.fighterId, missing.get(best.fighterId) - best.heal);
    if (!missing.get(best.fighterId)) missing.delete(best.fighterId);
    plan.push({ fighterId: best.fighterId, potionId: best.potion.id, heal: best.heal });
  }
  return plan;
}
