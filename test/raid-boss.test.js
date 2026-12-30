import test from 'node:test';
import assert from 'node:assert/strict';
import { RaidService } from '../src/application/RaidService.js';
import { RAID_BOSSES } from '../src/content/RaidBossCatalog.js';
import { RAID_CHESTS, attacksLeftToday, nextRaidAt, raidAttackPay, raidChestTier, raidItemWeights, raidLeavesAt, raidMaxHp } from '../src/domain/RaidPolicy.js';
import { fixedIds, gameFixture, httpFixture, key } from './team-fixture.js';
import { installRaidRoutes } from '../src/raid-routes.js';
import { createRaidLive, newestRaid, withHits } from '../frontend/src/world/raid.js';
import { VISUAL_ASSETS } from '../public/visual-asset-catalog.js';

const DAY = 86_400;

function raidFixture(t, players = ['Ada', 'Ben', 'Cleo']) {
  const game = gameFixture({ players });
  t.after(() => game.close());
  const sent = [];
  const make = () => new RaidService({
    repository: game.repository, now: game.now, idFactory: fixedIds('attack'), send: (message) => sent.push(message),
    describe: (id) => ({ name: game.repository.getPlayer(id).displayName, level: 1, visualAssetId: 'hero.test' }),
  });
  const raids = make();
  raids.turn();
  const db = game.repository.db;
  return {
    ...game, raids, sent, db, make,
    news: () => game.receipts().map((entry) => entry.body),
    raid: () => raids.raids.latest(),
    attack: (id = game.ids[0], requestKey = key()) => raids.attack(id, raids.raids.latest().id, requestKey),
    setHp: (hp) => db.prepare('UPDATE raid_bosses SET hp = ? WHERE ended_at IS NULL').run(hp),
  };
}
const refusedWith = (code) => (error) => error.code === code;

test('the HP fits one player over two days and a group within one', () => {
  const attacks = (helpers) => raidMaxHp({ helpers, typicalHit: 200 }) / 200;
  assert.ok(attacks(1) > 3 && attacks(1) <= 6);
  for (const helpers of [3, 5, 10, 25]) assert.ok(attacks(helpers) <= helpers * 3 * 0.9, `${helpers} players`);
  assert.equal(raidMaxHp({ helpers: 0, typicalHit: 0 }), 100);
});

test('chests follow how often you came or how much you dealt, whichever is better', () => {
  const tier = (attacks, damage) => raidChestTier({ attacks, damage }, 100).tier;
  assert.equal(tier(1, 5), 'small');
  assert.equal(tier(2, 5), 'big');
  assert.equal(tier(1, 200), 'big');
  assert.equal(tier(3, 5), 'royal');
  assert.equal(tier(1, 310), 'royal');
  const weights = { common: 40, rare: 60 };
  assert.deepEqual(['small', 'big', 'royal'].map((id) => raidItemWeights(weights, id).common), [40, 20, 0]);
  assert.ok(RAID_CHESTS.every((chest) => chest.potions > 0 && chest.quests > 0));
});

test('days are counted in UTC from the first attack', () => {
  assert.equal(raidLeavesAt('2026-12-24T23:59:00.000Z'), '2026-12-27T00:00:00.000Z');
  assert.equal(nextRaidAt({ hp: 0, endedAt: '2026-12-24T23:59:00.000Z' }), '2026-12-25T00:00:00.000Z');
  assert.equal(nextRaidAt({ hp: 5, endedAt: '2026-12-27T00:00:00.000Z' }), '2026-12-27T00:00:00.000Z');
  assert.equal(attacksLeftToday({ day: '2026-12-24', attacksToday: 3 }, '2026-12-24'), 0);
  assert.equal(attacksLeftToday({ day: '2026-12-24', attacksToday: 3 }, '2026-12-25'), 3);
});

test('an attack always pays a little and never more than its cap', () => {
  const weak = raidAttackPay({ damage: 0, typicalHit: 200, areaNumber: 1 });
  const usual = raidAttackPay({ damage: 200, typicalHit: 200, areaNumber: 1 });
  assert.ok(weak.gold >= 1 && weak.experience >= 1);
  assert.ok(usual.gold > weak.gold);
  assert.deepEqual(raidAttackPay({ damage: 9000, typicalHit: 200, areaNumber: 1 }), usual);
});

test('every boss has art and a skill that leaves its HP alone', () => {
  const ids = new Set(VISUAL_ASSETS.map((asset) => asset.id));
  for (const boss of RAID_BOSSES) {
    assert.ok(ids.has(boss.visualAssetId), boss.visualAssetId);
    assert.ok(!['blood-pact', 'mending-chorus'].includes(boss.skillCode));
  }
});

