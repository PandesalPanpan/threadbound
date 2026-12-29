import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { SQLiteArcManifestRepository } from '../src/infrastructure/SQLiteArcManifestRepository.js';
import { SQLiteAreaRepository } from '../src/infrastructure/SQLiteAreaRepository.js';
import { SQLiteCodexRepository } from '../src/infrastructure/SQLiteCodexRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { installStreetRoutes } from '../src/street-routes.js';

test('players meet over their live connection, in WebSocket and SSE, until one travels away', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'threadbound-street-'));
  const repository = new SQLiteGameRepository({ filename: join(directory, 'game.sqlite') });
  const app = createApp({
    config: { authMode: 'local', sessionSecret: 'street-routes-secret' },
    threadedGateway: null,
    repository,
    codexRepository: new SQLiteCodexRepository({ database: repository.db }),
    manifestRepository: new SQLiteArcManifestRepository({ database: repository.db }),
  });
  const street = installStreetRoutes(app, { repository, beatMs: 5, graceMs: 20 });
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  app.locals.realtimeHub.attachWebSocketServer(server);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const player = async (slot) => {
    const login = await fetch(`${baseUrl}/auth/local`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `slot=${slot}` });
    const Cookie = login.headers.get('set-cookie').split(';', 1)[0];
    const get = (path, options = {}) => fetch(`${baseUrl}${path}`, { ...options, headers: { Cookie, 'Content-Type': 'application/json' } });
    const { character } = await (await get('/api/dashboard')).json();
    return { id: character.id, visualAssetId: character.visualAssetId, get, walk: (x) => get('/api/street/walk', { method: 'POST', body: JSON.stringify({ x }) }) };
  };
  const until = async (check) => { for (let tries = 0; tries < 200; tries += 1) { if (check()) return; await new Promise((resolve) => { setTimeout(resolve, 10); }); } assert.fail('This never happened.'); };
  const stopSse = new AbortController();
  let socket;
  try {
    const ana = await player('a');
    const bo = await player('b');
    const heard = [];
    const { token } = await (await ana.get('/api/realtime-token')).json();
    socket = new WebSocket(`${baseUrl.replace('http', 'ws')}/ws?token=${token}`);
    socket.on('message', (data) => heard.push(JSON.parse(data)));
    await until(() => heard.some((message) => message.type === 'street'));
    assert.equal((await ana.get(`/api/street/${bo.id}`)).status, 404, 'nobody can ask who is online');

    const events = await bo.get('/api/events', { signal: stopSse.signal });
    const reader = events.body.getReader();
    let text = '';
    while (!text.includes('"street"')) text += new TextDecoder().decode((await reader.read()).value);
    const scene = JSON.parse(text.split('\n').find((line) => line.includes('"street"')).slice(6));
    assert.deepEqual(scene.came, [{ id: ana.id, name: 'Local Weaver A', level: 1, visualAssetId: ana.visualAssetId, x: null }]);
    await until(() => heard.some((message) => message.came?.some((other) => other.id === bo.id)));

    assert.equal((await bo.walk(700)).status, 204);
    await until(() => heard.some((message) => message.moved?.some(([id, x]) => id === bo.id && x === 700)));
    assert.equal((await bo.walk('700')).status, 422);
    assert.equal((await fetch(`${baseUrl}/api/street/walk`, { method: 'POST' })).status, 401);
    const answers = [];
    for (const x of [1, 2, 3, 4]) answers.push((await bo.walk(x)).status);
    assert.equal(answers.at(-1), 429);

    assert.equal((await fetch(`${baseUrl}/api/street/emote`, { method: 'POST' })).status, 401);
    assert.equal((await bo.get('/api/street/emote', { method: 'POST', body: JSON.stringify({ emote: 'flex' }) })).status, 422);
    assert.equal((await bo.get('/api/street/emote', { method: 'POST', body: JSON.stringify({ emote: 'wave', at: ana.id }) })).status, 204);
    await until(() => heard.some((message) => message.acted?.some(([id, name, at]) => id === bo.id && name === 'wave' && at === ana.id)));
    const { entry } = await (await bo.get('/api/stream/messages', { method: 'POST', body: JSON.stringify({ body: 'help', said: true }) })).json();
    assert.equal(entry.metadata.source, 'street');
    await until(() => heard.some((message) => message.entry?.id === entry.id));

    const met = await (await ana.get(`/api/street/${bo.id}`)).json();
    assert.deepEqual(Object.keys(met.player).sort(), ['equipment', 'id', 'level', 'name', 'visualAssetId']);
    assert.doesNotMatch(JSON.stringify(met), /local:b|local-b/);

    new SQLiteAreaRepository({ database: repository.db }).unlockInTransaction(bo.id, 2);
    assert.equal((await bo.get('/api/areas/2/travel', { method: 'POST' })).status, 200);
    await until(() => heard.some((message) => message.left?.includes(bo.id)));
    assert.equal((await ana.get(`/api/street/${bo.id}`)).status, 404);
    assert.equal((await bo.get('/api/areas/1/travel', { method: 'POST' })).status, 200);
    await until(() => street.together(ana.id, bo.id));
    stopSse.abort();
    await until(() => !street.together(ana.id, bo.id));
  } finally {
    stopSse.abort();
    socket?.terminate();
    street.close();
    app.locals.realtimeHub.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});
