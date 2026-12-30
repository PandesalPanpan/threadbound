import test from 'node:test';
import assert from 'node:assert/strict';
import { StreetService } from '../src/application/StreetService.js';
import { EMOTES, MOST_NAMED, STREET_WIDTH, streetSpot, takeWalk } from '../src/domain/StreetPolicy.js';

/** A street whose players' phones keep every message they get. */
function street(t, { party = {} } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const areas = new Map();
  const heard = new Map();
  const hear = (id, message) => heard.set(id, [...(heard.get(id) || []), JSON.parse(JSON.stringify(message))]);
  const service = new StreetService({
    // The secret stands for everything else a player record holds.
    describe: (id) => (id === 'nobody' ? null : { name: `Hero ${id}`, level: 3, visualAssetId: 'character.x', secret: 'threaded-7' }),
    areaOf: (id) => areas.get(id) || 1,
    partyOf: (id) => party[id] || [],
    send: (message, ids) => ids.forEach((id) => hear(id, message)),
  });
  t.after(() => service.close());
  return {
    service,
    open: (id) => service.opened(id, (message) => hear(id, message)),
    travel: (id, area) => { areas.set(id, area); service.travelled(id); },
    pass: (ms) => t.mock.timers.tick(ms),
    /** What reached a phone since the last look. */
    news: (id) => { const messages = heard.get(id) || []; heard.delete(id); return messages; },
  };
}
const ids = (people) => people.map((person) => person.id);

test('a player finds who is already there, and the others see them arrive once', (t) => {
  const { open, news, pass } = street(t);
  open('ana');
  pass(300);
  assert.deepEqual(news('ana').map((message) => [message.you, message.count, message.came]), [['ana', 1, []]]);
  open('bo');
  assert.deepEqual(news('bo'), [{ type: 'street', area: 1, you: 'bo', x: null, count: 2, came: [{ id: 'ana', name: 'Hero ana', level: 3, visualAssetId: 'character.x', x: null }] }]);
  assert.deepEqual(news('ana'), []);
  pass(300);
  const [arrival, ...more] = news('ana');
  assert.deepEqual(more, []);
  assert.deepEqual([arrival.count, ids(arrival.came), arrival.moved, arrival.left], [2, ['bo'], [], []]);
});

test('everyone who moves within one beat is told about in one message', (t) => {
  const { open, news, pass, service } = street(t);
  ['ana', 'bo', 'cy'].forEach(open);
  pass(300);
  ['ana', 'bo', 'cy'].forEach(news);
  service.walk('bo', 700);
  service.walk('cy', 300);
  service.walk('bo', 880.4);
  assert.deepEqual(news('ana'), []);
  pass(300);
  assert.deepEqual(news('ana'), [{ type: 'street', area: 1, count: 3, came: [], moved: [['bo', 880], ['cy', 300]], left: [] }]);
  service.walk('bo', 880);
  pass(300);
  assert.deepEqual(news('ana'), [], 'standing still is no news');
});

test('several tabs are one Hero, and only closing the last one leaves', (t) => {
  const { open, news, pass, service } = street(t);
  ['ana', 'bo', 'bo'].forEach(open);
  pass(300);
  assert.equal(news('ana').at(-1).count, 2);
  service.closed('bo');
  pass(10_000);
  assert.deepEqual(news('ana'), []);
  service.closed('bo');
  pass(2_000);
  assert.deepEqual(news('ana'), []);
  pass(2_000);
  pass(300);
  assert.deepEqual(news('ana').map((message) => [message.count, message.left]), [[1, ['bo']]]);
});

test('a phone that only reconnects never blinks and keeps its place', (t) => {
  const { open, news, pass, service } = street(t);
  ['ana', 'bo'].forEach(open);
  service.walk('bo', 640);
  pass(300);
  news('ana'); news('bo');
  service.closed('bo');
  pass(1_000);
  open('bo');
  pass(10_000);
  assert.deepEqual(news('ana'), []);
  assert.equal(news('bo')[0].x, 640);
});

test('news stays in the Area it happened in', (t) => {
  const { open, news, pass, service, travel } = street(t);
  ['ana', 'bo', 'cy'].forEach(open);
  travel('cy', 2);
  pass(300);
  ['ana', 'bo', 'cy'].forEach(news);
  service.walk('bo', 500);
  pass(300);
  assert.equal(news('ana').length, 1);
  assert.equal(news('bo').length, 1);
  assert.deepEqual(news('cy'), []);

  assert.equal(service.together('ana', 'bo'), true);
  travel('bo', 2);
  const [scene] = news('bo');
  assert.deepEqual([scene.area, scene.x, ids(scene.came)], [2, null, ['cy']]);
  pass(300);
  assert.deepEqual(news('ana').map((message) => [message.area, message.left, message.count]), [[1, ['bo'], 1]]);
  assert.deepEqual(news('cy').map((message) => [message.area, ids(message.came)]), [[2, ['bo']]]);
  assert.equal(service.together('ana', 'bo'), false);
  assert.equal(service.together('ana', 'someone-offline'), false);
  assert.equal(service.together('someone-offline', 'ana'), false);
});

