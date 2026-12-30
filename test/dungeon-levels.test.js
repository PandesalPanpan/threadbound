import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hero, levelLineups, mate, summarize } from '../scripts/simulate-dungeon-runs.mjs';
import { DungeonRunService } from '../src/application/DungeonRunService.js';
import { GameService } from '../src/application/GameService.js';
import { PartyService } from '../src/application/PartyService.js';
import { SimpleDungeonService } from '../src/application/SimpleDungeonService.js';
import { runDungeon, RUN_DUNGEONS } from '../src/content/RunDungeonCatalog.js';
import { RUN_ROOM_EVENTS } from '../src/content/RunRoomEventCatalog.js';
import { levelRules, MAX_DUNGEON_LEVEL, projectDungeonLevels, rarityWeightsFrom } from '../src/domain/DungeonLevelPolicy.js';
import { generateDungeonMap } from '../src/domain/DungeonMapPolicy.js';
import { chooseEventOption, continueRun, createRun, drinkPotion, enemiesAt, resolveFight, restHealing, restTeam } from '../src/domain/DungeonRunPolicy.js';
import { rarityTier } from '../src/domain/ItemRarityPolicy.js';
import { RUN_CARDS } from '../src/domain/RunCardCatalog.js';
import { assignRoomEvents, roomEventOptions } from '../src/domain/RunRoomEventPolicy.js';
import { SQLiteDungeonLevelRepository } from '../src/infrastructure/SQLiteDungeonLevelRepository.js';
import { guessRunCommand } from '../frontend/src/shell/optimistic.js';
import { fixedIds, gameFixture, key } from './team-fixture.js';

const HOLLOW = 'frayed-hollow';
const content = runDungeon(HOLLOW);
const code = (expected) => (error) => error.code === expected || assert.fail(`${error.code}: ${error.message}`);

function levelFixture({ players = ['Ada'], strong = true, ...options } = {}) {
  const game = gameFixture({ players, ...options });
  const runs = new DungeonRunService({ repository: game.repository, now: game.now, seedFactory: () => 'level-seed' });
  const parties = new PartyService({ repository: game.repository });
  const f = {
    ...game, runs, parties,
    buff: (attack, health = 4000) => game.repository.db.prepare('UPDATE players SET base_attack = ?, max_health = ?, current_health = ?').run(attack, health, health),
    start: (level, dungeonId = HOLLOW) => runs.start(game.playerId, { dungeonId, ...(level ? { level } : {}) }, key()).view,
    do: (command, run, body = {}, playerId = game.playerId) => runs[command](playerId, run.id, { version: run.version, ...body }, key()).view,
    levels: (playerId = game.playerId, dungeonId = HOLLOW) => runs.preview(playerId, dungeonId).dungeon.levels,
    party() {
      const { joinCode } = parties.createParty(game.ids[0]);
      parties.joinParty(game.ids[1], joinCode);
      parties.setReady(game.ids[1], true);
    },
    jump(run, change) {
      const saved = runs.runs.getForPlayer(run.id, game.playerId);
      change(saved.state);
      game.repository.db.prepare('UPDATE branching_runs SET state_json = ? WHERE id = ?').run(JSON.stringify(saved.state), run.id);
      return runs.get(game.playerId, run.id).run;
    },
    /** Walks straight to the boss and fights it. */
    boss(run) {
      const near = f.jump(run, (state) => {
        const boss = state.map.nodes.find((node) => node.type === 'boss');
        state.currentNodeId = state.map.nodes.find((node) => node.next.includes(boss.id)).id;
      });
      let room = f.do('move', near, { nodeId: near.map.nodes.find((node) => node.type === 'boss').id });
      if (game.ids.length > 1) for (const id of game.ids) room = f.do('ready', room, { ready: true }, id);
      return f.runs.fight(game.playerId, room.id, { version: room.version }, key());
    },
  };
  if (strong) f.buff(900);
  return f;
}

