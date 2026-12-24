const recruit = (definition) => Object.freeze({ ...definition, traits: Object.freeze([...definition.traits]) });

/**
 * Recruits a player can hire. `combatProfileCode` and `skillCode` describe how the
 * recruit fights without a Weapon; an equipped Weapon decides the role through the
 * same loadout policy the Hero uses. `visualAssetId` is mapped here, at the content
 * boundary, so persisted teammates only store the template id.
 */
export const FREE_RECRUITS = Object.freeze([
  recruit({ id: 'stable-hand', title: 'Stable Hand', baseAttack: 4, baseMaxHealth: 30, combatProfileCode: 'frontline', skillCode: 'iron-bloom', traits: ['shieldwall', 'swift'], visualAssetId: 'character.stable-runner.v1' }),
  recruit({ id: 'field-hand', title: 'Field Hand', baseAttack: 5, baseMaxHealth: 28, combatProfileCode: 'frontline', skillCode: 'shield-break', traits: ['shieldwall', 'wild'], visualAssetId: 'character.farm-defender.v1' }),
  recruit({ id: 'fence-lookout', title: 'Fence Lookout', baseAttack: 5, baseMaxHealth: 24, combatProfileCode: 'ranged', skillCode: 'thornwake', traits: ['deadeye', 'swift'], visualAssetId: 'character.fence-runner.v1' }),
]);

export const PAID_RECRUITS = Object.freeze([
  recruit({ id: 'tower-guard', title: 'Tower Guard', group: 'frontline', price: 16, baseAttack: 5, baseMaxHealth: 46, combatProfileCode: 'frontline', skillCode: 'iron-bloom', traits: ['shieldwall', 'spellbound'], visualAssetId: 'character.tower-guard.v1' }),
  recruit({ id: 'road-sellsword', title: 'Road Sellsword', group: 'frontline', price: 16, baseAttack: 6, baseMaxHealth: 42, combatProfileCode: 'frontline', skillCode: 'shield-break', traits: ['shieldwall', 'swift'], visualAssetId: 'character.road-sellsword.v1' }),
  recruit({ id: 'mine-breaker', title: 'Mine Breaker', group: 'frontline', price: 18, baseAttack: 7, baseMaxHealth: 40, combatProfileCode: 'frontline', skillCode: 'shield-break', traits: ['shieldwall', 'wild'], visualAssetId: 'character.mine-breaker.v1' }),
  recruit({ id: 'chain-brawler', title: 'Chain Brawler', group: 'frontline', price: 18, baseAttack: 8, baseMaxHealth: 36, combatProfileCode: 'frontline', skillCode: 'blood-pact', traits: ['wild', 'swift'], visualAssetId: 'character.chain-brawler.v1' }),
  recruit({ id: 'wall-archer', title: 'Wall Archer', group: 'ranged', price: 16, baseAttack: 8, baseMaxHealth: 30, combatProfileCode: 'ranged', skillCode: 'thornwake', traits: ['deadeye', 'swift'], visualAssetId: 'character.wall-archer.v1' }),
  recruit({ id: 'trail-hunter', title: 'Trail Hunter', group: 'ranged', price: 16, baseAttack: 8, baseMaxHealth: 32, combatProfileCode: 'ranged', skillCode: 'shadow-lunge', traits: ['deadeye', 'wild'], visualAssetId: 'character.trail-hunter.v1' }),
  recruit({ id: 'ash-reader', title: 'Ash Reader', group: 'ranged', price: 18, baseAttack: 8, baseMaxHealth: 28, combatProfileCode: 'ranged', skillCode: 'ember-burst', traits: ['deadeye', 'spellbound'], visualAssetId: 'character.ash-reader.v1' }),
  recruit({ id: 'wayfarer-healer', title: 'Wayfarer Healer', group: 'support', price: 20, baseAttack: 5, baseMaxHealth: 32, combatProfileCode: 'healer', skillCode: 'mending-chorus', traits: ['lifebinder', 'swift'], visualAssetId: 'character.wayfarer-healer.v1' }),
  recruit({ id: 'herb-mystic', title: 'Herb Mystic', group: 'support', price: 20, baseAttack: 5, baseMaxHealth: 34, combatProfileCode: 'healer', skillCode: 'mending-chorus', traits: ['lifebinder', 'wild'], visualAssetId: 'character.herb-mystic.v1' }),
  recruit({ id: 'rune-novice', title: 'Rune Novice', group: 'support', price: 18, baseAttack: 7, baseMaxHealth: 30, combatProfileCode: 'mana-support', skillCode: 'threadsong', traits: ['spellbound', 'lifebinder'], visualAssetId: 'character.rune-novice.v1' }),
]);

export const RECRUIT_NAMES = Object.freeze([
  'Ansel', 'Brindle', 'Corin', 'Dessa', 'Edda', 'Fenn', 'Greta', 'Hollis', 'Ivo', 'Junia', 'Kestrel', 'Lark',
  'Maren', 'Nell', 'Osric', 'Perrin', 'Quill', 'Rook', 'Sable', 'Tamsin', 'Una', 'Vesper', 'Wren', 'Yarrow',
]);

const TEMPLATES = new Map([...FREE_RECRUITS, ...PAID_RECRUITS].map((template) => [template.id, template]));

export function teammateTemplate(templateId) {
  const template = TEMPLATES.get(String(templateId || ''));
  if (!template) throw new Error(`Unknown teammate template: ${templateId}`);
  return template;
}
