import assert from 'node:assert/strict';
import test from 'node:test';
import { AutoHuntService } from '../src/application/AutoHuntService.js';
import { DungeonRunService } from '../src/application/DungeonRunService.js';
import { HuntService } from '../src/application/HuntService.js';
import { TeamService } from '../src/application/TeamService.js';
import { AUTO_HUNT_RULES, addFight, autoHuntSettings, emptyTotals, nextStep } from '../src/domain/AutoHuntPolicy.js';
import { seededRandom } from '../src/domain/SeededRandom.js';
import { gameFixture, key } from './team-fixture.js';

const SETTINGS = { maxMinutes: 60, minHpPercent: 30, lowHpAction: 'stop', goldTarget: null, lootTarget: null };
const code = (expected) => (error) => error.code === expected || assert.fail(`${error.code}: ${error.message}`);

/** Hunts are ordinary ones unless `fights` scripts them. */
function fixture({ fights = null, seed = 'auto', filename } = {}) {
  const game = gameFixture({ filename });
  // Players recover by the real clock, so the test clock starts there too.
  game.clock.now = new Date();
  const { repository, now, playerId } = game;
  const events = [];
  const huntService = new HuntService({ repository, now, rng: seededRandom(seed), eventBus: { publish: (event) => events.push(event), subscribe() {} } });
  const scripted = fights && { hunt: () => {
    const { hp, ...fight } = fights.shift();
    if (hp !== undefined) repository.setPlayerHealth(playerId, hp, new Date().toISOString());
    return { victory: true, gold: 1, experience: 5, item: null, healthPotionsFound: 0, deathPenalty: null, ...fight };
  } };
  const auto = new AutoHuntService({ repository, now, huntService: scripted || huntService });
  return {
    ...game, auto, huntService, events,
    begin: (settings = {}, id = playerId) => auto.start(id, { ...SETTINGS, ...settings }, key()).view.autoHunt,
    step(times = 1) { let last = []; for (let index = 0; index < times; index += 1) { last = auto.advance(); game.advance(AUTO_HUNT_RULES.secondsPerFight); } return last; },
    view: () => auto.view(playerId).autoHunt,
    strong: () => repository.db.prepare('UPDATE players SET base_attack = 60, max_health = 900, current_health = 900 WHERE id = ?').run(playerId),
  };
}

test('settings outside the limits are refused in plain words', () => {
  for (const wrong of [{ maxMinutes: 5 }, { maxMinutes: 481 }, { maxMinutes: '60' }, { minHpPercent: 5 }, { minHpPercent: 95 }, { lowHpAction: 'die' }, { goldTarget: 0 }, { lootTarget: 1.5 }]) {
    assert.throws(() => autoHuntSettings({ ...SETTINGS, ...wrong }), code('invalid_auto_hunt'));
  }
  assert.deepEqual({ ...autoHuntSettings(SETTINGS) }, SETTINGS);
});

test('the next step follows time, targets, then HP', () => {
  const at = { status: 'hunting', settings: SETTINGS, totals: emptyTotals(), endsAt: new Date(2000), now: new Date(1000), hp: 40, maxHp: 40 };
  assert.deepEqual(nextStep(at), { fight: true });
  assert.deepEqual(nextStep({ ...at, now: new Date(2000) }), { stop: 'time' });
  assert.deepEqual(nextStep({ ...at, settings: { ...SETTINGS, goldTarget: 5 }, totals: { ...emptyTotals(), gold: 5 } }), { stop: 'gold' });
  assert.deepEqual(nextStep({ ...at, settings: { ...SETTINGS, lootTarget: 1 }, totals: { ...emptyTotals(), itemIds: ['x'] } }), { stop: 'loot' });
  assert.deepEqual(nextStep({ ...at, hp: 12 }), { fight: true }, 'exactly at the limit still fights');
  assert.deepEqual(nextStep({ ...at, hp: 11 }), { stop: 'low-hp' });
  const resting = { ...at, settings: { ...SETTINGS, lowHpAction: 'rest' } };
  assert.deepEqual(nextStep({ ...resting, hp: 11 }), { rest: true });
  assert.deepEqual(nextStep({ ...resting, status: 'resting', hp: 39 }), { rest: true }, 'rests until full');
  assert.deepEqual(nextStep({ ...resting, status: 'resting' }), { fight: true });
  assert.deepEqual(nextStep({ ...resting, hp: 0, status: 'resting', now: new Date(2000) }), { stop: 'time' });
});