test('one attack takes its damage off the shared HP, pays, and leaves the Hunt HP alone', (t) => {
  const f = raidFixture(t);
  f.db.prepare('UPDATE players SET current_health = 7 WHERE id = ?').run(f.playerId);
  const before = f.raid();
  assert.equal(before.leavesAt, null);
  const gold = f.gold();
  const { attack, raid } = f.attack().view();
  assert.ok(attack.damage > 0);
  assert.equal(raid.hp, before.maxHp - attack.damage);
  assert.equal(raid.you.damage, attack.damage);
  assert.equal(raid.you.attacksLeft, 2);
  assert.equal(raid.leavesAt, '2026-12-27T00:00:00.000Z');
  assert.equal(f.gold(), gold + attack.gold);
  assert.equal(f.repository.getPlayer(f.playerId).currentHealth, 7);
  assert.equal(attack.replay.kind, 'arena-combat-replay');
  assert.equal(f.sent.filter((message) => message.hit).length, 1);
  assert.equal(f.sent.at(-1).hit.dealt, attack.damage);
  assert.equal(f.news().length, 1, 'only the arrival is in the chat');
});

test('the same tap again changes nothing and is shown the same fight', (t) => {
  const f = raidFixture(t);
  const first = f.attack(f.playerId, 'tap-0001').view();
  const again = f.attack(f.playerId, 'tap-0001');
  assert.equal(again.repeated, true);
  const view = again.view();
  assert.deepEqual(JSON.parse(JSON.stringify(view.attack)), JSON.parse(JSON.stringify(first.attack)));
  assert.equal(view.raid.hp, first.raid.hp);
  assert.equal(view.raid.you.attacksLeft, 2);
  assert.equal(f.sent.filter((message) => message.hit).length, 1);
});

test('three attacks a day, and three new ones tomorrow', (t) => {
  const f = raidFixture(t);
  f.db.exec('UPDATE raid_bosses SET max_hp = 90000, hp = 90000');
  for (let i = 0; i < 3; i += 1) f.attack();
  const { hp } = f.raid();
  assert.throws(() => f.attack(), refusedWith('raid_no_attacks_left'));
  assert.equal(f.raid().hp, hp);
  f.advance(DAY);
  assert.equal(f.attack().view().raid.you.attacksLeft, 2);
});

test('two players on the last blow: it falls once, extra damage is clipped, and the late one keeps the attack', (t) => {
  const f = raidFixture(t);
  const [ada, ben] = f.ids;
  f.attack(ben);
  f.setHp(5);
  const raidId = f.raid().id;
  const last = f.raids.attack(ada, raidId, key());
  const { attack, raid } = last.view();
  assert.equal(attack.damage, 5);
  assert.equal(attack.felled, true);
  assert.equal(raid.hp, 0);
  assert.equal(raid.down, true);
  assert.equal(raid.nextBossAt, '2026-12-25T00:00:00.000Z');
  assert.match(last.entry.body, /fell to 2 players! Ada landed the last blow, Ben dealt the most/);
  assert.throws(() => f.raids.attack(ben, raidId, key()), refusedWith('raid_over'));
  assert.equal(f.raids.view(ben).you.attacksLeft, 2);
  assert.equal(f.news().filter((body) => body.includes('fell')).length, 1);
});

test('everyone who helped opens one chest once, and nobody else gets one', (t) => {
  const f = raidFixture(t);
  const [ada, ben, cleo] = f.ids;
  f.attack(ben);
  const raidId = f.raid().id;
  assert.throws(() => f.raids.open(ben, raidId), refusedWith('raid_chest_not_ready'));
  f.setHp(1);
  f.attack(ada);
  assert.equal(f.raids.summary(ada).chests, 1);
  assert.equal(f.raids.summary(cleo).chests, 0);
  const [gold, items] = [f.gold(ada), f.repository.listItems(ada).length];
  const { chest, raid } = f.raids.open(ada, raidId).view();
  assert.equal(f.gold(ada), gold + chest.gold);
  assert.equal(f.repository.listItems(ada).length, items + 1);
  assert.deepEqual(raid.chests, []);
  const again = f.raids.open(ada, raidId);
  assert.equal(again.repeated, true);
  assert.deepEqual(again.view().chest, chest);
  assert.equal(f.gold(ada), gold + chest.gold);
  assert.throws(() => f.raids.open(cleo, raidId), refusedWith('raid_chest_not_ready'));
});