test('only what the Leaderboard shows is ever sent', (t) => {
  const { open, news, pass, service } = street(t);
  ['ana', 'bo'].forEach(open);
  service.walk('bo', 100);
  pass(300);
  const all = JSON.stringify([news('ana'), news('bo')]);
  assert.doesNotMatch(all, /threaded|secret|connections|allowance/);
});

test('a full street names a bounded number of people, party first, and counts them all', (t) => {
  const { open, news } = street(t, { party: { ana: ['ana', 'late', 'offline'] } });
  for (let index = 0; index < MOST_NAMED + 20; index += 1) open(`p${index}`);
  open('late');
  open('ana');
  const [scene] = news('ana');
  assert.equal(scene.came.length, MOST_NAMED);
  assert.equal(scene.came[0].id, 'late');
  assert.equal(scene.count, MOST_NAMED + 22);
});

test('a walk must be a place, and nobody may walk faster than the allowance', (t) => {
  const { open, pass, service } = street(t);
  open('ana');
  for (const bad of [undefined, null, '700', NaN, Infinity, {}, [7]]) assert.throws(() => service.walk('ana', bad), { code: 'invalid_spot' });
  assert.equal(streetSpot(-50), 0);
  assert.equal(streetSpot(1e9), STREET_WIDTH);
  [1, 2, 3].forEach((x) => service.walk('ana', x));
  assert.throws(() => service.walk('ana', 4), { code: 'walking_too_fast' });
  pass(1_000);
  service.walk('ana', 4);
  assert.throws(() => service.walk('ana', 5), { code: 'walking_too_fast' });
  assert.equal(takeWalk({ left: 0, at: 1000 }, 60_000).left, 2, 'waiting never saves up more than the start');
  service.walk('not-connected', 5);
  assert.equal(service.people.size, 1);
});

test('emotes travel with the beat, only to the street they were shown in, and are kept nowhere', (t) => {
  const { open, news, pass, service, travel } = street(t);
  ['ana', 'bo', 'cy'].forEach(open);
  travel('cy', 2);
  pass(300);
  ['ana', 'bo', 'cy'].forEach(news);
  service.emote('bo', 'dance');
  service.walk('bo', 700);
  service.emote('ana', 'wave', 'bo');
  assert.deepEqual(news('ana'), []);
  pass(300);
  const [told, ...more] = news('ana');
  assert.deepEqual([told.moved, told.acted, more], [[['bo', 700]], [['bo', 'dance'], ['ana', 'wave', 'bo']], []]);
  assert.deepEqual(news('cy'), []);
  service.walk('bo', 720);
  pass(300);
  assert.equal(news('ana')[0].acted, undefined, 'an emote is told once');

  service.emote('bo', 'wave', 'cy');
  pass(300);
  assert.deepEqual(news('ana')[0].acted, [['bo', 'wave']], 'nobody learns who is elsewhere');
  service.emote('cy', 'cheer');
  open('di');
  travel('di', 2);
  news('di');
  pass(300);
  assert.deepEqual(news('di').flatMap((message) => message.acted || []), [], 'an emote nobody saw is not told later');
});

test('only known emotes, and no faster than the allowance', (t) => {
  const { open, pass, service } = street(t);
  ['ana', 'bo'].forEach(open);
  for (const bad of [undefined, null, '', 'WAVE', '<b>', 'constructor', ['wave'], {}, 7]) assert.throws(() => service.emote('ana', bad), { code: 'invalid_emote' });
  assert.ok(EMOTES.length <= 6);
  EMOTES.slice(0, 3).forEach((name) => service.emote('ana', name));
  assert.throws(() => service.emote('ana', 'wave'), { code: 'emoting_too_fast' });
  service.walk('ana', 5);
  pass(1_000);
  service.emote('ana', 'wave', { id: 'bo' });
  service.emote('not-connected', 'wave');
  assert.equal(service.people.size, 2);
});

test('an unknown player is simply not in the street', (t) => {
  const { open, news, service } = street(t);
  open('nobody');
  service.closed('nobody');
  service.travelled('nobody');
  assert.deepEqual(news('nobody'), []);
  assert.equal(service.people.size, 0);
});
