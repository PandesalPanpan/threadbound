import assert from 'node:assert/strict';
import test from 'node:test';
import { FREE_RECRUITS, PAID_RECRUITS, RECRUIT_NAMES, teammateTemplate } from '../src/content/TeammateCatalog.js';
import { isModernCharacterAssetId } from '../src/content/VisualAssetCatalog.js';
import { ACTIVITY_LOCK_KINDS, activityBlocked, assertActivityAllowed } from '../src/domain/ActivityLockPolicy.js';
import { AUTOMATIC_BATTLE_SKILLS } from '../src/domain/AutomaticBattleSkillCatalog.js';
import { emptyEquipmentLoadout } from '../src/domain/EquipmentSlotPolicy.js';
import { buildFighter, fighterCombatant } from '../src/domain/FighterPolicy.js';
import { RECOVERY_PAUSED_AT, recoverTeammate } from '../src/domain/FighterRecoveryPolicy.js';
import { addCombatModifier, TEAM_MODIFIER_LIMITS } from '../src/domain/TeamCombatModifierPolicy.js';
import { placeFighters, resolveTeamFormation } from '../src/domain/TeamFormationPolicy.js';
import { dailyRoster } from '../src/domain/TeammateRosterPolicy.js';
import { applyTeamTraits, projectTeamTraits, TRAITS } from '../src/domain/TraitPolicy.js';

const fighter = (id, { role = 'frontline', traits = [], position = null, owner = 'p1', equipment = {} } = {}) => buildFighter({
  id, ownerPlayerId: owner, kind: 'teammate', name: id, level: 1, baseAttack: 6, baseMaxHealth: 30,
  equipment: { ...emptyEquipmentLoadout(), ...equipment }, hp: 30, position, traits, naturalProfileCode: role, skillCode: 'iron-bloom', visualAssetId: null,
});

test('every recruit uses known traits, skills, and an existing character asset', () => {
  const traitIds = new Set(TRAITS.map((trait) => trait.id));
  assert.ok(TRAITS.length >= 4 && TRAITS.length <= 6);
  for (const recruit of [...FREE_RECRUITS, ...PAID_RECRUITS]) {
    assert.ok(isModernCharacterAssetId(recruit.visualAssetId, 'character'), recruit.visualAssetId);
    assert.ok(AUTOMATIC_BATTLE_SKILLS[recruit.skillCode], recruit.skillCode);
    assert.ok(recruit.traits.every((trait) => traitIds.has(trait)), recruit.id);
  }
});

test('teammates recover 1% of max HP every 6 seconds and are full after 10 minutes', () => {
  const start = '2026-12-24T10:00:00.000Z';
  const after = (seconds, hp = 0, maxHp = 100) => recoverTeammate({ hp, maxHp, updatedAt: start, now: Date.parse(start) + seconds * 1000 }).hp;
  assert.equal(after(5), 0);
  assert.equal(after(6), 1);
  assert.equal(after(60), 10);
  assert.equal(after(600, 0, 37), 37);
  assert.equal(after(6000, 90), 100);
  assert.equal(recoverTeammate({ hp: 0, maxHp: 100, updatedAt: start, now: Date.parse(start) + 11_000 }).recoveredAt, '2026-12-24T10:00:06.000Z', 'partial healing is kept');
  assert.equal(recoverTeammate({ hp: 4, maxHp: 30, updatedAt: RECOVERY_PAUSED_AT, now: start }).hp, 4, 'a run pauses recovery');
});

test('the daily roster is stable for a day, always has a free recruit, and covers every job', () => {
  const roster = (day) => dailyRoster({ playerId: 'p1', day, heroLevel: 3, freeRecruits: FREE_RECRUITS, paidRecruits: PAID_RECRUITS, names: RECRUIT_NAMES });
  assert.deepEqual(roster('2026-12-24'), roster('2026-12-24'));
  assert.notDeepEqual(roster('2026-12-24'), roster('2026-12-25'));
  const [free, ...paid] = roster('2026-12-24');
  assert.equal(free.price, 0);
  assert.equal(free.level, 1);
  assert.deepEqual(paid.map((offer) => teammateTemplate(offer.templateId).group), ['frontline', 'ranged', 'support']);
  assert.ok(paid.every((offer) => offer.price > 0));
});

