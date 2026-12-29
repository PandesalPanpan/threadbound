import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { SQLiteArcManifestRepository } from '../src/infrastructure/SQLiteArcManifestRepository.js';
import { SQLiteCodexRepository } from '../src/infrastructure/SQLiteCodexRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

test('one reply tells a player everything their command changed', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'threadbound-receipts-'));
  const repository = new SQLiteGameRepository({ filename: join(directory, 'game.sqlite') });
  const app = createApp({
    config: { authMode: 'local', sessionSecret: 'command-receipts-secret' },
    threadedGateway: null,
    repository,
    codexRepository: new SQLiteCodexRepository({ database: repository.db }),
    manifestRepository: new SQLiteArcManifestRepository({ database: repository.db }),
  });
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(`${baseUrl}/auth/local`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'slot=a' });
    const Cookie = login.headers.get('set-cookie').split(';', 1)[0];
    const post = async (path) => { const response = await fetch(`${baseUrl}${path}`, { method: 'POST', headers: { Cookie } }); return { status: response.status, body: await response.json() }; };
    const get = async (path) => (await fetch(`${baseUrl}${path}`, { headers: { Cookie } })).json();

    const accepted = await post('/api/quests/welcome-to-bellbloom/accept');
    assert.equal(accepted.status, 201);
    assert.equal(accepted.body.quests.quests.find((quest) => quest.id === 'welcome-to-bellbloom').state, 'active');

    const talked = await post('/api/towns/bellbloom/npcs/mae-bramble/interact');
    assert.deepEqual(talked.body.entries.map((entry) => entry.eventType), ['NpcInteracted']);
    assert.equal(talked.body.quests.quests.find((quest) => quest.id === 'welcome-to-bellbloom').state, 'claimable');
    assert.deepEqual(talked.body.area, (await get('/api/areas')).area);

    const hunt = await post('/api/hunt');
    const hunted = hunt.body.entries.filter((entry) => entry.eventType === 'HuntResolved');
    assert.equal(hunted.length, 1);
    assert.deepEqual(hunted[0], (await get('/api/stream')).entries.find((entry) => entry.id === hunted[0].id));

    const refused = await post('/api/shop/purchases/no-such-thing');
    assert.ok(refused.status >= 400);
    assert.equal(refused.body.entries, undefined);
  } finally {
    app.locals.realtimeHub.close();
    await new Promise((resolve) => server.close(resolve));
    repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});