test('beating a level opens the next one, up to the last, and only a new best counts', () => {
  const f = levelFixture();
  assert.deepEqual(f.levels().map(({ open, beaten }) => [open, beaten]), [[true, false], ...Array(4).fill([false, false])]);
  assert.throws(() => f.start(2), code('level_locked'));
  for (const level of [0, 6, 1.5, '2', null]) assert.throws(() => f.runs.start(f.playerId, { dungeonId: HOLLOW, level }, key()), code('invalid_level'));
  for (let level = 1; level <= MAX_DUNGEON_LEVEL; level += 1) {
    const run = f.start(level);
    assert.equal(run.level, level);
    const { view, entry } = f.boss(run);
    assert.equal(view.status, 'won');
    assert.equal(view.openedLevel, level < MAX_DUNGEON_LEVEL ? level + 1 : null);
    assert.equal(/Level \d is open/.test(entry.body), level < MAX_DUNGEON_LEVEL, entry.body);
    assert.equal(f.levels().filter((shown) => shown.beaten).length, level);
  }
  const again = f.boss(f.start(2));
  assert.equal(again.view.openedLevel, null);
  assert.doesNotMatch(again.entry.body, /is open/);
  assert.equal(f.levels().filter((shown) => shown.beaten).length, 5, 'an easier win takes nothing back');
  const dashboard = new GameService({ repository: f.repository, eventBus: { publish() {}, subscribe() {} } }).dashboard(f.playerId);
  assert.equal(dashboard.dungeons.find((dungeon) => dungeon.id === HOLLOW).door.bestLevel, 5);
  f.close();
});

test('leaving or losing opens nothing', () => {
  const f = levelFixture();
  f.do('leave', f.start());
  f.buff(1, 3);
  assert.equal(f.boss(f.start()).view.status, 'lost');
  assert.equal(f.levels()[1].open, false);
  f.close();
});

test('the leader picks from their own levels, and a friend who comes along opens the next one too', () => {
  const f = levelFixture({ players: ['Ada', 'Ben'] });
  const [ada, ben] = f.ids;
  f.repository.withTransaction(() => f.runs.levels.recordInTransaction(ada, HOLLOW, 2));
  f.party();
  assert.equal(f.levels(ben).filter((level) => level.open).length, 3, 'Ben sees what Ada may pick');
  const { view } = f.boss(f.start(3));
  assert.equal(view.openedLevel, 4);
  assert.equal(f.runs.get(ben, view.id).run.openedLevel, 4);
  assert.deepEqual([ada, ben].map((id) => f.runs.levels.best(id, HOLLOW)), [3, 3]);
  f.close();
});

test('level 1 still opens the next Area, and harder levels leave its boss alone', () => {
  const f = levelFixture({ players: ['Ada', 'Ben'] });
  const listeners = [];
  const eventBus = { publish: (event) => { for (const listen of listeners) listen(event); }, subscribe: (listen) => listeners.push(listen) };
  new SimpleDungeonService({ repository: f.repository, eventBus });
  f.party();
  const play = (level, attack, health) => {
    f.buff(attack, health);
    f.parties.setReady(f.ids[1], true);
    const outcome = f.boss(f.start(level, 'brightbell-trial'));
    for (const event of outcome.events) eventBus.publish(event);
    return outcome.view;
  };
  const rage = () => f.runs.preview(f.playerId, 'brightbell-trial').dungeon.bossRage;
  const first = play(1, 900, 4000);
  assert.deepEqual([first.openedArea?.number, first.openedLevel], [2, 2]);
  assert.equal(play(2, 1, 3).status, 'lost');
  assert.equal(rage(), 0, 'losing at level 2 never makes level 1 harder for others');
  assert.equal(play(1, 1, 3).status, 'lost');
  assert.equal(rage(), 10);
  const golem = (view) => view.map.nodes.find((node) => node.type === 'boss').threat.find((enemy) => enemy.id === 'parade-golem').maxHp;
  assert.equal(golem(play(2, 900, 4000)), Math.round(150 * 1.28 * (1 + runDungeon('brightbell-trial').levelStrength[0] / 100)), 'its rage stays at level 1');
  assert.equal(rage(), 10);
  f.close();
});

