import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlainChat, normalizeCommand, pendingCopy } from '../frontend/src/shell/presentation.js';

const says = (text) => isPlainChat(normalizeCommand(text));

test('an exact command plays, and a sentence that starts with one is talking', () => {
  for (const command of ['hunt', 'Hunt', 'adv', 'inv', 'recovery', 'talk Mara', 'profile Ash', 'heal minor', 'bj 5', 'coinflip 10 heads', 'slots 5', '/hunt now', '/wat']) assert.equal(says(command), false, command);
  for (const words of ['hello', 'hunt with me?', 'party tonight?', 'quest is done', 'slots are fun', 'run!', 'shop is empty lol']) assert.equal(says(words), true, words);
  assert.equal(pendingCopy('say'), 'Sending…');
});
