import { areaContentForDungeon, areaContentForNumber, progressionChallengeForDungeon } from './AreaContentCatalog.js';
import { FRAYED_HOLLOW_RUN } from './FrayedHollowRunContent.js';

const HUNTS_BACK_ROW = Object.freeze({ targetingProfile: 'backline', behavior: 'Attacks your back row' });
const FRONT = 'frontline';
const FAR = 'ranged';

/** [id, name, art, job, skill, HP, Attack, extras]. HP and Attack are before the Dungeon's own strength. */
function enemies(power, rows) {
  return Object.freeze(Object.fromEntries(rows.map(([id, name, art, combatProfileCode, skillCode, hp, attack, extras = {}]) => [id, Object.freeze({
    id, name, visualAssetId: `${extras.isBoss ? 'boss' : 'mob'}.${art}.v1`, combatProfileCode, skillCode,
    hp: Math.round(hp * power.hp), attack: Math.round(attack * power.attack), speed: 10, critChance: 0.05, targetingProfile: 'nearest',
    behavior: combatProfileCode === 'healer' ? 'Heals other enemies' : 'Attacks the closest fighter',
    ...extras, defense: (extras.defense ?? 1) + power.defense,
  })])));
}

const groups = (byTier) => Object.freeze(Object.fromEntries(Object.entries(byTier).map(([tier, list]) => [
  tier, Object.freeze(list.map((enemyIds) => Object.freeze({ id: `${tier}:${enemyIds.join('+')}`, enemyIds: Object.freeze(enemyIds) }))),
])));

/** Gold and XP follow what a Hunt in the same Area pays, so a run stays worth its risk. */
function rewards(gold, experience) {
  const tier = (goldTimes, perRow, experienceTimes, itemChance) => Object.freeze({ gold: Math.round(gold * goldTimes), goldPerRow: Math.round(perRow), experience: Math.round(experience * experienceTimes), itemChance });
  return Object.freeze({ fight: tier(1, gold / 8, 1, 0.25), elite: tier(2, gold / 8, 2, 1), boss: tier(5, 0, 6, 1) });
}

function areaRun({ id, name, power, gold, experience, attackStep, priceMultiplier, levelStrength, roster, fights }) {
  const area = areaContentForDungeon(id);
  const challenge = progressionChallengeForDungeon(id);
  return Object.freeze({
    id,
    name,
    description: `A branching run in ${area.name}. Teammates who fall are gone for good.`,
    areaNumber: area.number,
    areaName: area.name,
    /** Entered from its own Area. A Dungeon that opens the next Area takes two players. */
    mustBeInArea: true,
    requiredPlayers: challenge?.requiredHumanPlayers || 1,
    opensArea: challenge ? Object.freeze({ number: challenge.unlocksAreaNumber, name: areaContentForNumber(challenge.unlocksAreaNumber).name }) : null,
    recommendedLevel: (challenge?.recommendedLevel || area.recommendedLevel).min,
    worldProgressKey: `arc:${area.arcId}:${id}:clears`,
    enemies: enemies(power, roster),
    groups: groups(fights),
    rowScaling: Object.freeze({ hpPercent: 4, attackEvery: 3, attackStep }),
    rewards: rewards(gold, experience),
    levelStrength: Object.freeze(levelStrength),
    priceMultiplier,
  });
}

