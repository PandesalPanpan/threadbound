import test from 'node:test';
import assert from 'node:assert/strict';
import { ActivityStreamService } from '../src/application/ActivityStreamService.js';
import { DailyGoalService } from '../src/application/DailyGoalService.js';
import { DuelService } from '../src/application/DuelService.js';
import { DungeonRunService } from '../src/application/DungeonRunService.js';
import { EventBus } from '../src/application/EventBus.js';
import { GameService } from '../src/application/GameService.js';
import { HuntService } from '../src/application/HuntService.js';
import { PartyService } from '../src/application/PartyService.js';
import { QUEST_CATALOG } from '../src/content/QuestCatalog.js';
import { runDungeon } from '../src/content/RunDungeonCatalog.js';
import { DAILY_GOAL_RULES, advanceGoals, countsForGoals, drawDailyGoals, goalChest, goalsMet, projectGoals, weekOf } from '../src/domain/DailyGoalPolicy.js';
import { huntStreakChest } from '../src/domain/HuntStreakPolicy.js';
import { rosterDay } from '../src/domain/TeammateRosterPolicy.js';
import { gameFixture, key } from './team-fixture.js';

const kinds = (facts) => new Set(Array.from({ length: 200 }, (_, index) => drawDailyGoals({ playerId: `p${index}`, day: '2026-12-29', ...facts })).flat().map((goal) => goal.kind));

test('a day holds three goals, the same all day, and only what this player can do', () => {
  const draw = () => drawDailyGoals({ playerId: 'ada', day: '2026-12-29', level: 5 });
  assert.deepEqual(draw(), draw());
  assert.equal(draw().length, 3);
  assert.deepEqual(kinds({ level: 1 }), new Set(['hunts', 'monsters', 'duel', 'talk']));
  assert.deepEqual(kinds({ level: 3, hasSpareItem: true, carriesGold: true }), new Set(['hunts', 'monsters', 'dungeon-fights', 'duel', 'talk', 'gear', 'bank']));
  assert.ok(kinds({ level: 3, inParty: true }).has('party-fights'));
  assert.ok(!kinds({ level: 9 }).has('party-fights'));
  assert.equal(runDungeon('frayed-hollow').recommendedLevel, DAILY_GOAL_RULES.dungeonLevel);
});

test('a goal counts each thing once, and a fact told twice changes nothing', () => {
  const day = [{ kind: 'monsters', target: 2, keys: [] }, { kind: 'dungeon-fights', target: 2, keys: [] }, { kind: 'talk', target: 2, keys: [] }];
  const slime = { type: 'HuntResolved', playerId: 'ada', victory: true, enemyId: 'slime', resolvedAt: 't1' };
  const once = advanceGoals(day, slime);
  assert.deepEqual(once[0].keys, ['slime']);
  assert.equal(advanceGoals(once, slime), null);
  assert.equal(advanceGoals(day, { ...slime, victory: false }), null);
  const fight = { type: 'EnemyDefeated', playerId: 'ada', runId: 'run', battleId: 'b1', enemyId: 'bat', partySize: 1 };
  const won = advanceGoals(day, fight);
  assert.equal(advanceGoals(won, { ...fight, enemyId: 'bones' }), null, 'two enemies in one fight are one fight');
  assert.equal(advanceGoals(won, { ...fight, battleId: 'b2' })[1].keys.length, 2);
  assert.equal(countsForGoals({ type: 'HuntResolved' }), false);
  assert.equal(countsForGoals({ type: 'ItemGenerated', playerId: 'ada' }), false);
});

test('a party goal asks for the party while there is one, and becomes an ordinary goal when it is gone', () => {
  const goals = [{ kind: 'party-fights', target: 2, keys: [] }];
  const alone = { type: 'EnemyDefeated', playerId: 'ada', runId: 'run', battleId: 'b1', partySize: 1 };
  assert.equal(advanceGoals(goals, alone, { inParty: true }), null);
  assert.ok(advanceGoals(goals, { ...alone, partySize: 2 }, { inParty: true }));
  assert.ok(advanceGoals(goals, alone, { inParty: false }));
  assert.equal(projectGoals(goals, { inParty: true })[0].label, 'Win 2 Dungeon fights with your party');
  assert.equal(projectGoals(goals)[0].label, 'Win 2 Dungeon fights');
});

