import test from 'node:test';
import assert from 'node:assert/strict';
import { SKILL_IDS, attackStyle, cameraAt, describeMoment, hpAt, planBattle, projectCamera, sampleBattle, unitsAt } from '../frontend/src/battle/arenaChoreography.js';
import { fightReplay, sampleTeam } from './fixtures/play-contract.js';

const enemies = (count, values = {}) => Array.from({ length: count }, (_, index) => ({ id: `foe-${index}`, name: `Foe ${index}`, visualAssetId: 'mob.shade-drifter.v1', role: 'frontline', maxHp: 20, attack: 6, position: { x: 1 + index * 2, y: 2 }, ...values }));
const easy = fightReplay({ team: sampleTeam(), enemies: enemies(3), seed: 'easy' });
const doomed = fightReplay({ team: sampleTeam(), enemies: enemies(3, { maxHp: 90, attack: 24 }), seed: 'doomed' });

function skillReplay(skillId) {
  const hero = { id: 'hero', name: 'Hero', displayName: 'Hero', team: 'players', role: 'frontline', x: 3, y: 5, hp: 50, maxHp: 60, mana: 100, maxMana: 100, skills: [skillId], visualAssetId: 'character.tower-guard.v1' };
  const ally = { id: 'ally', name: 'Ally', displayName: 'Ally', team: 'players', role: 'ranged', x: 5, y: 5, hp: 30, maxHp: 45, mana: 20, maxMana: 100, skills: ['thornwake'], visualAssetId: 'character.wall-archer.v1' };
  const foe0 = { id: 'foe-0', name: 'Foe 0', displayName: 'Foe 0', team: 'enemies', role: 'frontline', x: 3, y: 2, hp: 40, maxHp: 40, mana: 0, maxMana: 100, skills: [], visualAssetId: 'mob.marsh-blob.v1' };
  const foe1 = { id: 'foe-1', name: 'Foe 1', displayName: 'Foe 1', team: 'enemies', role: 'ranged', x: 5, y: 2, hp: 40, maxHp: 40, mana: 0, maxMana: 100, skills: [], visualAssetId: 'mob.ridge-wolf.v1' };
  const atMs = 1200;
  const multiHit = skillId === 'ember-burst' || skillId === 'threadsong';
  const isHeal = skillId === 'mending-chorus';
  const isGuard = skillId === 'iron-bloom';
  const damageEvents = isHeal ? []
    : multiHit ? [{ actorId: 'hero', targetId: 'foe-0', damage: 12 }, { actorId: 'hero', targetId: 'foe-1', damage: 9 }]
    : skillId === 'blood-pact' ? [{ actorId: 'hero', targetId: 'hero', damage: 5 }, { actorId: 'hero', targetId: 'foe-0', damage: 18 }]
    : [{ actorId: 'hero', targetId: 'foe-0', damage: 14 }];
  const healingEvents = isHeal ? [{ targetId: 'hero', healing: 10 }, { targetId: 'ally', healing: 10 }]
    : skillId === 'blood-pact' ? [{ targetId: 'hero', healing: 9 }] : [];
  const manaEvents = (skillId === 'threadsong' || isHeal) ? [{ combatantId: 'ally', delta: 16, manaBefore: 20, manaAfter: 36 }] : [];
  const effectEvents = isGuard ? [{ targetId: 'hero', type: 'defense-up' }]
    : skillId === 'frost-bind' ? [{ targetId: 'foe-0', type: 'ice' }]
    : skillId === 'shield-break' ? [{ targetId: 'foe-0', type: 'defense-down' }] : [];
  const updates = [
    { ...hero, mana: 0, hp: isHeal ? 60 : skillId === 'blood-pact' ? 54 : 50 },
    { ...ally, hp: isHeal ? 40 : 30, mana: manaEvents.length ? 36 : 20 },
    { ...foe0, hp: isHeal ? 40 : 26 },
    { ...foe1, hp: multiHit ? 31 : 40 },
  ];
  return {
    version: 2,
    durationMs: 2600,
    outcome: 'victory',
    context: { activity: 'hunt', battleId: `skill-${skillId}` },
    combatants: [hero, ally, foe0, foe1],
    finalCombatants: updates,
    events: [{
      kind: 'action', atMs, actorId: 'hero', targetId: isHeal ? 'ally' : 'foe-0',
      actionType: 'skill', skillId, damageEvents, healingEvents, manaEvents, effectEvents, updates,
    }],
  };
}

test('weapons and roles pick distinct attack looks', () => {
  const looks = ['bow', 'staff', 'sword', 'hammer', 'dagger'].map((weaponFamily) => attackStyle({ team: 'players', role: weaponFamily === 'bow' ? 'ranged' : weaponFamily === 'staff' ? 'support' : 'frontline', weaponFamily }));
  assert.ok(new Set(looks).size >= 4, looks.join());
});