const BRIGHTBELL_TRIAL = areaRun({
  id: 'brightbell-trial', name: 'Brightbell Parade Trial', gold: 9, experience: 16, attackStep: 1, priceMultiplier: 1,
  power: { hp: 1, attack: 1, defense: 0 },
  levelStrength: [37, 45, 58, 75],
  roster: [
    ['bouncebud-slime', 'Bouncebud Slime', 'marsh-blob', FRONT, 'thornwake', 46, 7],
    ['bellcap-mushroom', 'Bellcap Mushroom', 'cap-shambler', FAR, 'mire-song', 36, 8],
    ['ribbon-boar', 'Ribbon Boar', 'ashhorn-brute', FRONT, 'shield-break', 52, 8, { speed: 12 }],
    ['meadow-breeze', 'Meadow Breeze', 'glow-jelly', FAR, 'threadsong', 34, 8, { speed: 14 }],
    ['parade-bellringer', 'Parade Bellringer', 'bell-seer', 'healer', 'mending-chorus', 38, 5],
    ['drum-major', 'Drum Major', 'banner-guard', FRONT, 'iron-bloom', 110, 10, { defense: 2, speed: 9 }],
    ['thorn-dancer', 'Thorn Dancer', 'thorn-sprout', FRONT, 'shadow-lunge', 84, 10, { speed: 14, critChance: 0.12, ...HUNTS_BACK_ROW }],
    ['old-mossjaw', 'Old Mossjaw', 'moss-maw', FRONT, 'blood-pact', 104, 10],
    ['parade-golem', 'Parade Golem', 'iron-husk', FRONT, 'ember-burst', 150, 10, { defense: 2, speed: 9, isBoss: true }],
  ],
  fights: {
    early: [['bouncebud-slime', 'bellcap-mushroom'], ['ribbon-boar', 'meadow-breeze'], ['bouncebud-slime', 'bouncebud-slime'], ['ribbon-boar', 'bellcap-mushroom']],
    middle: [['ribbon-boar', 'bouncebud-slime', 'parade-bellringer'], ['bouncebud-slime', 'bellcap-mushroom', 'meadow-breeze'], ['ribbon-boar', 'ribbon-boar'], ['bouncebud-slime', 'bouncebud-slime', 'bellcap-mushroom']],
    late: [['ribbon-boar', 'ribbon-boar', 'bellcap-mushroom'], ['bouncebud-slime', 'ribbon-boar', 'meadow-breeze'], ['ribbon-boar', 'bellcap-mushroom', 'parade-bellringer'], ['bouncebud-slime', 'meadow-breeze', 'meadow-breeze']],
    elite: [['drum-major', 'parade-bellringer'], ['thorn-dancer', 'bellcap-mushroom'], ['old-mossjaw', 'bouncebud-slime']],
    boss: [['parade-golem', 'ribbon-boar', 'meadow-breeze']],
  },
});

const EMBERGLASS_PROCESSION = areaRun({
  id: 'emberglass-procession', name: 'Emberglass Procession', gold: 22, experience: 46, attackStep: 2, priceMultiplier: 2.5,
  power: { hp: 1.15, attack: 0.95, defense: 1 },
  levelStrength: [40, 45, 53, 60],
  roster: [
    ['emberwing-hornet', 'Emberwing Hornet', 'needle-gnat', FRONT, 'shadow-lunge', 32, 7, { defense: 0, speed: 16, critChance: 0.08, ...HUNTS_BACK_ROW }],
    ['cinder-harpy', 'Cinder Harpy', 'grim-sparrow', FAR, 'ember-burst', 37, 8, { speed: 13 }],
    ['orchard-lancer', 'Orchard Lancer', 'ridge-spearman', FRONT, 'shield-break', 54, 8, { defense: 2 }],
    ['lantern-elemental', 'Lantern Elemental', 'glow-firefly', FAR, 'mire-song', 40, 8, { speed: 12 }],
    ['warmglass-keeper', 'Warmglass Keeper', 'shrine-keeper', 'healer', 'mending-chorus', 40, 5],
    ['glassfire-zealot', 'Glassfire Zealot', 'torch-zealot', FRONT, 'ember-burst', 98, 11],
    ['cinder-jackal-alpha', 'Cinder Jackal Alpha', 'cinder-jackal', FRONT, 'shadow-lunge', 84, 10, { speed: 15, critChance: 0.12, ...HUNTS_BACK_ROW }],
    ['glass-scarab', 'Glass Scarab', 'red-scarab', FRONT, 'iron-bloom', 116, 9, { defense: 3, speed: 8 }],
    ['ashplume-matron', 'Ashplume Matron', 'ruin-magister', FAR, 'ember-burst', 145, 10, { speed: 12, isBoss: true }],
  ],
  fights: {
    early: [['orchard-lancer', 'cinder-harpy'], ['emberwing-hornet', 'emberwing-hornet'], ['orchard-lancer', 'lantern-elemental'], ['emberwing-hornet', 'cinder-harpy']],
    middle: [['orchard-lancer', 'orchard-lancer', 'warmglass-keeper'], ['orchard-lancer', 'emberwing-hornet', 'lantern-elemental'], ['orchard-lancer', 'cinder-harpy', 'cinder-harpy'], ['emberwing-hornet', 'emberwing-hornet', 'cinder-harpy']],
    late: [['orchard-lancer', 'orchard-lancer', 'cinder-harpy'], ['emberwing-hornet', 'emberwing-hornet', 'orchard-lancer'], ['orchard-lancer', 'lantern-elemental', 'warmglass-keeper'], ['orchard-lancer', 'cinder-harpy', 'lantern-elemental']],
    elite: [['glassfire-zealot', 'lantern-elemental'], ['cinder-jackal-alpha', 'orchard-lancer'], ['glass-scarab', 'warmglass-keeper']],
    boss: [['ashplume-matron', 'orchard-lancer', 'cinder-harpy']],
  },
});