test('weeks start on Monday, and chests stay below what the Area already pays', () => {
  assert.deepEqual(['2026-12-28', '2026-12-29', '2027-01-03', '2027-01-04'].map(weekOf), ['2026-12-28', '2026-12-28', '2026-12-28', '2027-01-04']);
  for (const area of [1, 2, 3, 4]) {
    const quests = QUEST_CATALOG.filter((quest) => quest.areaNumber === area).map((quest) => quest.reward.gold);
    const average = quests.reduce((sum, gold) => sum + gold, 0) / quests.length;
    const daily = goalChest('daily', area).gold;
    assert.ok(Math.abs(daily / average - 0.5) < 0.1, `Area ${area} pays half a Quest a day`);
    assert.ok(Math.abs(goalChest('weekly', area).gold / average - 1) < 0.1);
    assert.ok(daily <= huntStreakChest(10, area).gold);
  }
  assert.equal(goalChest('daily', 9).gold, goalChest('daily', 4).gold);
});

function fixture(options) {
  const game = gameFixture(options);
  const { repository, now } = game;
  const eventBus = new EventBus();
  const events = [];
  eventBus.subscribe((event) => events.push(event));
  const goals = new DailyGoalService({ repository, eventBus, now });
  const dashboards = new GameService({ repository, eventBus, dailyGoalService: goals });
  let told = 0;
  const f = {
    ...game, eventBus, events, goals,
    view: (playerId = game.playerId) => dashboards.dashboard(playerId).dailyGoals,
    /** Does whatever is still open, the way the services would report it. */
    finishDay(playerId = game.playerId) {
      for (const goal of f.view(playerId).goals) {
        for (let step = goal.current; step < goal.target; step += 1) {
          told += 1;
          const facts = {
            hunts: { type: 'HuntResolved', victory: true, enemyId: 'slime', resolvedAt: `t${told}` },
            monsters: { type: 'HuntResolved', victory: true, enemyId: `kind-${told}`, resolvedAt: `t${told}` },
            'dungeon-fights': { type: 'EnemyDefeated', runId: 'run', battleId: `b${told}`, enemyId: 'bat', partySize: 1 },
            duel: { type: 'DuelResolved', duelId: `d${told}` },
            talk: { type: 'NpcInteracted', npcId: `n${told}` },
            gear: { type: 'ItemEquipped', itemId: `i${told}` },
            bank: { type: 'GoldDeposited', amount: 1 },
          };
          eventBus.publish({ ...facts[goal.kind], playerId });
        }
      }
    },
    nextDay: () => f.advance(24 * 60 * 60),
  };
  return f;
}

test('real Hunts move the goals, and the dashboard carries them', () => {
  const f = fixture();
  const hunts = new HuntService({ repository: f.repository, eventBus: f.eventBus, rng: () => 0.99, huntCooldownSeconds: 0, now: f.now });
  assert.equal(f.view().goals[0].current, 0);
  assert.equal(hunts.hunt(f.playerId).victory, true);
  assert.equal(f.view().goals[0].current, 1);
  f.close();
});

test('finishing the day earns one chest that pays once, however often it is tapped', () => {
  const f = fixture();
  assert.throws(() => f.goals.open(f.playerId, 'daily', rosterDay(f.now())), (error) => error.code === 'goal_chest_not_ready');
  f.finishDay();
  const { chests, done } = f.view();
  assert.equal(done, true);
  assert.deepEqual(chests.map((chest) => [chest.kind, chest.period, chest.gold]), [['daily', '2026-12-24', 10]]);

  const potions = f.repository.getConsumableQuantity(f.playerId, 'minor-health-potion');
  const first = f.goals.open(f.playerId, 'daily', '2026-12-24');
  const second = f.goals.open(f.playerId, 'daily', '2026-12-24');
  assert.deepEqual(second, first, 'a lost answer can be asked for again');
  assert.equal(f.gold(), 10);
  assert.equal(f.repository.getConsumableQuantity(f.playerId, 'minor-health-potion'), potions + 1);
  assert.deepEqual(f.view().chests, []);
  const opened = f.events.filter((event) => event.type === 'GoalChestOpened');
  assert.equal(opened.length, 1);
  const stream = new ActivityStreamService({ streamRepository: f.stream, gameRepository: f.repository });
  assert.equal(stream.recordDomainEvent(opened[0]).body, 'Ada opened a Daily Chest · +10 Gold · +1 Health Potion.');

  f.eventBus.publish({ type: 'HuntResolved', playerId: f.playerId, victory: true, enemyId: 'late', resolvedAt: 'late' });
  assert.deepEqual(f.view().chests, [], 'more play the same day earns no second chest');
  f.close();
});

