import test from 'node:test';
import assert from 'node:assert/strict';
import { REPLAY_SPEEDS, validSpeed } from '../frontend/src/battle/replaySpeed.js';
import { pendingCopy } from '../frontend/src/shell/presentation.js';

test('replays offer half speed and ignore a stored speed they do not offer', () => {
  assert.deepEqual([...REPLAY_SPEEDS], [0.5, 1, 2, 4]);
  assert.equal(validSpeed('0.5'), 0.5);
  assert.equal(validSpeed('4'), 4);
  for (const unknown of [null, '', '3', 'fast']) assert.equal(validSpeed(unknown), 1);
});

test('waiting names what the player asked for', () => {
  assert.equal(pendingCopy('hunt'), 'Finding a fight…');
  assert.equal(pendingCopy('/hunt'), 'Finding a fight…');
  assert.equal(pendingCopy('slots 5'), 'Spinning…');
  assert.equal(pendingCopy('use Minor Health Potion in Dungeon'), 'One moment…');
  assert.equal(pendingCopy(''), 'One moment…');
});