const KITEWIND_SUMMIT = areaRun({
  id: 'kitewind-summit', name: 'Kitewind Summit', gold: 46, experience: 86, attackStep: 2, priceMultiplier: 5,
  power: { hp: 1.19, attack: 1.36, defense: 2 },
  levelStrength: [24, 28, 34, 39],
  roster: [
    ['gale-wolf', 'Gale Wolf', 'gloom-coyote', FRONT, 'shadow-lunge', 38, 7, { speed: 17, critChance: 0.1, ...HUNTS_BACK_ROW }],
    ['cloud-sentinel', 'Cloud Sentinel', 'tower-guard', FRONT, 'shield-break', 60, 7, { defense: 3, speed: 9 }],
    ['starhorn-spirit', 'Starhorn Spirit', 'briar-hare', FAR, 'threadsong', 38, 8, { speed: 14 }],
    ['moon-lantern-wraith', 'Moon-Lantern Wraith', 'shade-drifter', FAR, 'mire-song', 38, 8, { speed: 13 }],
    ['kite-owl', 'Kite Owl', 'dust-owl', 'healer', 'mending-chorus', 38, 5],
    ['summit-warden', 'Summit Warden', 'crossroad-warden', FRONT, 'iron-bloom', 114, 9, { defense: 3, speed: 9 }],
    ['storm-raven', 'Storm Raven', 'ash-raven', FAR, 'ember-burst', 84, 11, { speed: 15 }],
    ['bell-thief', 'Bell Thief', 'night-mugger', FRONT, 'shadow-lunge', 86, 10, { speed: 15, critChance: 0.14, ...HUNTS_BACK_ROW }],
    ['skybell-griffin', 'Skybell Griffin', 'skybell-griffin', FRONT, 'ember-burst', 150, 10, { defense: 2, speed: 13, isBoss: true }],
  ],
  fights: {
    early: [['cloud-sentinel', 'starhorn-spirit'], ['gale-wolf', 'gale-wolf'], ['cloud-sentinel', 'moon-lantern-wraith'], ['gale-wolf', 'starhorn-spirit']],
    middle: [['cloud-sentinel', 'gale-wolf', 'kite-owl'], ['gale-wolf', 'gale-wolf', 'moon-lantern-wraith'], ['cloud-sentinel', 'starhorn-spirit', 'starhorn-spirit'], ['cloud-sentinel', 'gale-wolf', 'moon-lantern-wraith']],
    late: [['cloud-sentinel', 'cloud-sentinel', 'starhorn-spirit'], ['gale-wolf', 'gale-wolf', 'starhorn-spirit'], ['cloud-sentinel', 'moon-lantern-wraith', 'kite-owl'], ['cloud-sentinel', 'gale-wolf', 'starhorn-spirit']],
    elite: [['summit-warden', 'kite-owl'], ['storm-raven', 'cloud-sentinel'], ['bell-thief', 'moon-lantern-wraith']],
    boss: [['skybell-griffin', 'cloud-sentinel', 'moon-lantern-wraith']],
  },
});