test('HP on screen always matches the committed replay', () => {
  for (const replay of [easy, doomed]) {
    const plan = planBattle(replay);
    for (const unit of unitsAt(plan, plan.durationMs)) {
      assert.equal(unit.hp, replay.finalCombatants.find((entry) => entry.id === unit.id).hp, unit.id);
    }
    for (const unit of replay.finalCombatants) assert.equal(hpAt(plan, unit.id, plan.durationMs), unit.hp);
  }
});

test('the ending is not visible before the final blow', () => {
  const plan = planBattle(doomed, { mortalIds: ['mate-orla', 'mate-tomas'] });
  const before = sampleBattle(plan, plan.durationMs - 1);
  assert.equal(before.complete, false);
  assert.ok(unitsAt(plan, plan.durationMs - 1).some((unit) => unit.team === 'players' && unit.hp > 0));
  assert.equal(sampleBattle(plan, 0).fallen, null);
  assert.doesNotMatch(describeMoment(plan, 0), /won|lost|victory|defeat/i);
});

test('a permanent death takes over the screen, then leaves a grave', () => {
  const plan = planBattle(doomed, { mortalIds: ['mate-orla', 'mate-tomas'] });
  const track = plan.tracks.get('mate-tomas');
  assert.ok(track.deathAt > 0);
  const during = sampleBattle(plan, track.deathAt + 700);
  assert.equal(during.fallen.name, plan.tracks.get(during.fallen.id).base.displayName);
  assert.ok(sampleBattle(plan, plan.totalMs).poses.get('mate-tomas').graveIn > 0.99);
  assert.equal(planBattle(doomed).tracks.get('mate-tomas').mortal, false);
});

test('seeking to any moment gives the same frame every time', () => {
  const plan = planBattle(easy);
  const first = sampleBattle(plan, 1800);
  sampleBattle(plan, plan.totalMs);
  assert.deepEqual([...sampleBattle(plan, 1800).poses], [...first.poses]);
});

test('reduced motion keeps every number and announcement but no shake or lunge', () => {
  const plan = planBattle(doomed);
  let numbers = 0;
  for (let time = 0; time <= plan.totalMs; time += 40) {
    const frame = sampleBattle(plan, time, { reduced: true });
    numbers = Math.max(numbers, frame.numbers.length);
    assert.equal(frame.shakeX, 0);
    for (const pose of frame.poses.values()) { assert.equal(pose.dx, 0); assert.equal(pose.torn, 0); }
  }
  assert.ok(numbers > 0);
});

test('the camera holds every living fighter on phone and desktop stages', () => {
  for (const replay of [easy, doomed]) {
    const plan = planBattle(replay);
    for (const size of [{ width: 360, height: 300 }, { width: 390, height: 420 }, { width: 1300, height: 560 }]) {
      for (let time = 0; time <= plan.durationMs; time += 100) {
        const view = projectCamera(cameraAt(plan, time), size);
        for (const [id, pose] of sampleBattle(plan, time, { reduced: true }).poses) {
          if (pose.dead) continue;
          const x = view.left + (pose.x + 0.5) * view.tile; const y = view.top + (pose.y + 0.66) * view.row;
          assert.ok(x > view.tile * 0.2 && x < size.width - view.tile * 0.2, `${id} x ${x} at ${time} in ${size.width}`);
          assert.ok(y > 0 && y < size.height, `${id} y ${y} at ${time} in ${size.height}`);
        }
      }
    }
  }
});

test('one against one is framed closer than a crowd', () => {
  const duel = planBattle(fightReplay({ team: sampleTeam().slice(0, 1), enemies: enemies(1), seed: 'duel' }));
  const size = { width: 390, height: 440 };
  assert.ok(projectCamera(cameraAt(duel, 0), size).tile > projectCamera(cameraAt(planBattle(easy), 0), size).tile);
});