test('traits count each fighter once and activate at 2 and 4', () => {
  const team = (count) => Array.from({ length: count }, (_, index) => fighter(`f${index}`, { traits: ['shieldwall', 'shieldwall'] }));
  const shieldwall = (count) => projectTeamTraits(team(count))[0];
  assert.deepEqual([shieldwall(1).count, shieldwall(1).nextAt, shieldwall(1).active], [1, 2, false]);
  assert.deepEqual([shieldwall(2).nextAt, shieldwall(2).active], [4, true]);
  assert.deepEqual([shieldwall(4).nextAt, shieldwall(4).active], [null, true]);
  const defense = (count) => applyTeamTraits(team(count).map(fighterCombatant), team(count))[0].defense;
  assert.deepEqual([defense(1), defense(2), defense(4)], [2, 4, 6]);
});

test('a role trait only helps fighters in that role', () => {
  const team = [fighter('bow', { role: 'ranged', traits: ['deadeye'] }), fighter('sword', { traits: ['deadeye'] })];
  const [bow, sword] = applyTeamTraits(team.map(fighterCombatant), team);
  assert.equal(bow.attack, 10);
  assert.equal(sword.attack, 6);
});

test('stacked modifiers stay inside the arena limits', () => {
  let combatant = fighterCombatant(fighter('f'));
  for (let index = 0; index < 60; index += 1) combatant = addCombatModifier(combatant, { speed: 5, critChance: 0.2, mana: 50, healingPower: 9, movementSpeed: 1 });
  assert.equal(combatant.speed, TEAM_MODIFIER_LIMITS.speed);
  assert.equal(combatant.critChance, TEAM_MODIFIER_LIMITS.critChance);
  assert.equal(combatant.mana, 100);
  assert.equal(combatant.combatBonuses.movementSpeed, 2);
  assert.throws(() => addCombatModifier(combatant, { onHit: 'nope' }), /Unknown on-hit/);
});

test('formation keeps saved tiles, fills the rest by role, and never overlaps', () => {
  const placed = resolveTeamFormation([
    fighter('a', { position: { x: 3, y: 5 } }), fighter('b', { position: { x: 3, y: 5 } }),
    fighter('c', { role: 'ranged' }), fighter('d', { role: 'healer' }),
  ]);
  assert.deepEqual(placed[0].position, { x: 3, y: 5 });
  assert.equal(new Set(placed.map(({ position }) => `${position.x},${position.y}`)).size, 4);
  assert.deepEqual(placed.map(({ position }) => position.y), [5, 5, 6, 7]);
});

test('players place only their own fighters, on free tiles in their rows', () => {
  const team = resolveTeamFormation([fighter('a'), fighter('b', { owner: 'p2' })]);
  assert.deepEqual(placeFighters(team, { a: { x: 0, y: 7 } }, 'p1')[0].position, { x: 0, y: 7 });
  const rejects = (placements, pattern) => assert.throws(() => placeFighters(team, placements, 'p1'), (error) => error.code === 'invalid_formation' && pattern.test(error.message));
  rejects({ b: { x: 0, y: 7 } }, /your own/);
  rejects({ a: team[1].position }, /separate tile/);
  rejects({ a: { x: 0, y: 4 } }, /bottom three rows/);
  rejects({ z: { x: 0, y: 7 } }, /not on this team/);
  rejects({}, /Choose where/);
});

test('one lock policy covers Dungeon runs and the later Auto-Hunt', () => {
  assert.deepEqual(ACTIVITY_LOCK_KINDS, ['dungeon-run', 'auto-hunt']);
  for (const activity of ['hunt', 'adventure', 'duel', 'dungeon', 'hire', 'team', 'equip']) {
    assert.throws(() => assertActivityAllowed('dungeon-run', activity), (error) => error.code === 'activity_locked' && /^Finish or leave your Dungeon run/.test(error.message));
  }
  assert.equal(activityBlocked('auto-hunt', 'shop'), false, 'the Shop stays open during Auto-Hunt');
  assert.doesNotThrow(() => assertActivityAllowed(null, 'hunt'));
  assert.throws(() => activityBlocked(null, 'typo'), /Unknown activity/);
});
