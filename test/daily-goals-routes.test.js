import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { SQLiteArcManifestRepository } from '../src/infrastructure/SQLiteArcManifestRepository.js';
import { SQLiteCodexRepository } from '../src/infrastructure/SQLiteCodexRepository.js';
import { SQLiteDailyGoalRepository } from '../src/infrastructure/SQLiteDailyGoalRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

test('selling several items from the Bag counts for the goal once, in the same answer', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'threadbound-goals-'));
  const repository = new SQLiteGameRepository({ filename: join(directory, 'game.sqlite') });
  const app = createApp({ config: { authMode: 'local', sessionSecret: 'daily-goals-routes-secret' }, threadedGateway: null, repository, codexRepository: new SQLiteCodexRepository({ database: repository.db }), manifestRepository: new SQLiteArcManifestRepository({ database: repository.db }) });
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  t.after(async () => { server.closeAllConnections(); await new Promise((resolve) => { server.close(resolve); }); repository.close(); await rm(directory, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/auth/local`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'slot=a' });
  const headers = { Cookie: login.headers.get('set-cookie').split(';', 1)[0], 'Content-Type': 'application/json' };
  const { character, dailyGoals } = await (await fetch(`${base}/api/dashboard`, { headers })).json();
  const items = ['helm-one', 'helm-two'].map((id) => repository.addItem(character.id, { id, definitionId: `def-${id}`, name: `Item ${id}`, slot: 'helmet', rarity: 'common', attackBonus: 0, effectCode: 'none', effect: { code: 'none' }, source: 'test' }));
  new SQLiteDailyGoalRepository({ database: repository.db }).save(character.id, { day: dailyGoals.day, areaNumber: 1, goals: [{ kind: 'gear', target: 2, keys: [] }] });

  const reply = await fetch(`${base}/api/items/sell`, { method: 'POST', headers: { ...headers, 'Idempotency-Key': 'sell-two-helms' }, body: JSON.stringify({ itemIds: items.map(({ id }) => id) }) });
  assert.equal(reply.status, 200);
  const { sold, dashboard } = await reply.json();
  assert.equal(sold.count, 2);
  assert.deepEqual(dashboard.inventory, []);
  assert.equal(dashboard.dailyGoals.goals[0].current, 1);
});
