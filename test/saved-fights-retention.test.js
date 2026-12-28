import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SAVED_FIGHTS_PER_PLAYER, SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

const at = (minute) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
const ids = (repository, playerId) => repository.db.prepare('SELECT battle_id FROM combat_results WHERE player_id = ? ORDER BY created_at, rowid').all(playerId).map((row) => row.battle_id);

test('each player keeps only the latest saved fights, and one player never pushes out another', () => {
  let next = 0;
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => `player-${next += 1}` });
  const [busy, quiet] = ['busy', 'quiet'].map((name) => repository.getOrCreatePlayer({ threadedUserId: name, displayName: name }).id);
  const save = (playerId, fight) => repository.recordCombatResultInTransaction({ battleId: `hunt:${playerId}:${fight}`, activity: fight % 2 ? 'hunt' : 'adventure', playerId, result: { fight }, createdAt: at(fight) });
  save(quiet, 0);
  for (let fight = 0; fight < SAVED_FIGHTS_PER_PLAYER + 3; fight += 1) save(busy, fight);

  assert.equal(ids(repository, busy).length, SAVED_FIGHTS_PER_PLAYER);
  assert.equal(repository.getCombatResult(`hunt:${busy}:2`), null);
  assert.deepEqual(repository.getCombatResult(`hunt:${busy}:3`).result, { fight: 3 });
  assert.equal(save(busy, SAVED_FIGHTS_PER_PLAYER + 2).replayed, true);
  assert.deepEqual(ids(repository, quiet), [`hunt:${quiet}:0`]);
  repository.close();
});

test('opening an older save trims it to the latest fights and changes nothing else', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'threadbound-fights-'));
  const filename = path.join(directory, 'save.sqlite');
  try {
    let next = 0;
    const open = () => new SQLiteGameRepository({ filename, idFactory: () => `player-${next += 1}` });
    const older = open();
    const players = ['one', 'two'].map((name) => older.getOrCreatePlayer({ threadedUserId: name, displayName: name }));
    const insert = older.db.prepare("INSERT INTO combat_results VALUES (?, 'hunt', ?, '{}', ?)");
    for (let fight = 0; fight < 70; fight += 1) insert.run(`one:${fight}`, players[0].id, at(fight));
    for (let fight = 0; fight < 5; fight += 1) insert.run(`two:${fight}`, players[1].id, at(fight));
    older.close();

    const reopened = open();
    assert.deepEqual(ids(reopened, players[0].id), Array.from({ length: SAVED_FIGHTS_PER_PLAYER }, (_, index) => `one:${index + 20}`));
    assert.equal(ids(reopened, players[1].id).length, 5);
    // `healthRecoveredAt` is the moment of reading.
    const stable = ({ healthRecoveredAt, ...player }) => player;
    assert.deepEqual(stable(reopened.getPlayer(players[0].id)), stable(players[0]));
    reopened.close();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