test('a new day brings new goals, yesterday\'s chest waits, and progress starts over', () => {
  const f = fixture();
  f.finishDay();
  f.nextDay();
  const today = f.view();
  assert.equal(today.day, '2026-12-25');
  assert.equal(today.done, false);
  assert.ok(today.goals.every((goal) => goal.current === 0));
  assert.deepEqual(today.chests.map((chest) => chest.period), ['2026-12-24']);
  assert.equal(f.goals.open(f.playerId, 'daily', '2026-12-24').gold, 10);
  f.close();
});

test('any four days of a week open the weekly chest, with a day missed between them', () => {
  const f = fixture();
  f.clock.now = new Date('2026-12-28T10:00:00.000Z');
  for (const missed of [false, true, false, true, false]) {
    if (!missed) f.finishDay();
    f.nextDay();
  }
  assert.deepEqual(f.view().week, { days: 3, needed: 4 });
  assert.ok(f.view().chests.every((chest) => chest.kind === 'daily'));
  f.finishDay();
  const weekly = f.view().chests.find((chest) => chest.kind === 'weekly');
  assert.equal(weekly.period, '2026-12-28');
  const items = f.repository.listItems(f.playerId).length;
  const opened = f.goals.open(f.playerId, 'weekly', weekly.period);
  f.goals.open(f.playerId, 'weekly', weekly.period);
  assert.equal(opened.gold, 20);
  assert.ok(opened.item.name);
  assert.equal(f.repository.listItems(f.playerId).length, items + 1);
  f.nextDay();
  f.finishDay();
  f.nextDay();
  assert.deepEqual(f.view().week, { days: 0, needed: 4 });
  assert.equal(f.view().chests.filter((chest) => chest.kind === 'weekly').length, 0, 'a fifth day earns no second weekly chest');
  f.close();
});

test('the day keeps its Area even when a new one opens', () => {
  const f = fixture();
  const before = f.view();
  f.goals.areas.unlockInTransaction(f.playerId, 2);
  assert.deepEqual(f.view(), before);
  f.nextDay();
  assert.equal(f.view().reward.gold, 20);
  f.close();
});

test('two players in a party get a goal to fight together, and one won fight counts for both', () => {
  const f = fixture({ players: ['Ada', 'Ben'] });
  const [ada, ben] = f.ids;
  const parties = new PartyService({ repository: f.repository });
  const { joinCode } = parties.createParty(ada);
  parties.joinParty(ben, joinCode);
  parties.setReady(ben, true);
  for (const id of f.ids) f.repository.db.prepare('UPDATE players SET base_attack = 400, max_health = 400, current_health = 400 WHERE id = ?').run(id);
  assert.deepEqual(f.ids.map((id) => f.view(id).goals[1].label), ['Win 2 Dungeon fights with your party', 'Win 2 Dungeon fights with your party']);

  const runs = new DungeonRunService({ repository: f.repository, now: f.now, seedFactory: () => 'goal-seed' });
  const command = (name, body, playerId = ada) => {
    const outcome = runs[name](playerId, ...body, key());
    outcome.events.forEach((event) => f.eventBus.publish(event));
    return outcome.view.run || outcome.view;
  };
  let run = command('start', [{ dungeonId: 'frayed-hollow' }]);
  run = command('move', [run.id, { version: run.version, nodeId: run.map.nodes.find((node) => node.state === 'open' && node.type === 'fight').id }]);
  for (const playerId of f.ids) run = command('ready', [run.id, { version: run.version, ready: true }], playerId);
  run = command('fight', [run.id, { version: run.version }]);
  assert.equal(run.lastBattle.outcome, 'victory');
  assert.deepEqual(f.ids.map((id) => f.view(id).goals[1].current), [1, 1]);

  // Without the party the same goal is met alone.
  if (run.phase === 'card') run = command('card', [run.id, { version: run.version, cardId: null }]);
  command('leave', [run.id, { version: run.version }]);
  parties.leaveParty(ben);
  assert.equal(f.view(ada).goals[1].label, 'Win 2 Dungeon fights');
  assert.equal(f.view(ada).goals[1].current, 1);
  f.close();
});

test('a Duel between two players counts once for each of them', () => {
  const f = fixture({ players: ['Ada', 'Ben', 'Cal'] });
  const [ada, ben] = f.ids;
  const progress = () => f.ids.map((id) => f.view(id).goals.find((goal) => goal.label === 'Finish a Duel').current);
  assert.deepEqual(progress(), [0, 0, 0]);
  const duels = new DuelService({ repository: f.repository, eventBus: { publish() {} }, now: f.now });
  const event = duels.fightPlayers(ada, ben, 'goal-duel');
  f.eventBus.publish(event);
  f.eventBus.publish(event);
  assert.deepEqual(progress(), [1, 1, 0]);
  f.close();
});