test('whoever beat a Dungeon before levels existed starts with level 2 open', () => {
  const f = levelFixture({ players: ['Ada', 'Ben'] });
  f.party();
  f.boss(f.start());
  f.repository.db.exec('DROP TABLE player_dungeon_levels');
  const levels = new SQLiteDungeonLevelRepository({ database: f.repository.db });
  assert.deepEqual(f.ids.map((id) => levels.all(id)), [{ [HOLLOW]: 1 }, { [HOLLOW]: 1 }]);
  f.repository.db.exec('DELETE FROM player_dungeon_levels');
  assert.deepEqual(new SQLiteDungeonLevelRepository({ database: f.repository.db }).all(f.playerId), {}, 'the old runs are read only once');
  f.close();
});

test('a run started before the update plays on to its end', () => {
  const f = levelFixture({ idFactory: fixedIds('old') });
  const before = JSON.parse(readFileSync(new URL('./fixtures/run-before-levels.json', import.meta.url), 'utf8'));
  const run = f.start();
  assert.equal(before.players[0].playerId, f.playerId);
  assert.equal(before.level, undefined);
  let now = f.jump(run, (state) => {
    for (const name of Object.keys(state)) delete state[name];
    // The teammate it was saved with was never hired here.
    Object.assign(state, before, { id: run.id, team: before.team.filter((fighter) => fighter.kind === 'hero').map((fighter) => ({ ...fighter, attack: 200 })) });
  });
  assert.equal(now.level, 1);
  const seen = new Set();
  while (now.status === 'active') {
    seen.add(now.phase);
    if (now.phase === 'map') now = f.do('move', now, { nodeId: now.map.nodes.find((node) => node.state === 'open').id });
    else if (now.phase === 'prepare') now = f.do('fight', now);
    else if (now.phase === 'card') now = f.do('card', now, { cardId: now.cardChoices[0].id });
    else now = f.do('continue', now);
  }
  assert.deepEqual([...seen].sort(), ['card', 'map', 'prepare', 'rest', 'shop']);
  assert.equal(now.status, 'won');
  assert.equal(now.openedLevel, 2);
  f.close();
});

const team = (change = {}) => [hero(), mate('tower-guard')].map((fighter) => ({ ...fighter, ...change }));
const solo = [{ playerId: 'sim', name: 'Ada' }];
const newRun = ({ level = 1, seed = 'levels', players = solo, fighters = team(), of = content } = {}) => createRun({ id: 'run', seed, content: of, players, team: fighters, level });
const at = (state, type, phase = type) => ({ ...structuredClone(state), currentNodeId: state.map.nodes.find((node) => node.type === type).id, phase });

test('each level keeps every twist below it and adds the one its entrance names', () => {
  for (const dungeon of RUN_DUNGEONS) {
    const shown = projectDungeonLevels(dungeon, 1);
    assert.deepEqual(shown.map(({ level, open, beaten }) => [level, open, beaten]), [[1, true, true], [2, true, false], [3, false, false], [4, false, false], [5, false, false]]);
    assert.equal(new Set(shown.map((level) => level.twist)).size, MAX_DUNGEON_LEVEL);
    assert.ok(dungeon.levelStrength.every((percent, index) => percent > (dungeon.levelStrength[index - 1] || 0)), dungeon.id);
    const boss = (level) => { const run = newRun({ level, of: dungeon }); return enemiesAt(run, run.map.nodes.find((node) => node.type === 'boss').id, dungeon); };
    assert.equal(boss(3).length, dungeon.groups.boss[0].enemyIds.length);
    for (const level of [4, 5]) {
      assert.equal(boss(level).length, boss(3).length + 1);
      assert.ok(shown[3].twist.startsWith(boss(level).at(-1).name), shown[3].twist);
      assert.equal(boss(level).at(-1).combatProfileCode, 'healer');
    }
    assert.ok(boss(2)[0].maxHp > boss(1)[0].maxHp && boss(2)[0].attack > boss(1)[0].attack);
    assert.deepEqual([boss(1)[0].mana, boss(2)[0].mana, boss(3)[0].mana, boss(5)[0].mana], [undefined, undefined, 100, 100]);
  }
  for (let index = 0; index < 60; index += 1) {
    const elites = (moreElites) => generateDungeonMap({ seed: `elites-${index}`, groups: content.groups, moreElites }).nodes.filter((node) => node.type === 'elite').length;
    assert.ok(elites(false) === 2 && elites(true) >= 5);
  }
  assert.deepEqual([1, 4, 5].map((level) => restHealing({ level })), [{ rest: 50, meal: 30 }, { rest: 50, meal: 30 }, { rest: 25, meal: 15 }]);
  const hurt = at(newRun({ level: 5, fighters: team({ hp: 10 }) }), 'rest');
  assert.equal(restTeam(hurt, 'sim', 'heal').state.team[0].hp, 10 + Math.floor(hurt.team[0].maxHp / 4));
  assert.equal(drinkPotion(hurt, 'sim', 'sim', { heal: 16 }).healed, 8);
});

