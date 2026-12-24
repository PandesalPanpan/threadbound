import test from 'node:test';
import assert from 'node:assert/strict';
import { attackStyle, cameraAt, describeMoment, hpAt, planBattle, projectCamera, sampleBattle, unitsAt } from '../frontend/src/battle/arenaChoreography.js';
import { fightReplay, sampleTeam } from './fixtures/play-contract.js';

const enemies = (count, values = {}) => Array.from({ length: count }, (_, index) => ({ id: `foe-${index}`, name: `Foe ${index}`, visualAssetId: 'mob.shade-drifter.v1', role: 'frontline', maxHp: 20, attack: 6, position: { x: 1 + index * 2, y: 2 }, ...values }));
const easy = fightReplay({ team: sampleTeam(), enemies: enemies(3), seed: 'easy' });
const doomed = fightReplay({ team: sampleTeam(), enemies: enemies(3, { maxHp: 90, attack: 24 }), seed: 'doomed' });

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