const MIRRORFEN_DESCENT = areaRun({
  id: 'mirrorfen-descent', name: 'Mirrorfen Descent', gold: 84, experience: 150, attackStep: 3, priceMultiplier: 9,
  power: { hp: 1.36, attack: 1.5, defense: 3 },
  levelStrength: [29, 34, 40, 45],
  roster: [
    ['glass-skulker', 'Glass Skulker', 'frost-blob', FRONT, 'shadow-lunge', 36, 7, { speed: 17, critChance: 0.12, ...HUNTS_BACK_ROW }],
    ['stitch-leech', 'Stitch Leech', 'bloom-leech', FRONT, 'blood-pact', 46, 7],
    ['mirror-warden', 'Mirror Warden', 'iron-husk', FRONT, 'shield-break', 60, 7, { defense: 3, speed: 9 }],
    ['shard-choir', 'Shard Choir', 'watcher-prime', FAR, 'threadsong', 38, 8, { speed: 14 }],
    ['mirror-jelly', 'Mirror Jelly', 'glow-jelly', 'healer', 'mending-chorus', 40, 5],
    ['pale-cantor', 'Pale Cantor', 'hex-skull', FAR, 'mire-song', 88, 11, { speed: 13 }],
    ['drowned-snapper', 'Drowned Snapper', 'pond-snapper', FRONT, 'iron-bloom', 120, 9, { defense: 4, speed: 7 }],
    ['oathless-cultist', 'Oathless Cultist', 'mask-cultist', FRONT, 'shadow-lunge', 88, 10, { speed: 14, critChance: 0.14, ...HUNTS_BACK_ROW }],
    ['hollow-mirror', 'The Hollow Mirror', 'watcher-prime', FAR, 'ember-burst', 150, 10, { defense: 2, speed: 12, isBoss: true }],
  ],
  fights: {
    early: [['mirror-warden', 'shard-choir'], ['glass-skulker', 'stitch-leech'], ['stitch-leech', 'shard-choir'], ['glass-skulker', 'glass-skulker']],
    middle: [['mirror-warden', 'stitch-leech', 'mirror-jelly'], ['stitch-leech', 'glass-skulker', 'shard-choir'], ['mirror-warden', 'shard-choir', 'shard-choir'], ['glass-skulker', 'glass-skulker', 'stitch-leech']],
    late: [['mirror-warden', 'mirror-warden', 'shard-choir'], ['glass-skulker', 'glass-skulker', 'shard-choir'], ['stitch-leech', 'stitch-leech', 'mirror-jelly'], ['mirror-warden', 'glass-skulker', 'shard-choir']],
    elite: [['pale-cantor', 'mirror-warden'], ['drowned-snapper', 'mirror-jelly'], ['oathless-cultist', 'shard-choir']],
    boss: [['hollow-mirror', 'mirror-warden', 'glass-skulker']],
  },
});

export const RUN_DUNGEONS = Object.freeze([FRAYED_HOLLOW_RUN, BRIGHTBELL_TRIAL, EMBERGLASS_PROCESSION, KITEWIND_SUMMIT, MIRRORFEN_DESCENT]);
const BY_ID = new Map(RUN_DUNGEONS.map((dungeon) => [dungeon.id, dungeon]));

/** What a player needs to know to pick a door. */
export function runDungeonDoor(dungeonId, bestLevel = 0) {
  const dungeon = runDungeon(dungeonId);
  if (!dungeon) return null;
  const boss = dungeon.enemies[dungeon.groups.boss[0].enemyIds[0]];
  return {
    recommendedLevel: dungeon.recommendedLevel,
    players: dungeon.requiredPlayers || 1,
    areaNumber: dungeon.areaNumber,
    areaName: dungeon.areaName || null,
    mustBeInArea: Boolean(dungeon.mustBeInArea),
    opensArea: dungeon.opensArea || null,
    boss: { id: boss.id, name: boss.name, visualAssetId: boss.visualAssetId },
    bestLevel,
  };
}

export function runDungeon(dungeonId) {
  return BY_ID.get(String(dungeonId || '')) || null;
}