test('harder levels pay what the entrance says: more Gold, more XP, rarer items', () => {
  const win = (level) => {
    const asked = [];
    const result = resolveFight(at(newRun({ level, fighters: team({ attack: 200, defense: 100 }) }), 'boss', 'prepare'), 'sim', { content, battleId: 'b', createItem: ({ minimumRarity }) => { asked.push(minimumRarity); return { id: `i${asked.length}` }; } });
    return { asked, ...result.state.lastBattle.rewards };
  };
  const [first, , , fourth, last] = [1, 2, 3, 4, 5].map(win);
  assert.deepEqual([first.gold, first.experience, last.gold, last.experience], [40, 80, 120, 240]);
  assert.deepEqual([first.asked, win(2).asked, fourth.asked, last.asked], [[null], ['rare'], ['epic', 'rare'], ['epic', 'epic']]);
  assert.deepEqual(rarityWeightsFrom({ common: 0.6, rare: 0.1, epic: 0.02 }, 'rare'), { rare: 0.1, epic: 0.02, legendary: 0, mythic: 0 });
  const f = levelFixture();
  f.repository.withTransaction(() => f.runs.levels.recordInTransaction(f.playerId, HOLLOW, 4));
  const { view } = f.boss(f.start(5));
  assert.equal(view.loot.items.length, 2);
  assert.ok(view.loot.items.every((item) => rarityTier(item.rarity) >= rarityTier('epic')), 'even where the Area never drops one');
  f.close();
});

const inEvent = (eventId, change = {}, options = {}) => {
  for (let index = 0; ; index += 1) {
    const run = newRun({ seed: `event-${index}`, ...options });
    const stop = run.map.nodes.find((node) => node.eventId === eventId);
    if (stop) return { ...run, currentNodeId: stop.id, phase: 'event', ...change };
  }
};
const potions = [{ id: 'health-potion', name: 'Health Potion', heal: 16 }, { id: 'minor-health-potion', name: 'Minor Health Potion', heal: 8 }];
const optionsOf = (state, held = potions) => roomEventOptions(state, state.map.nodes.find((node) => node.id === state.currentNodeId), { content, potions: held });

test('every map has a "?" room, only where a Shop or rest could be, and its events never repeat', () => {
  const seen = new Set();
  for (let index = 0; index < 200; index += 1) {
    const map = assignRoomEvents(generateDungeonMap({ seed: `m${index}`, groups: content.groups }), { seed: `m${index}`, groups: content.groups });
    const events = map.nodes.filter((node) => node.type === 'event');
    assert.ok(events.length >= 1 && events.length <= 2);
    assert.equal(new Set(events.map((node) => node.eventId)).size, events.length);
    for (const node of events) { seen.add(node.eventId); assert.ok([3, 6].includes(node.row)); assert.equal(node.eventId === 'guarded-chest', Boolean(node.eventGroupId)); }
  }
  assert.equal(seen.size, RUN_ROOM_EVENTS.length);
});

