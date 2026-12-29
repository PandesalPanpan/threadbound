import assert from 'node:assert/strict';
import test from 'node:test';
import { readCodex, writeCodex } from '../frontend/src/shell/codexKept.js';
import { clearSnapshot, writeSnapshot } from '../frontend/src/shell/snapshot.js';

function memoryStorage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}
const codex = { entries: [{ id: 'slime' }] };

test('the kept Codex opens only for the player it belongs to', () => {
  const storage = memoryStorage();
  assert.equal(writeCodex(codex, storage), false, 'nothing is kept before a player is known');
  writeSnapshot({ dashboard: { character: { id: 'one' } } }, storage);
  assert.equal(writeCodex(codex, storage), true);
  assert.deepEqual(readCodex(storage), codex);
  writeSnapshot({ dashboard: { character: { id: 'two' } } }, storage);
  assert.equal(readCodex(storage), null);
});

test('signing out forgets the kept Codex', () => {
  const storage = memoryStorage();
  writeSnapshot({ dashboard: { character: { id: 'one' } } }, storage);
  writeCodex(codex, storage);
  clearSnapshot(storage);
  writeSnapshot({ dashboard: { character: { id: 'one' } } }, storage);
  assert.equal(readCodex(storage), null);
});