test('the next boss comes the day after, once, and is sized from who came', (t) => {
  const f = raidFixture(t);
  for (const id of f.ids) f.attack(id);
  f.setHp(1);
  f.attack();
  f.advance(13 * 3600);
  f.raids.turn();
  assert.equal(f.raid().id, 1);
  f.advance(3600);
  f.raids.turn();
  f.make().turn();
  const next = f.raid();
  assert.equal(next.id, 2);
  assert.equal(next.bossId, RAID_BOSSES[1].id);
  const { helpers, typicalHit } = f.raids.raids.turnout(1);
  assert.equal(helpers, 3);
  assert.equal(next.maxHp, raidMaxHp({ helpers, typicalHit }));
  assert.equal(f.news().filter((body) => body.includes('is here')).length, 2);
  assert.equal(f.raids.summary(f.playerId).chests, 1, 'the old chest still waits');
});

test('a boss nobody beats leaves after three days, and the damage still earns a chest', (t) => {
  const f = raidFixture(t);
  f.advance(9 * DAY);
  f.raids.turn();
  assert.equal(f.raid().id, 1, 'an untouched boss waits');
  f.db.exec('UPDATE raid_bosses SET max_hp = 90000, hp = 90000');
  f.attack();
  f.advance(3 * DAY);
  f.raids.turn();
  assert.equal(f.raid().id, 2);
  assert.equal(f.raids.view(f.playerId).chests.length, 1);
  assert.equal(f.news().filter((body) => /left with/.test(body)).length, 1);
});

test('a Dungeon run and an Auto-Hunt keep the team busy', (t) => {
  const f = raidFixture(t);
  const locks = f.repository.activityLocks;
  const real = locks.kindFor.bind(locks);
  for (const kind of ['dungeon-run', 'auto-hunt']) {
    locks.kindFor = () => kind;
    assert.throws(() => f.attack(), refusedWith('activity_locked'));
    assert.match(f.raids.view(f.playerId).blocked, /attacking the boss/);
  }
  locks.kindFor = real;
  assert.equal(f.raids.view(f.playerId).blocked, null);
  assert.equal(f.raid().hp, f.raid().maxHp);
});

test('over HTTP: others hear one raid notice and are never told to reload', async (t) => {
  let raids;
  const http = await httpFixture((app, game) => {
    raids = new RaidService({ repository: game.repository, now: game.now, describe: (id) => ({ name: game.repository.getPlayer(id).displayName, level: 1, visualAssetId: 'x' }), send: (message) => app.locals.realtimeHub.broadcast(message) });
    installRaidRoutes(app, { raids });
  }, { players: ['Ada', 'Ben'] });
  t.after(() => http.close());
  const { body } = await http.get('/api/raid');
  http.messages.length = 0;
  const reply = await http.post(`/api/raid/${body.raid.id}/attack`, {});
  assert.equal(reply.status, 200);
  assert.equal(reply.body.raid.you.attacksLeft, 2);
  assert.deepEqual(http.messages.map(({ type, playerIds }) => [type, playerIds]), [['raid', undefined], ['state_changed', [http.playerId]]]);
  assert.equal((await http.post(`/api/raid/${body.raid.id}/attack`, {}, { idempotencyKey: '' })).status, 422);
  assert.equal((await http.post('/api/raid/77/attack', {})).body.error, 'raid_over');
  assert.equal((await http.post(`/api/raid/${body.raid.id}/chest`, {})).status, 409);
  assert.equal((await http.get('/api/raid', null)).status, 401);
});

test('on the phone, the bar only ever goes down and every friend counts once', () => {
  const boss = (id, hp, down = false) => ({ id, name: 'Grave Maw', hp, maxHp: 500, down });
  assert.equal(newestRaid(boss(1, 300), boss(1, 400)).hp, 300);
  assert.equal(newestRaid(boss(2, 500), boss(1, 0, true)).id, 2);
  assert.equal(newestRaid(boss(1, 300), null).hp, 300);
  const live = createRaidLive();
  const hit = (id, damage, helpers) => ({ id, name: id, level: 1, visualAssetId: 'x', damage, dealt: damage, helpers });
  live.receive({ raid: boss(1, 400), hit: hit('ben', 100, 2) });
  live.receive({ raid: boss(1, 350), hit: hit('cleo', 50, 3) });
  live.receive({ raid: boss(1, 250), hit: hit('ben', 200, 3) });
  const { count, top } = withHits({ count: 1, top: [{ id: 'ada', name: 'ada', damage: 120 }] }, live.now().hits);
  assert.equal(count, 3);
  assert.deepEqual(top.map(({ id, damage }) => [id, damage]), [['ben', 200], ['ada', 120], ['cleo', 50]]);
  live.receive({ raid: boss(2, 500) });
  assert.deepEqual(live.now().hits, []);
});
