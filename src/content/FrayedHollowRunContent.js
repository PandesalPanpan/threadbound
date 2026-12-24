const enemy = (definition) => Object.freeze({ defense: 1, speed: 10, critChance: 0.05, targetingProfile: 'nearest', behavior: 'Attacks the closest fighter', ...definition });
const HUNTS_BACK_ROW = Object.freeze({ targetingProfile: 'backline', behavior: 'Attacks your back row' });

const ENEMIES = Object.freeze({
  'frayed-wisp': enemy({ id: 'frayed-wisp', name: 'Frayed Wisp', visualAssetId: 'mob.grave-wisp.v1', combatProfileCode: 'ranged', skillCode: 'mire-song', hp: 37, attack: 8 }),
  'hollow-stalker': enemy({ id: 'hollow-stalker', name: 'Hollow Stalker', visualAssetId: 'mob.shade-drifter.v1', combatProfileCode: 'frontline', skillCode: 'shadow-lunge', hp: 41, attack: 8, speed: 13, critChance: 0.1, ...HUNTS_BACK_ROW }),
  'silkbound-guard': enemy({ id: 'silkbound-guard', name: 'Silkbound Guard', visualAssetId: 'mob.town-watcher.v1', combatProfileCode: 'frontline', skillCode: 'iron-bloom', hp: 60, attack: 7, defense: 2 }),
  'loose-bones': enemy({ id: 'loose-bones', name: 'Loose Bones', visualAssetId: 'mob.loose-bones.v1', combatProfileCode: 'frontline', skillCode: 'shield-break', hp: 46, attack: 7 }),
  'hollow-mender': enemy({ id: 'hollow-mender', name: 'Hollow Mender', visualAssetId: 'mob.mask-cultist.v1', combatProfileCode: 'healer', skillCode: 'mending-chorus', hp: 39, attack: 5, behavior: 'Heals other enemies' }),
  'needle-bat': enemy({ id: 'needle-bat', name: 'Needle Bat', visualAssetId: 'mob.needle-bat.v1', combatProfileCode: 'frontline', skillCode: 'blood-pact', hp: 30, attack: 7, defense: 0, speed: 15, ...HUNTS_BACK_ROW }),
  'iron-husk': enemy({ id: 'iron-husk', name: 'Iron Husk', visualAssetId: 'mob.iron-husk.v1', combatProfileCode: 'frontline', skillCode: 'shield-break', hp: 115, attack: 10, defense: 2, speed: 8 }),
  'grave-maw': enemy({ id: 'grave-maw', name: 'Grave Maw', visualAssetId: 'mob.grave-maw.v1', combatProfileCode: 'frontline', skillCode: 'blood-pact', hp: 103, attack: 10, defense: 1, speed: 11 }),
  'veil-executioner': enemy({ id: 'veil-executioner', name: 'Veil Executioner', visualAssetId: 'mob.veil-executioner.v1', combatProfileCode: 'frontline', skillCode: 'shadow-lunge', hp: 85, attack: 10, defense: 1, speed: 13, critChance: 0.12, ...HUNTS_BACK_ROW }),
  'first-needle': enemy({ id: 'first-needle', name: 'The First Needle', visualAssetId: 'boss.black-banner-captain.v1', combatProfileCode: 'frontline', skillCode: 'ember-burst', hp: 144, attack: 9, defense: 2, speed: 11, isBoss: true }),
});

const group = (id, ...enemyIds) => Object.freeze({ id, enemyIds: Object.freeze(enemyIds) });

export const FRAYED_HOLLOW_RUN = Object.freeze({
  id: 'frayed-hollow',
  name: 'Frayed Hollow',
  description: 'A branching run to The First Needle. Teammates who fall are gone for good.',
  areaNumber: 1,
  recommendedLevel: 3,
  worldProgressKey: 'arc-1-frayed-hollow-clears',
  enemies: ENEMIES,
  groups: Object.freeze({
    early: Object.freeze([
      group('wisp-and-bones', 'loose-bones', 'frayed-wisp'),
      group('bat-pair', 'needle-bat', 'needle-bat'),
      group('stalker-and-bones', 'loose-bones', 'hollow-stalker'),
      group('lone-guard', 'silkbound-guard', 'frayed-wisp'),
    ]),
    middle: Object.freeze([
      group('guarded-mender', 'silkbound-guard', 'loose-bones', 'hollow-mender'),
      group('stalker-pair', 'hollow-stalker', 'hollow-stalker', 'loose-bones'),
      group('wisp-line', 'silkbound-guard', 'frayed-wisp', 'frayed-wisp'),
      group('bone-swarm', 'loose-bones', 'loose-bones', 'needle-bat'),
    ]),
    late: Object.freeze([
      group('shield-wall', 'silkbound-guard', 'silkbound-guard', 'frayed-wisp'),
      group('night-hunt', 'hollow-stalker', 'hollow-stalker', 'needle-bat'),
      group('hollow-choir', 'silkbound-guard', 'hollow-stalker', 'hollow-mender'),
      group('grave-line', 'loose-bones', 'loose-bones', 'frayed-wisp'),
    ]),
    elite: Object.freeze([
      group('iron-husk', 'iron-husk', 'hollow-mender'),
      group('grave-maw', 'grave-maw', 'loose-bones'),
      group('executioner', 'veil-executioner', 'frayed-wisp'),
    ]),
    boss: Object.freeze([group('first-needle', 'first-needle', 'silkbound-guard', 'hollow-stalker')]),
  }),
  /** Enemy strength grows down the map: HP percent and flat Attack per row. */
  rowScaling: Object.freeze({ hpPercent: 4, attackEvery: 3 }),
  rewards: Object.freeze({
    fight: Object.freeze({ gold: 8, goldPerRow: 1, experience: 14, itemChance: 0.25 }),
    elite: Object.freeze({ gold: 16, goldPerRow: 1, experience: 28, itemChance: 1 }),
    boss: Object.freeze({ gold: 40, goldPerRow: 0, experience: 80, itemChance: 1 }),
  }),
});

const RUN_DUNGEONS = Object.freeze({ [FRAYED_HOLLOW_RUN.id]: FRAYED_HOLLOW_RUN });

export function runDungeon(dungeonId) {
  return RUN_DUNGEONS[String(dungeonId || '')] || null;
}