test('a lost fight adds no reward but does add the Gold it cost', () => {
  assert.deepEqual(addFight(emptyTotals(), { victory: false, gold: 9, xp: 9, goldLost: 3, potions: 0, itemId: null }), { ...emptyTotals(), fights: 1, goldLost: 3 });
});

test('it fights on the server at its own pace and pays half of an ordinary manual Hunt', () => {
  const pay = (auto) => {
    const f = fixture({ seed: 'half' });
    f.strong();
    let gold = 0;
    let fights = 0;
    for (let index = 0; index < 200; index += 1) {
      const fight = f.huntService.hunt(f.playerId, auto ? { rewardShare: AUTO_HUNT_RULES.rewardShare } : {});
      if (!fight.rare) { gold += fight.gold; fights += 1; }
      f.advance(20);
    }
    f.close();
    assert.equal(fights === 200, auto, 'only manual Hunts meet golden monsters');
    return gold / fights;
  };
  const ratio = pay(true) / pay(false);
  assert.ok(ratio > 0.42 && ratio < 0.58, `paid ${ratio.toFixed(2)} of manual`);

  const f = fixture();
  f.strong();
  f.begin();
  f.auto.advance();
  assert.equal(f.view().totals.fights, 1);
  f.auto.advance();
  assert.equal(f.view().totals.fights, 1, 'nothing more happens before the next fight is due');
  f.advance(AUTO_HUNT_RULES.secondsPerFight);
  f.auto.advance();
  assert.equal(f.view().totals.fights, 2);
  assert.equal(f.receipts().length, 0, 'fights stay out of the chat');
  assert.ok(f.events.every((event) => event.type !== 'HuntResolved' || event.silentStream), 'quests still hear about them, quietly');
  f.close();
});

test('a late sweep never slows the pace, and restarting never beats it', () => {
  const f = fixture();
  f.strong();
  f.begin();
  // The server sweeps every 5 seconds and always arrives a moment after a fight is due.
  for (let second = 0; second <= 60; second += 5) { f.auto.advance(); f.advance(5.05); }
  assert.equal(f.view().totals.fights, 5, 'one fight at the start, then one each 15 seconds');

  let fights = 0;
  for (let second = 0; second < 45; second += 5) {
    if (f.view().status !== 'finished') f.auto.stop(f.playerId, {}, key());
    f.begin();
    f.auto.advance();
    fights += f.view().totals.fights;
    f.advance(5);
  }
  assert.ok(fights <= 3, `${fights} fights in 45 seconds`);
  f.close();
});

test('totals match what the player really received, and one receipt ends it', () => {
  const f = fixture({ seed: 'totals' });
  f.strong();
  f.begin({ maxMinutes: 15 });
  f.step(70);
  const { status, stopReason, totals } = f.view();
  assert.deepEqual([status, stopReason], ['finished', 'time']);
  assert.equal(totals.fights, 60, 'one fight each 15 seconds for 15 minutes');
  assert.equal(f.gold(), totals.gold - totals.goldLost);
  assert.equal(totals.itemCount, f.repository.listItems(f.playerId).filter((item) => item.source === 'hunt').length);
  assert.equal(f.receipts().length, 1);
  assert.match(f.receipts()[0].body, /Auto-Hunt ended · \d+\/60 won · \+\d+ Gold · \+\d+ XP/);
  assert.equal(f.repository.activityLocks.kindFor(f.playerId), null);
  f.close();
});

test('a Gold target and a loot target end it', () => {
  for (const [target, fight, reason] of [[{ goldTarget: 3 }, { gold: 2 }, 'gold'], [{ lootTarget: 2 }, { item: { id: 'x' } }, 'loot']]) {
    const f = fixture({ fights: Array.from({ length: 5 }, () => fight) });
    f.begin(target);
    f.step(4);
    assert.deepEqual([f.view().stopReason, f.view().totals.fights], [reason, 2]);
    f.close();
  }
});