test('every choice says all it does, and then does exactly that', () => {
  for (const { id: eventId, options } of RUN_ROOM_EVENTS) {
    for (const { id: optionId } of options) {
      const before = inEvent(eventId, { loot: { gold: 100, experience: 0, items: [] }, team: team().map((fighter) => ({ ...fighter, hp: Math.ceil(fighter.maxHp / 2) })) });
      const option = optionsOf(before).find((entry) => entry.id === optionId);
      assert.ok(option.effects.length && !option.blocked, `${eventId} ${optionId}`);
      const { state: after, text } = chooseEventOption(before, 'sim', optionId, { content, potions });
      const said = option.effects.map((effect) => effect.text).join('\n');
      if (option.changes.fight) {
        assert.equal(after.phase, 'prepare');
        assert.ok(enemiesAt(after, after.currentNodeId, content).length > 0);
        assert.equal(after.map.nodes.find((node) => node.id === after.currentNodeId).type, 'elite');
        continue;
      }
      assert.equal(after.phase, 'map');
      assert.equal(after.visited.at(-1), before.currentNodeId);
      assert.equal(after.lastEvent.text, text);
      const hp = after.team[0].hp - before.team[0].hp;
      const share = (percent) => Math.floor((before.team[0].maxHp * percent) / 100);
      assert.equal(hp, share(Number(/heals (\d+)% HP$/m.exec(said)?.[1] || 0)) - share(Number(/loses (\d+)% HP/.exec(said)?.[1] || 0)), said);
      const cost = Number(/−(\d+) Gold/.exec(said)?.[1] || 0);
      const [gain, chance] = [Number(/^\+(\d+) Gold/m.exec(said)?.[1] || 0), Number(/chance: \+(\d+) Gold/.exec(said)?.[1] || 0)];
      const gold = after.loot.gold - before.loot.gold;
      assert.ok(chance ? [-cost, chance - cost].includes(gold) : gold === gain - cost, `${said}: ${gold}`);
      assert.equal(after.cards.length, said.includes(': ') && option.changes.cardId ? 1 : 0);
      assert.equal(after.trainedAttack, Number(/\+(\d+) Attack for the rest/.exec(said)?.[1] || 0));
    }
  }
});

test('a choice never kills, never costs what you lack, and walking on is always free', () => {
  const dying = inEvent('blood-shrine', { team: team({ hp: 1 }) });
  assert.deepEqual(chooseEventOption(dying, 'sim', 'kneel', { content }).state.team.map((fighter) => fighter.hp), [1, 1]);
  const poor = inEvent('coin-well');
  assert.match(optionsOf(poor)[0].blocked, /^You need \d+ Gold found in this run$/);
  assert.equal(optionsOf(poor)[1].blocked, 'Everyone is at full HP');
  assert.throws(() => chooseEventOption(poor, 'sim', 'toss', { content }), code('option_blocked'));
  assert.throws(() => chooseEventOption(poor, 'sim', 'steal', { content }), code('invalid_choice'));
  assert.equal(optionsOf(inEvent('wounded-traveller'), [])[0].blocked, 'You have no potion to give');
  assert.equal(optionsOf(inEvent('blood-shrine', { cards: RUN_CARDS.map((card) => card.id) }))[0].blocked, 'You already have every card');
  for (const { id } of RUN_ROOM_EVENTS) {
    const before = inEvent(id);
    const after = continueRun(before, 'sim');
    assert.deepEqual([after.phase, after.team, after.loot, after.cards], ['map', before.team, before.loot, []]);
  }
  const pair = inEvent('old-camp', {}, { players: [...solo, { playerId: 'p2', name: 'Ben' }] });
  assert.throws(() => chooseEventOption(pair, 'p2', 'search', { content }), code('leader_only'));
});

test('the only luck is the well, and its odds are what the button says', () => {
  const rich = { loot: { gold: 100, experience: 0, items: [] } };
  let wins = 0;
  for (let index = 0; index < 400; index += 1) wins += Number(chooseEventOption({ ...inEvent('coin-well', rich), seed: `luck-${index}` }, 'sim', 'toss', { content }).state.loot.gold > 100);
  assert.ok(wins > 160 && wins < 240, `${wins} of 400`);
  assert.equal(RUN_ROOM_EVENTS.flatMap((event) => event.options).filter((option) => option.chance).length, 1);
});

