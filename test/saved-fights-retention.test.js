import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { HuntService } from '../src/application/HuntService.js';
import { ShopService } from '../src/application/ShopService.js';
import { SQLiteAreaRepository } from '../src/infrastructure/SQLiteAreaRepository.js';
import { SQLiteEquipmentRepository } from '../src/infrastructure/SQLiteEquipmentRepository.js';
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

test('a lone healer whose fight lasts the full minute still gets their Hunt', () => {
  let next = 0;
  let minute = 0;
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => `healer-${next += 1}` });
  const { id } = repository.getOrCreatePlayer({ threadedUserId: 'healer', displayName: 'Healer' });
  const areas = new SQLiteAreaRepository({ database: repository.db });
  areas.save(id, { currentAreaNumber: 2, highestUnlockedAreaNumber: 2 });
  repository.addThreadDust(id, 50);
  new ShopService({ repository, eventBus: { publish() {} } }).purchase(id, 'copper-sparkstaff');
  const staff = repository.listItems(id).find((item) => item.combatProfileCode === 'healer');
  new SQLiteEquipmentRepository({ database: repository.db }).equip(id, staff.id);
  const hunts = new HuntService({ repository, eventBus: { publish() {} }, huntCooldownSeconds: 0, now: () => new Date(Date.UTC(2026, 0, 1, 0, minute)), rng: () => 0.5 });
  let shortened = 0;
  for (; minute < 60 && !shortened; minute += 1) {
    repository.db.prepare('UPDATE players SET base_attack = 8, max_health = 60, current_health = 60 WHERE id = ?').run(id);
    const hunt = hunts.hunt(id);
    const saved = repository.getCombatResult(`hunt:${id}:${at(minute)}`).result;
    assert.deepEqual(saved.battleReplay, hunt.battleReplay);
    if (JSON.stringify(hunt).length > 1_000_000) { shortened += 1; assert.equal(saved.battle, null); } else assert.deepEqual(saved, JSON.parse(JSON.stringify(hunt)));
  }
  assert.equal(shortened, 1, 'one of these fights was too long to be saved whole');
  repository.close();
});
