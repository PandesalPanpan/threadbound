import express from 'express';
import { itemRewardProfileForArea } from '../src/content/AreaContentCatalog.js';
import { ItemGenerator } from '../src/domain/ItemGenerator.js';
import { seededRandom } from '../src/domain/SeededRandom.js';
import { SQLiteActivityStreamRepository } from '../src/infrastructure/SQLiteActivityStreamRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

let sequence = 0;
/** A fresh valid request key. */
export const key = () => `test-key-${String(sequence += 1).padStart(6, '0')}`;

/** The same ids every time: recruits and fights are drawn from them, so random ids make random fights. */
export function fixedIds(prefix) {
  let count = 0;
  return () => `${prefix}-${count += 1}`;
}

export function gameFixture({ filename = ':memory:', players = ['Ada'], idFactory } = {}) {
  const repository = new SQLiteGameRepository({ filename, idFactory });
  const ids = players.map((name) => repository.getOrCreatePlayer({ threadedUserId: `user-${name}`, displayName: name }).id);
  const stream = new SQLiteActivityStreamRepository({ database: repository.db });
  const clock = { now: new Date('2026-12-24T10:00:00.000Z') };
  return {
    repository,
    ids,
    playerId: ids[0],
    stream,
    clock,
    now: () => new Date(clock.now),
    advance: (seconds) => { clock.now = new Date(clock.now.getTime() + seconds * 1000); },
    gold: (id = ids[0]) => repository.getPlayer(id).threadDust,
    receipts: () => stream.listRecent({ limit: 200 }),
    giveItem(slot, playerId = ids[0], seed = 'item') {
      const generator = new ItemGenerator({ rng: seededRandom(`${seed}:${slot}`) });
      return repository.addItem(playerId, generator.generateReward({ source: 'hunt', ...itemRewardProfileForArea(1), slot }));
    },
    close: () => repository.close(),
  };
}

/** Serves installed routes; `as(playerId)` picks who is signed in. */
export async function httpFixture(install, options = {}) {
  const game = gameFixture(options);
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    const playerId = request.get('X-Test-Player');
    request.session = playerId ? { threaded: { playerId } } : {};
    next();
  });
  const messages = [];
  app.locals.realtimeHub = { broadcast: (message, target) => messages.push({ ...message, ...target }) };
  install(app, game);
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const call = async (path, init) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, init);
    return { status: response.status, body: await response.json() };
  };
  return {
    ...game,
    messages,
    get: (path, playerId = game.playerId) => call(path, { headers: playerId ? { 'X-Test-Player': playerId } : {} }),
    post: (path, body, { playerId = game.playerId, idempotencyKey = key() } = {}) => call(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Test-Player': playerId, ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      body: JSON.stringify(body),
    }),
    close: () => new Promise((resolve) => server.close(() => { game.close(); resolve(); })),
  };
}
