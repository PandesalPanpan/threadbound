import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { SQLiteArcManifestRepository } from '../src/infrastructure/SQLiteArcManifestRepository.js';
import { SQLiteCodexRepository } from '../src/infrastructure/SQLiteCodexRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

async function start() {
  const repository = new SQLiteGameRepository({ filename: ':memory:' });
  const app = createApp({
    config: { authMode: 'local', sessionSecret: 'route-guard-test-secret' },
    threadedGateway: null,
    repository,
    codexRepository: new SQLiteCodexRepository({ database: repository.db }),
    manifestRepository: new SQLiteArcManifestRepository({ database: repository.db }),
  });
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${baseUrl}/auth/local`, {
    method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'slot=a',
  });
  const headers = { Cookie: login.headers.get('set-cookie').split(';', 1)[0], 'Content-Type': 'application/json' };
  const request = (path, options = {}) => fetch(`${baseUrl}${path}`, { headers, ...options });
  const playerId = (await (await request('/connected')).json()).player_id;
  return {
    repository, playerId, request, baseUrl,
    async close() {
      app.locals.realtimeHub.close();
      await new Promise((resolve) => server.close(resolve));
      repository.close();
    },
  };
}

test('every Dungeon start route refuses a player at 0 HP with a plain message', async () => {
  const f = await start();
  try {
    for (const route of ['start', 'start-simple', 'start-shared']) {
      f.repository.setPlayerHealth(f.playerId, 0, new Date().toISOString());
      const response = await f.request(`/api/dungeons/frayed-hollow/${route}`, { method: 'POST', body: '{}' });
      const body = await response.json();
      assert.ok(response.status >= 400 && response.status < 500, `${route} answered ${response.status}`);
      assert.equal(body.error, 'too_wounded_to_enter_dungeon', route);
      assert.match(body.message, /has 0 HP\. Heal before entering a Dungeon\./);
      assert.equal(f.repository.getActiveRun(f.playerId), null);
    }
  } finally {
    await f.close();
  }
});

test('the Arena Lab is unavailable in production and the retired labs are gone everywhere', async () => {
  const f = await start();
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.equal((await f.request('/arena-combat')).status, 404);
    process.env.NODE_ENV = 'test';
    assert.equal((await f.request('/arena-combat')).status, 200);
    assert.equal((await f.request('/active-timing')).status, 404);
    assert.equal((await f.request('/api/battle-simulation')).status, 404);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous;
    await f.close();
  }
});

test('Resume requires a signed-in player and starts empty', async () => {
  const f = await start();
  try {
    assert.equal((await fetch(`${f.baseUrl}/api/resume`, { redirect: 'manual' })).status, 401);
    const response = await f.request('/api/resume');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.deepEqual(body.items, []);
    assert.ok(Number.isFinite(Date.parse(body.serverTime)));
  } finally {
    await f.close();
  }
});

test('spending Gold the player does not have is a refusal, not a server error', async () => {
  const f = await start();
  try {
    const response = await f.request('/api/shop/purchases/bank-deposit-999999', { method: 'POST' });
    assert.equal(response.status, 409);
    assert.match((await response.json()).message, /Gold/);
  } finally { await f.close(); }
});

test('a Hunt keeps the chat light: one copy of the fight, sent compressed', async () => {
  const f = await start();
  try {
    assert.equal((await f.request('/api/hunt', { method: 'POST' })).status, 200);
    const response = await f.request('/api/stream?limit=30');
    assert.match(response.headers.get('content-encoding') || '', /gzip|br/);
    const hunt = (await response.json()).entries.find((entry) => entry.eventType === 'HuntResolved');
    assert.ok(hunt.metadata.battleReplay);
    assert.ok(hunt.metadata.battle.combatants.length >= 2);
    assert.equal(hunt.metadata.battle.turns, undefined);
  } finally { await f.close(); }
});