test('low HP stops it, or rests to full and goes out again', () => {
  const stopping = fixture({ fights: [{ hp: 5 }] });
  stopping.begin();
  stopping.step(2);
  assert.deepEqual([stopping.view().status, stopping.view().stopReason], ['finished', 'low-hp']);
  stopping.close();

  const f = fixture({ fights: [{ hp: 0, victory: false, deathPenalty: { goldLost: 2 } }, {}] });
  f.begin({ lowHpAction: 'rest' });
  f.step(3);
  assert.deepEqual([f.view().status, f.view().totals.fights, f.view().totals.goldLost], ['resting', 1, 2]);
  assert.match(f.auto.resumeItem(f.playerId).detail, /^Resting/);
  f.repository.setPlayerHealth(f.playerId, 40, new Date().toISOString());
  f.step();
  assert.deepEqual([f.view().status, f.view().totals.fights], ['hunting', 2]);
  f.close();
});

test('it owns the team: no Hunt, Dungeon, or hiring until it is stopped', () => {
  const f = fixture();
  const team = new TeamService({ repository: f.repository, now: f.now });
  const runs = new DungeonRunService({ repository: f.repository, now: f.now });
  f.begin();
  assert.throws(() => f.begin(), code('activity_locked'));
  assert.throws(() => f.huntService.hunt(f.playerId), code('activity_locked'));
  assert.throws(() => runs.start(f.playerId, { dungeonId: 'frayed-hollow' }, key()), code('activity_locked'));
  assert.throws(() => team.hire(f.playerId, { offerId: team.view(f.playerId).roster.offers[0].id }, key()), code('activity_locked'));
  const stopKey = key();
  assert.equal(f.auto.stop(f.playerId, {}, stopKey).view.autoHunt.stopReason, 'stopped');
  assert.equal(f.auto.stop(f.playerId, {}, stopKey).repeated, true);
  assert.equal(f.auto.stop(f.playerId, {}, key()).entry, null, 'stopping twice posts nothing new');
  assert.equal(f.receipts().length, 1);
  assert.doesNotThrow(() => f.huntService.hunt(f.playerId));
  f.close();
});

test('it cannot start at 0 HP or during a Dungeon run', () => {
  const f = fixture();
  f.repository.setPlayerHealth(f.playerId, 0, new Date().toISOString());
  assert.throws(() => f.begin(), code('too_wounded_to_hunt'));
  f.repository.setPlayerHealth(f.playerId, 40, new Date().toISOString());
  new DungeonRunService({ repository: f.repository, now: f.now }).start(f.playerId, { dungeonId: 'frayed-hollow' }, key());
  assert.throws(() => f.begin(), code('activity_locked'));
  assert.equal(f.view(), null, 'a refused start leaves nothing behind');
  f.close();
});

test('a teammate can be beaten in Auto-Hunt but never dies', () => {
  const f = fixture({ seed: 'mates' });
  const team = new TeamService({ repository: f.repository, now: f.now });
  for (let index = 0; index < 3; index += 1) team.hire(f.playerId, { offerId: team.view(f.playerId).roster.offers[0].id }, key());
  f.begin({ lowHpAction: 'rest', maxMinutes: 480 });
  f.step(60);
  assert.ok(f.view().totals.fights > 0);
  assert.equal(f.view().team.length, 4);
  f.close();
});

test('a failed ending keeps the fight that was already saved', (t) => {
  t.mock.method(console, 'error', () => {});
  const f = fixture({ fights: [{ gold: 5 }] });
  f.begin({ goldTarget: 5 });
  const append = f.auto.commands.stream.append;
  f.auto.commands.stream.append = () => { throw new Error('boom'); };
  f.step();
  assert.deepEqual([f.view().status, f.view().totals.gold], ['hunting', 5]);
  f.auto.commands.stream.append = append;
  f.step();
  assert.deepEqual([f.view().status, f.view().totals.fights, f.view().totals.gold], ['finished', 1, 5]);
  f.close();
});

test('one broken Auto-Hunt does not hold up the others, and a downtime gap is skipped', (t) => {
  t.mock.method(console, 'error', () => {});
  const f = fixture({ fights: [{}, {}] });
  f.begin();
  const { hunt } = f.auto.huntService;
  f.auto.huntService.hunt = () => { throw new Error('boom'); };
  assert.deepEqual(f.step(), []);
  f.auto.huntService.hunt = hunt;
  f.advance(20 * 60);
  f.auto.advance();
  assert.equal(f.view().totals.fights, 1, 'the server never replays the time it was down');
  f.close();
});
