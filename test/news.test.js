import assert from 'node:assert/strict';
import test from 'node:test';
import { NEWS } from '../frontend/src/content/news.js';

test('every update is told in a few short lines, newest first', () => {
  assert.equal(new Set(NEWS.map((update) => update.id)).size, NEWS.length);
  assert.deepEqual(NEWS.map((update) => update.date), NEWS.map((update) => update.date).sort().reverse());
  for (const update of NEWS) {
    const lines = [...(update.added || []), ...(update.better || [])];
    assert.ok(update.title.length <= 34, update.title);
    assert.ok(lines.length > 0 && lines.length <= 10, `${update.id} has ${lines.length} lines`);
    for (const line of lines) {
      assert.ok(line.length <= 90, `${line.length}: ${line}`);
      assert.doesNotMatch(line, /[—–]/);
    }
  }
});
