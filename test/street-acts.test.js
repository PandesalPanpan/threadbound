import test from 'node:test';
import assert from 'node:assert/strict';
import { EMOTES as SERVER_EMOTES } from '../src/domain/StreetPolicy.js';
import { EMOTES, createActs, momentIn, shorten, wordsIn } from '../frontend/src/world/acts.js';

const chat = (body, actorPlayerId = 'ana', source = 'player_chat') => ({ kind: 'chat', actorPlayerId, body, metadata: { source } });
const receipt = (metadata, actorPlayerId = 'ana') => ({ kind: 'system', actorPlayerId, body: 'text', metadata });

function street(t, places = { me: 735, ana: 647, bo: 823, cy: 911, di: 1500 }) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const state = { seen: true, draws: {} };
  const acts = createActs({ seen: () => state.seen });
  const leave = {};
  for (const [id, x] of Object.entries(places)) {
    leave[id] = acts.join(id, () => { state.draws[id] = (state.draws[id] || 0) + 1; });
    acts.place(id, x, id === 'me');
  }
  return { acts, state, leave, pass: (ms) => t.mock.timers.tick(ms), over: (id) => acts.of(id).over };
}

test('the phone and the server know the same emotes', () => {
  assert.deepEqual(EMOTES.map(([name]) => name), SERVER_EMOTES);
});

test('talk becomes a short bubble, and commands typed in chat do not', () => {
  assert.equal(wordsIn(chat('  hello\n  there ')), 'hello there');
  assert.equal(wordsIn(chat('party')), null);
  assert.equal(wordsIn(chat('/hunt')), null);
  assert.equal(wordsIn(chat('hunt with me?')), 'hunt with me?');
  assert.equal(wordsIn(chat('help', 'ana', 'street')), 'help', 'said in Town, so it is only something to say');
  assert.equal(wordsIn({ ...chat('hello'), kind: 'system' }), null);
  const long = shorten('🐉'.repeat(500));
  assert.ok(Array.from(long).length <= 42 && long.endsWith('…') && !long.includes('\ufffd'));
});

test('one bubble at a time each, drawn on that Hero only, and gone after a few seconds', (t) => {
  const { acts, state, pass, over } = street(t);
  acts.heard(chat('one'));
  acts.heard(chat('two'));
  acts.heard(chat('hello', 'someone-elsewhere'));
  assert.equal(over('ana').text, 'two');
  assert.deepEqual(state.draws, { ana: 2 });
  pass(6_000);
  assert.equal(over('ana'), null);
  assert.deepEqual(state.draws, { ana: 3 });
});

test('neighbours who talk at once each get a line of their own, and the oldest makes room', (t) => {
  const { acts, over } = street(t, { a: 100, b: 188, c: 230, d: 260, far: 900 });
  for (const id of ['a', 'b', 'c', 'far']) acts.heard(chat('hi', id));
  assert.deepEqual(['a', 'b', 'c', 'far'].map((id) => over(id).line), [0, 1, 2, 0]);
  acts.heard(chat('me too', 'd'));
  const shown = ['a', 'b', 'c', 'd'].map(over).filter(Boolean);
  assert.equal(over('d').text, 'me too');
  for (const one of shown) for (const other of shown) assert.ok(one === other || one.line !== other.line || Math.abs(one.at - other.at) >= 160);
});

test('a bubble leans in from the edge of the screen but stays with its Hero', (t) => {
  const { acts, over } = street(t, { edge: 560, out: 300 });
  acts.watch(() => [555, 360]);
  acts.heard(chat('hi', 'edge'));
  assert.ok(over('edge').shift > 0 && over('edge').shift < 30);
  acts.heard(chat('hi', 'out'));
  assert.equal(over('out').shift, 0);
});

test('your own words show at once, are not shown again when the server sends them, and go when it refuses', (t) => {
  const { acts, state, over } = street(t);
  acts.say('me', 'hello  all');
  const { key } = over('me');
  acts.heard(chat('hello  all', 'me', 'street'));
  assert.equal(over('me').key, key);
  assert.equal(state.draws.me, 1);
  acts.unsay('me');
  assert.equal(over('me'), null);
});

test('good news comes from receipts as they are, never about yourself', (t) => {
  assert.equal(momentIn(receipt({ leveledUp: true, level: 6, chest: { name: 'Grand Chest' } })), 'Level 6!');
  assert.equal(momentIn(receipt({ levelsGained: 1, progression: { level: 4 } })), 'Level 4!');
  assert.equal(momentIn(receipt({ leveledUp: false, level: 6, victory: true, chest: { name: 'Grand Chest', item: { rarity: 'rare' } } })), 'Grand Chest!');
  assert.equal(momentIn(receipt({ chest: { name: 'Grand Chest', item: { rarity: 'epic' } } })), 'Epic find!');
  assert.equal(momentIn(receipt({ itemRarity: 'mythic' })), 'Mythic find!');
  assert.equal(momentIn(receipt({ rare: true, victory: true, enemyName: 'Golden Slime' })), 'Golden Slime beaten!');
  assert.equal(momentIn(receipt({ rare: true, victory: false, enemyName: 'Golden Slime' })), null);
  assert.equal(momentIn(receipt({ spin: { wager: 10, payoutGold: 60 } })), '+50 Gold!');
  for (const quiet of [{ spin: { wager: 10, payoutGold: 10 } }, { flip: { wager: 10, payoutGold: 20 } }, { round: { wager: 10 } }, { itemRarity: 'rare' }, { level: 3 }, {}, undefined]) assert.equal(momentIn(receipt(quiet)), null);
  const { acts, over } = street(t);
  acts.heard(receipt({ leveledUp: true, level: 2 }));
  acts.heard(receipt({ leveledUp: true, level: 2 }, 'me'));
  assert.deepEqual([over('ana').kind, over('ana').text, over('me')], ['moment', 'Level 2!', null]);
});

test('an emote plays beside the words, and a wave at you says so', (t) => {
  const { acts, pass, over } = street(t);
  acts.heard(chat('hello'));
  acts.emoted('ana', 'dance', false);
  assert.deepEqual([acts.of('ana').emote.name, over('ana').text], ['dance', 'hello']);
  acts.emoted('bo', 'wave', true);
  assert.equal(over('bo').text, 'waves at you');
  pass(1_700);
  assert.equal(acts.of('ana').emote, null);
  assert.equal(over('ana').text, 'hello');
});

test('nothing happens while the street cannot be seen, and nothing stays behind when it closes', (t) => {
  const { acts, state, leave, pass, over } = street(t);
  state.seen = false;
  acts.heard(chat('hello'));
  acts.emoted('ana', 'wave', true);
  assert.deepEqual(state.draws, {});
  state.seen = true;
  acts.heard(chat('hello'));
  leave.ana();
  pass(10_000);
  assert.deepEqual([state.draws, over('ana'), acts.where('ana'), acts.where('bo')], [{ ana: 1 }, null, null, 823]);
  acts.heard(chat('hello'));
  acts.emote('ana', 'wave');
  assert.deepEqual(state.draws, { ana: 1 });
});