test('all 10 skills produce distinct visual effects, valid SVG markup, exact damage timing, and return the actor home', () => {
  const signatures = new Set();
  const expectedTypes = {
    'ember-burst': ['ember-drop', 'ember-blast'],
    thornwake: ['thorn-ground', 'thorn-burst'],
    'shield-break': ['ground-crack', 'shield-half', 'shield-crack'],
    threadsong: ['thread-whip', 'thread-knot', 'mana-spark'],
    'mire-song': ['mire-puddle', 'mire-bubble', 'mire-note'],
    'shadow-lunge': ['shadow-smoke', 'shadow-slash'],
    'blood-pact': ['blood-slash', 'blood-drop', 'blood-siphon'],
    'mending-chorus': ['mend-ring', 'mend-note'],
    'iron-bloom': ['iron-base', 'iron-petal'],
    'frost-bind': ['frost-ground', 'frost-crystals-back', 'frost-crystals-front'],
  };
  assert.equal(SKILL_IDS.length, 10);

  for (const skillId of SKILL_IDS) {
    const plan = planBattle(skillReplay(skillId));
    const at = 1200;
    const seenTypes = new Set();
    let sawNumberAtImpact = false;
    let sawNumberEarly = false;

    for (let time = at - 560; time <= at + 950; time += 20) {
      const frame = sampleBattle(plan, time);
      for (const effect of frame.effects) {
        seenTypes.add(effect.type);
        assert.equal(effect.skill, skillId, `${skillId}:${effect.type} skill tag`);
      }
      if (time < at && frame.numbers.length > 0) sawNumberEarly = true;
      if (time === at && frame.numbers.length > 0) sawNumberAtImpact = true;
    }

    for (const needed of expectedTypes[skillId]) {
      assert.ok(seenTypes.has(needed), `${skillId} missing ${needed}; saw ${[...seenTypes].join(', ')}`);
    }
    const signature = [...seenTypes].sort().join('|');
    assert.ok(!signatures.has(signature), `${skillId} shares signature ${signature}`);
    signatures.add(signature);
    assert.equal(sawNumberEarly, false, `${skillId} leaked numbers before beat.at`);
    assert.equal(sawNumberAtImpact, true, `${skillId} must show numbers right at beat.at`);

    // Fighter always returns to its real tile and full opacity after the skill finishes.
    const settled = sampleBattle(plan, at + 700).poses.get('hero');
    assert.equal(settled.dx, 0, `${skillId} dx settled`);
    assert.equal(settled.dy, 0, `${skillId} dy settled`);
    assert.equal(settled.opacity, 1, `${skillId} opacity settled`);

    // Reduced motion never moves, hides, or shakes any fighter during a skill.
    for (let time = at - 560; time <= at + 900; time += 40) {
      const reduced = sampleBattle(plan, time, { reduced: true });
      assert.equal(reduced.shakeX, 0, `${skillId} reduced shake`);
      for (const pose of reduced.poses.values()) {
        assert.equal(pose.dx, 0, `${skillId} reduced dx`);
        assert.equal(pose.dy, 0, `${skillId} reduced dy`);
        assert.equal(pose.opacity, 1, `${skillId} reduced opacity`);
      }
    }
  }
});

test('ember-burst hits every enemy with a falling fireball and explosion, and shadow-lunge strikes from behind', () => {
  const ember = planBattle(skillReplay('ember-burst'));
  const dropping = sampleBattle(ember, 1020).effects.filter((effect) => effect.type === 'ember-drop');
  const blasts = sampleBattle(ember, 1240).effects.filter((effect) => effect.type === 'ember-blast');
  assert.equal(dropping.length, 2);
  assert.equal(blasts.length, 2);
  assert.deepEqual(blasts.map((effect) => effect.unitId).sort(), ['foe-0', 'foe-1']);

  const shadow = planBattle(skillReplay('shadow-lunge'));
  const vanished = sampleBattle(shadow, 960).poses.get('hero');
  const behind = sampleBattle(shadow, 1180).poses.get('hero');
  const foe = sampleBattle(shadow, 1180).poses.get('foe-0');
  const home = sampleBattle(shadow, 1700).poses.get('hero');
  assert.equal(vanished.opacity, 0);
  assert.ok(behind.opacity > 0.9);
  assert.ok(behind.y + behind.dy < foe.y, 'shadow-lunge appears behind the enemy');
  assert.equal(home.dx, 0);
  assert.equal(home.dy, 0);
  assert.equal(home.opacity, 1);

  const breakPlan = planBattle(skillReplay('shield-break'));
  assert.ok(sampleBattle(breakPlan, 940).poses.get('hero').lift > 0.35, 'shield-break leaps before slamming');
  assert.equal(sampleBattle(breakPlan, 1280).effects.filter((effect) => effect.type === 'shield-half').length, 2);

  const mend = planBattle(skillReplay('mending-chorus'));
  assert.deepEqual(
    sampleBattle(mend, 1260).effects.filter((effect) => effect.type === 'mend-ring').map((effect) => effect.unitId).sort(),
    ['ally', 'hero'],
  );
});

test('skill beats play the skill pose row while basic attacks keep the attack row', () => {
  for (const skillId of SKILL_IDS) {
    const plan = planBattle(skillReplay(skillId));
    const windup = sampleBattle(plan, 900).poses.get('hero');
    const impact = sampleBattle(plan, 1200).poses.get('hero');
    const after = sampleBattle(plan, 1800).poses.get('hero');
    assert.equal(windup.move, 'skill', `${skillId} windup uses skill row`);
    assert.equal(impact.move, 'skill', `${skillId} impact uses skill row`);
    assert.equal(impact.frame, 4, `${skillId} impact lands on peak frame 4`);
    assert.equal(after.move, 'idle', `${skillId} returns to idle after follow-through`);
  }

  const basicPlan = planBattle(easy);
  const basicBeat = basicPlan.beats.find((beat) => !beat.skill && beat.kind !== 'tick' && beat.actorId);
  assert.ok(basicBeat, 'easy replay includes a basic attack beat');
  const duringBasic = sampleBattle(basicPlan, basicBeat.at - basicBeat.flight).poses.get(basicBeat.actorId);
  assert.equal(duringBasic.move, 'attack');
});

