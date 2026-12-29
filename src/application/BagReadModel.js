import { projectCombatLoadout } from '../domain/CombatLoadoutPolicy.js';
import { equipmentSellProtectionReason, equipmentSellValue } from '../domain/EquipmentSellPolicy.js';
import { equipmentStrength } from '../domain/EquipmentStrengthPolicy.js';
import { equipmentSlotUpgrade, relicProgression } from '../domain/RelicProgressionPolicy.js';

/** Owned items with everything the Bag shows or decides on. `wearers` maps an item to the teammate who has it on. */
export function projectBag({ items = [], loadout = {}, wearers = new Map() }) {
  const hero = projectCombatLoadout({ equipment: loadout, equippedItem: loadout.weapon, combatant: { weaponFamily: loadout.weapon?.weaponFamily } });
  const project = (item) => {
    if (!item) return null;
    const progression = relicProgression(item);
    const upgrade = progression.canUpgrade ? equipmentSlotUpgrade(item.slot) : null;
    const own = item.slot === 'weapon' ? projectCombatLoadout({ equipment: { weapon: item }, equippedItem: item, combatant: { team: 'players' } }) : null;
    return {
      ...item,
      progression,
      nextUpgrade: upgrade ? { cost: progression.nextCost, statKey: upgrade.statKey, statIncrease: upgrade.statIncrease, statText: upgrade.statText } : null,
      strength: equipmentStrength(item, { role: (own || hero).profileCode }),
      sellValue: equipmentSellProtectionReason(item) ? null : equipmentSellValue(item),
      wornBy: wearers.get(item.id) || null,
      ...(own ? { combatLoadout: {
        profileCode: own.profileCode,
        role: own.roleLabel,
        basicAction: own.basicActionLabel,
        signatureSkill: own.signatureSkill?.name || null,
      } } : {}),
    };
  };
  return {
    items: items.map(project),
    equipment: Object.fromEntries(Object.entries(loadout).map(([slot, item]) => [slot, project(item)])),
    role: hero.profileCode,
  };
}
