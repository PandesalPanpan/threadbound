import test from 'node:test';
import assert from 'node:assert/strict';
import { guessPotion, guessRunCommand, withGuesses } from '../frontend/src/shell/optimistic.js';
import { battleCost, nextRooms } from '../frontend/src/screens/presentation.js';
import { createPlayServer } from './fixtures/play-contract.js';

const dashboard = (values = {}) => ({ activeRun: null, character: { currentHealth: 20, maxHealth: 40, potions: [{ id: 'minor', heal: 8, quantity: 2 }, { id: 'major', heal: 40, quantity: 1 }, { id: 'locked', heal: 99, quantity: 1, unlocked: false }], ...values } });
const hp = (view) => view.character.currentHealth;

test('a potion shows its healing at once, never above full HP, and taps add up', () => {
  const answer = dashboard();
  const minor = guessPotion(answer, 'minor');
  const twice = withGuesses(answer, [minor, minor]);
  assert.equal(hp(twice), 36);
  assert.equal(twice.character.potions[0].quantity, 0);
  // The third tap has no potion behind it, so nothing is promised.
  assert.equal(guessPotion(twice, 'minor'), null);
  assert.equal(hp(withGuesses(answer, [minor, minor, minor])), 36);
  assert.equal(hp(withGuesses(answer, [guessPotion(answer, 'major')])), 40);
  assert.equal(hp(answer), 20);
});

test('a guess is laid over the newest answer, so a slower server view is never lost', () => {
  const minor = guessPotion(dashboard(), 'minor');
  assert.equal(hp(withGuesses(dashboard({ currentHealth: 5 }), [minor])), 13);
  assert.equal(hp(withGuesses(dashboard({ currentHealth: 5 }), [])), 5);
});

test('nothing is guessed when the server would refuse', () => {
  assert.equal(guessPotion(dashboard({ currentHealth: 40 })), null);
  assert.equal(guessPotion(dashboard({ potions: [] })), null);
  assert.equal(guessPotion(dashboard(), 'locked'), null);
  assert.equal(guessPotion({ ...dashboard(), activeRun: { id: 'run' } }), null);
});

test('a run potion, a move and Ready match what the server then answers', () => {
  const server = createPlayServer({ partner: { playerId: 'player-2', name: 'Pal' } });
  const post = (path, body, actor) => server.handle('POST', path, body, actor).body;
  let run = post('/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  run = post('/api/dungeon-runs/run-1/move', { version: run.version, nodeId: 'a2' });
  const potion = { fighterId: 'mate-orla', potionId: run.potions[0].id };
  const move = { placements: { 'mate-orla': { x: 0, y: 7 } } };
  for (const [action, body] of [['ready', { ready: true }], ['formation', move], ['potion', potion]]) {
    const guessed = guessRunCommand(action, body, 'player-1')(run);
    const { version, traits, risk, ...answered } = post(`/api/dungeon-runs/run-1/${action}`, { version: run.version, ...body }, 'player-1');
    assert.deepEqual({ team: guessed.team, players: guessed.players, potions: guessed.potions }, { team: answered.team, players: answered.players, potions: answered.potions }, action);
    run = { ...answered, version, traits, risk };
  }
  for (const action of ['fight', 'move', 'card', 'buy', 'rest', 'leave']) assert.equal(guessRunCommand(action, {}, 'player-1'), null);
});

test('after a fight the player sees what it took and every room ahead, even before picking a card', () => {
  const server = createPlayServer();
  const post = (path, body = {}) => server.handle('POST', path, body).body;
  let run = post('/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  run = post('/api/dungeon-runs/run-1/move', { version: run.version, nodeId: 'a2' });
  const before = new Map(run.team.map((fighter) => [fighter.id, fighter.hp]));
  run = post('/api/dungeon-runs/run-1/fight', { version: run.version });
  for (const [id, lost] of battleCost(run.lastBattle)) if (before.has(id)) assert.ok(lost >= 0 && lost <= before.get(id));
  assert.equal(battleCost(null).size, 0);
  assert.deepEqual(nextRooms(run).map((room) => room.id), ['b1', 'b2']);
  assert.deepEqual(nextRooms({ ...run, phase: 'card' }).map((room) => room.id), ['b1', 'b2']);
});