test('the phone guesses every certain choice right, and never the well', () => {
  const f = levelFixture();
  f.buff(300, 400);
  f.repository.addConsumable(f.playerId, 'minor-health-potion', 2);
  const shown = ({ status, phase, currentNodeId, map, team: fighters, players, enemies, loot, cards, potions: held, potionsLeft, lastEvent }) => JSON.parse(JSON.stringify({
    status, phase, currentNodeId, players, potionsLeft, held, gold: loot.gold, cards: cards.map((card) => card.id), hp: fighters.map((fighter) => fighter.hp), lastEvent,
    map: map.nodes.map(({ id, type, state, threat, tiles }) => ({ id, type, state, threat, tiles })),
    enemies: enemies.map(({ id, name, maxHp, attack, position }) => ({ id, name, maxHp, attack, position })),
  }));
  for (const { id: eventId, options } of RUN_ROOM_EVENTS) {
    for (const { id: optionId } of [...options, { id: 'walk-on' }]) {
      let run = f.jump(f.start(), (state) => {
        const stop = state.map.nodes.find((node) => node.type === 'event');
        stop.eventId = eventId;
        if (eventId === 'guarded-chest') stop.eventGroupId = 'iron-husk';
        state.currentNodeId = state.map.nodes.find((node) => node.next.includes(stop.id)).id;
        state.visited = [state.currentNodeId];
        state.loot.gold = 60;
        state.team[0].hp = 100;
      });
      const step = (action, body) => {
        const guess = guessRunCommand(run, action, body, f.playerId);
        const answer = f.do(action, run, body);
        const luck = body?.optionId === 'toss';
        assert.equal(Boolean(guess), !luck, `${eventId} ${optionId}`);
        if (guess) assert.deepEqual(shown(guess(run)), shown(answer), `${eventId} ${action} ${optionId}`);
        run = answer;
      };
      step('move', { nodeId: run.map.nodes.find((node) => node.event?.id === eventId && node.state === 'open').id });
      assert.equal(run.phase, 'event');
      if (optionId === 'walk-on') {
        const rushed = { ...run, phase: 'map', guessed: true, map: { ...run.map, nodes: run.map.nodes.map((node) => (node.event ? { ...node, state: 'open' } : node)) } };
        const nodeId = rushed.map.nodes.find((node) => node.event).id;
        assert.equal(guessRunCommand(rushed, 'move', { nodeId }, f.playerId), null, 'an offer that may just have changed is not shown');
        assert.ok(guessRunCommand({ ...rushed, guessed: undefined }, 'move', { nodeId }, f.playerId));
      }
      if (optionId === 'walk-on') step('continue'); else step('event', { optionId });
      assert.ok(!JSON.stringify(run).includes('level-seed'));
      f.do('leave', run);
      f.repository.addConsumable(f.playerId, 'minor-health-potion', 1);
    }
  }
  f.close();
});

test('giving a potion away takes it from the Bag once', () => {
  const f = levelFixture();
  const count = () => f.repository.listConsumables(f.playerId).find((entry) => (entry.consumableId || entry.consumable_id) === 'minor-health-potion')?.quantity || 0;
  f.repository.addConsumable(f.playerId, 'minor-health-potion', 2);
  const had = count();
  const run = f.jump(f.start(), (state) => { const stop = state.map.nodes.find((node) => node.type === 'event'); stop.eventId = 'wounded-traveller'; state.currentNodeId = stop.id; state.phase = 'event'; });
  const request = key();
  f.runs.event(f.playerId, run.id, { version: run.version, optionId: 'sell' }, request);
  const { view } = f.runs.event(f.playerId, run.id, { version: run.version, optionId: 'sell' }, request);
  assert.equal(count(), had - 1);
  assert.equal(view.loot.gold, 24);
  assert.equal(view.potionsLeft, 3, 'a gift is not a drink');
  assert.match(f.receipts().at(-1).body, /Ada · Take their purse · −1 potion · \+24 Gold\./);
  f.close();
});

test('balance guard: level 2 is a fair fight for a well equipped team, and level 5 a hard one for the best', () => {
  const lineups = levelLineups(content);
  const wins = (name, level, runs) => summarize(lineups[name], runs, { content, level }).winPercent;
  const fair = wins('Well equipped', 2, 16);
  assert.ok(fair >= 25 && fair <= 85, `level 2: ${fair}%`);
  const hard = wins('Veteran', 5, 16);
  assert.ok(hard <= 70, `level 5: ${hard}%`);
  assert.ok(wins('Fitting', 3, 8) <= 25);
});
