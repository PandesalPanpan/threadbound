import test from 'node:test';
import assert from 'node:assert/strict';
import { GuildHallService } from '../src/application/GuildHallService.js';
import { SQLiteSimulatedAdventurerRepository } from '../src/infrastructure/SQLiteSimulatedAdventurerRepository.js';
import { rankLeaderboardEntries } from '../src/domain/LeaderboardRankingPolicy.js';
import { TownService } from '../src/application/TownService.js';
import { SQLiteActivityStreamRepository } from '../src/infrastructure/SQLiteActivityStreamRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { SQLitePlayerProgressionRepository } from '../src/infrastructure/SQLitePlayerProgressionRepository.js';

function entry(overrides = {}) {
  return {
    id: overrides.id || 'entry',
    name: overrides.name || 'Entry',
    level: overrides.level ?? 1,
    experience: overrides.experience ?? 0,
    highestUnlockedAreaNumber: overrides.highestUnlockedAreaNumber ?? 1,
    huntCount: overrides.huntCount ?? 0,
    achievements: overrides.achievements ?? [],
    equipment: overrides.equipment ?? {},
    stats: overrides.stats ?? { attack: 6, defense: 0, maxHp: 40, speed: 10 },
    ...overrides,
  };
}

test('leaderboard ranking uses canonical progression facts with deterministic tie breaks', () => {
  const ranked = rankLeaderboardEntries([
    entry({ id: 'a', name: 'Aster', level: 3, experience: 220, huntCount: 20, stats: { attack: 12, defense: 2, maxHp: 45, speed: 10 } }),
    entry({ id: 'b', name: 'Bram', level: 4, experience: 300, huntCount: 1 }),
    entry({ id: 'c', name: 'Cora', level: 3, experience: 220, huntCount: 20, stats: { attack: 15, defense: 2, maxHp: 45, speed: 10 } }),
  ]);

  assert.deepEqual(ranked.map((candidate) => candidate.id), ['b', 'c', 'a']);
  assert.deepEqual(ranked.map((candidate) => candidate.placement), [1, 2, 3]);
  assert.equal(ranked[1].power.attack, 15);
});

test('Guild Hall leaderboard combines humans and simulated adventurers from persisted authoritative state', () => {
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: (() => {
    let index = 0;
    return () => `human-${++index}`;
  })() });
  try {
    const streamRepository = new SQLiteActivityStreamRepository({ database: repository.db, idFactory: (() => {
      let index = 0;
      return () => `stream-${++index}`;
    })() });
    const first = repository.getOrCreatePlayer({ threadedUserId: 'human-one', displayName: 'Human One' });
    const second = repository.getOrCreatePlayer({ threadedUserId: 'human-two', displayName: 'Human Two' });
    const townService = new TownService({ repository });
    const progression = new SQLitePlayerProgressionRepository({ database: repository.db });
    progression.addExperience(first.id, 160);
    repository.unlockAchievement(first.id, { id: 'first-step', name: 'First Step', description: 'Started adventuring.' });

    for (let index = 0; index < 3; index += 1) {
      streamRepository.append({
        kind: 'system',
        eventType: 'HuntResolved',
        actorPlayerId: first.id,
        actorName: first.displayName,
        body: 'Hunt resolved.',
      });
    }
    streamRepository.append({
      kind: 'system',
      eventType: 'AdventureResolved',
      actorPlayerId: second.id,
      actorName: second.displayName,
      body: 'Adventure resolved.',
    });

    const town = townService.get(first.id, 'area-1-town');
    const leaderboard = town.guildHall.leaderboard;
    assert.equal(leaderboard.length, 5);
    assert.deepEqual(leaderboard.map((candidate) => candidate.placement), [1, 2, 3, 4, 5]);

    const firstRow = leaderboard.find((candidate) => candidate.id === first.id);
    assert.equal(firstRow.kind, 'human');
    assert.equal(firstRow.huntCount, 3);
    assert.equal(firstRow.adventureCount, 0);
    assert.equal(firstRow.achievementCount, 1);
    assert.deepEqual(firstRow.duelRecord, { wins: 0, losses: 0, draws: 0, total: 0 }, 'M8-06 projects an authoritative zero record before the first human Duel');

    const rook = leaderboard.find((candidate) => candidate.id === 'guild-rook');
    assert.equal(rook.kind, 'simulated');
    assert.equal(rook.strongRival, true);
    assert.ok(rook.power.equippedCount > 0);
    assert.deepEqual(rook.duelRecord, { wins: 0, losses: 0, draws: 0, total: 0 }, 'M8-06 projects the authoritative zero record before the first simulated Duel');
    assert.equal(leaderboard[0].id, 'guild-rook', 'the intentionally strong veteran should lead the foundation standings');
  } finally {
    repository.close();
  }
});

test('a crowded leaderboard stays small and quick, and you always see yourself as you are now', () => {
  let index = 0;
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => `human-${String(++index).padStart(3, '0')}` });
  try {
    let at = Date.UTC(2026, 0, 1);
    const players = Array.from({ length: 80 }, (_, count) => repository.getOrCreatePlayer({ threadedUserId: `user-${count}`, displayName: `Player ${count}` }));
    const progression = new SQLitePlayerProgressionRepository({ database: repository.db });
    for (const player of players.slice(0, 70)) progression.addExperience(player.id, 160);
    const guildHall = new GuildHallService({ repository: new SQLiteSimulatedAdventurerRepository({ database: repository.db }), gameRepository: repository, nowFactory: () => new Date(at), keepRowsMs: 10_000 });
    const board = (viewer) => guildHall.browse('area-1-town', viewer.id).leaderboard;
    const [me, friend, last] = [players[0], players[1], players.at(-1)];

    const seen = board(last);
    assert.equal(seen.filter((entry) => entry.placement > 50 && !entry.isSimulated).length, 1);
    assert.ok(seen.find((entry) => entry.id === last.id).placement > 70, 'the real place, not the last one shown');
    assert.equal(seen.filter((entry) => entry.isSimulated).length, 3, 'every rival can be found for a Duel');

    let built = 0;
    const getPlayer = repository.getPlayer.bind(repository);
    repository.getPlayer = (id) => { built += 1; return getPlayer(id); };
    progression.addExperience(me.id, 5000);
    progression.addExperience(friend.id, 9000);
    const level = (entries, player) => entries.find((entry) => entry.id === player.id).level;
    const mine = board(me);
    assert.ok(level(mine, me) > level(seen, me), 'my own new level shows at once');
    assert.equal(level(mine, friend), level(seen, friend), 'somebody else may be a few seconds old');
    assert.ok(built <= 2, `only my own row was built again, not ${built}`);
    at += 10_000;
    assert.ok(level(board(me), friend) > level(mine, friend));
  } finally {
    repository.db.close();
  }
});
