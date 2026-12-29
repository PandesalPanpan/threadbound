import { ARC_EQUIPMENT_TEMPLATE_RULES } from './ArcEquipmentTemplatePolicy.js';

/**
 * One number for how much an item gives, from the weights the item budget already
 * uses: 1 Attack, 1 Defense, 1 Speed, 4 Max HP or 1% Crit are worth the same, and a
 * special effect adds 1. A bonus the wearer cannot use counts for nothing: Attack
 * works on Weapons only, and Healing only for a healer.
 */
export function equipmentStrength(item, { role = 'frontline' } = {}) {
  if (!item) return 0;
  const total = Object.entries(ARC_EQUIPMENT_TEMPLATE_RULES.statWeights).reduce((sum, [stat, weight]) => {
    if (stat === 'attackBonus' && item.slot !== 'weapon') return sum;
    if (stat === 'healingPowerBonus' && role !== 'healer') return sum;
    return sum + Math.max(0, Number(item[stat] ?? 0) || 0) * weight;
  }, 0);
  const effects = (item.effectCodes || []).filter((code) => code !== 'none').length;
  return Math.round((total + effects) * 10) / 10;
}
