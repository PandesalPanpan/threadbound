import assert from 'node:assert/strict';
import test from 'node:test';
import { HuntService } from '../src/application/HuntService.js';
import { GameService } from '../src/application/GameService.js';
import { VisitService } from '../src/application/VisitService.js';
import { areaTraining } from '../src/content/AreaContentCatalog.js';
import { trainingExperience, trainingShare } from '../src/domain/AreaTrainingPolicy.js';
import { nextFirstStep } from '../src/domain/FirstStepsPolicy.js';
import { experienceForLevel, levelForExperience } from '../src/domain/LevelProgressionPolicy.js';
import { easeForNewcomer, refillsHealth } from '../src/domain/NewcomerPolicy.js';
import { summarizeVisits } from '../src/domain/VisitSummaryPolicy.js';
import { SQLitePlayerProgressionRepository } from '../src/infrastructure/SQLitePlayerProgressionRepository.js';
import { SQLiteVisitRepository } from '../src/infrastructure/SQLiteVisitRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';
import { seededRandom } from '../src/domain/SeededRandom.js';

function game(level = 1, { strong = false } = {}) {
  let ids = 0;
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => `new-${ids += 1}` });
  const { id: playerId } = repository.getOrCreatePlayer({ threadedUserId: 'new', displayName: 'New' });
  const progression = new SQLitePlayerProgressionRepository({ database: repository.db });
  if (level > 1) progression.grantExperienceInTransaction(playerId, experienceForLevel(level));
  if (strong) repository.db.prepare('UPDATE players SET base_attack = 60, max_health = 900, current_health = 900 WHERE id = ?').run(playerId);
  const events = [];
  const service = new HuntService({ repository, eventBus: { publish: (event) => events.push(event) }, rng: seededRandom('newcomer'), huntCooldownSeconds: 0 });
  return { repository, playerId, progression, events, service, xp: () => progression.get(playerId).experience };
}

test('an Area teaches fully up to its top level, then less, and Auto-Hunt nothing at all', () => {
  const share = (level, auto = false) => trainingShare({ level, auto, ...areaTraining(1) });
  assert.deepEqual([1, 6, 7, 8, 9, 30].map((level) => share(level)), [1, 1, 0.5, 0.25, 0.1, 0.1]);
  assert.deepEqual([1, 6, 7, 30].map((level) => share(level, true)), [1, 1, 0, 0]);
  assert.equal(trainingShare({ level: 90, auto: true, ...areaTraining(4) }), 1, 'the last Area never runs dry');
  assert.deepEqual([trainingExperience(12, 0.1), trainingExperience(3, 0.1), trainingExperience(12, 0), trainingExperience(0, 0.5)], [1, 1, 0, 0]);
});

test('a Hero above the Area earns little XP by hand and none from Auto-Hunt, but still finds Gold', () => {
  const { service, playerId, xp, events } = game(7, { strong: true });
  const before = xp();
  const manual = service.hunt(playerId);
  assert.equal(manual.victory, true);
  assert.ok(manual.experience > 0 && manual.experience <= 9, `half of an Area 1 reward, got ${manual.experience}`);
  assert.equal(xp(), before + manual.experience);
  assert.equal(events.find((event) => event.type === 'HuntResolved').outgrown, true);

  let gold = 0;
  for (let index = 0; index < 12; index += 1) {
    const auto = service.hunt(playerId, { rewardShare: 0.5 });
    assert.equal(auto.experience, 0);
    gold += auto.gold;
  }
  assert.ok(gold > 0);
  assert.equal(xp(), before + manual.experience);
});

test('Auto-Hunt alone can never take a Hero past the level the Area is made for', () => {
  const { service, playerId, xp } = game(6, { strong: true });
  for (let index = 0; index < 160; index += 1) service.hunt(playerId, { rewardShare: 0.5 });
  assert.equal(levelForExperience(xp()), 7, 'the last XP earned at level 6 may tip into level 7, and no further');
});

test('new Heroes meet softer monsters, and their first level-ups fill the HP bar', () => {
  assert.equal(easeForNewcomer({ attack: 4 }, 1).attack, 3);
  assert.equal(easeForNewcomer({ attack: 1 }, 1).attack, 1);
  assert.equal(easeForNewcomer({ attack: 4 }, 3).attack, 4);
  assert.deepEqual([[1, 2], [2, 3], [3, 4], [2, 2]].map(([before, after]) => refillsHealth(before, after)), [true, true, false, false]);

  const { service, playerId, repository } = game();
  let result;
  for (let index = 0; index < 8 && !result?.levelsGained; index += 1) result = service.hunt(playerId);
  assert.equal(result.character.level, 2);
  const player = repository.getPlayer(playerId);
  assert.equal(player.currentHealth, player.maxHealth);
  assert.equal(result.character.currentHealth, player.maxHealth, 'the answer shows the same HP');
});

test('the next step follows what the player did, and ends in the first Dungeon', () => {
  const start = { hunts: 0, level: 1, teamSize: 1, wearing: false, canWear: false, tookQuest: false, dungeonsEntered: 0 };
  const walk = [{}, { hunts: 1 }, { teamSize: 2, canWear: true }, { wearing: true }, { tookQuest: true }, { level: 3 }, { dungeonsEntered: 1 }];
  let now = start;
  assert.deepEqual(walk.map((change) => nextFirstStep(now = { ...now, ...change })?.id || null), ['hunt', 'hire', 'wear', 'quest', 'level', 'dungeon', null]);

  const { repository, playerId, service } = game();
  const dashboard = () => new GameService({ repository, eventBus: { publish() {} } }).dashboard(playerId).nextStep?.id;
  assert.equal(dashboard(), 'hunt');
  service.hunt(playerId);
  repository.db.prepare('INSERT INTO player_leaderboard_activity (player_id, hunt_count, adventure_count) VALUES (?, 1, 0) ON CONFLICT(player_id) DO UPDATE SET hunt_count = 1').run(playerId);
  assert.equal(dashboard(), 'hire');
});

test('each day a player is here is noted once, and the summary tells who came back', () => {
  const { repository, playerId } = game();
  let at = new Date('2026-03-01T10:00:00Z');
  const service = new VisitService({ repository, now: () => at });
  const visits = new SQLiteVisitRepository({ database: repository.db });
  service.note(playerId);
  at = new Date('2026-03-01T10:01:00Z');
  service.note(playerId);
  assert.equal(visits.all()[0].lastAt, '2026-03-01T10:00:00.000Z', 'a tap a minute later writes nothing');
  at = new Date('2026-03-01T23:59:00Z');
  service.note(playerId);
  at = new Date('2026-03-02T00:01:00Z');
  service.note(playerId);
  assert.deepEqual(visits.all().map(({ day, lastAt }) => [day, lastAt]), [['2026-03-01', '2026-03-01T23:59:00.000Z'], ['2026-03-02', '2026-03-02T00:01:00.000Z']]);

  const seen = (id, ...days) => days.map((day) => ({ playerId: id, day }));
  const summary = summarizeVisits([...seen('a', '2026-03-01', '2026-03-02'), ...seen('b', '2026-03-01', '2026-03-05'), ...seen('c', '2026-03-01'), ...seen('d', '2026-03-10')], '2026-03-10');
  assert.deepEqual(summary, { players: 4, today: 1, lastSevenDays: 2, nextDay: { players: 3, came: 1 }, withinWeek: { players: 3, came: 2 } });
});
