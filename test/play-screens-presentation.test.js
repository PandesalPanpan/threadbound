import test from 'node:test';
import assert from 'node:assert/strict';
import { bagForSlot, canFight, compareItems, groupThreat, itemSummary, layoutMap, placeFighter, placementsFor, questStory, riskLines, runEnding, runStage, sameRoom, survivesDeath, timeUntil, traitProgress } from '../frontend/src/screens/presentation.js';
import { parseRoute, routeSearch } from '../frontend/src/screens/playRoute.js';
import { explainFailure, runCommand, runFrom, teamFrom } from '../frontend/src/api/play.js';
import { createPlayServer, sampleTeam } from './fixtures/play-contract.js';

test('addresses open the right screen and unknown views go Home', () => {
  assert.deepEqual(parseRoute('?view=town&place=shop'), { view: 'town', place: 'shop', id: null });
  assert.deepEqual(parseRoute('?view=nowhere'), { view: 'home', place: null, id: null });
  assert.equal(routeSearch({ view: 'fight', id: 'a b' }), '?view=fight&id=a+b');
  assert.equal(routeSearch({ view: 'home' }), '');
});

test('comparison shows better, worse, and unchanged stats against what is worn', () => {
  const rows = compareItems({ attackBonus: 3, speedBonus: 1 }, { attackBonus: 1, defenseBonus: 2, speedBonus: 1 });
  assert.deepEqual(rows.map((row) => [row.label, row.text, row.tone]), [['Attack', '+2', 'up'], ['Defense', '−2', 'down'], ['Speed', 'same', 'same']]);
  assert.deepEqual(compareItems({ critChanceBonus: 0.015 }, null).map((row) => row.text), ['+1.5%']);
});

test('the bag offers only the right slot, best first, without the worn item', () => {
  const worn = { id: 'worn', slot: 'weapon', attackBonus: 2 };
  const bag = [worn, { id: 'weak', slot: 'weapon', attackBonus: 1 }, { id: 'hat', slot: 'helmet' }, { id: 'strong', slot: 'weapon', attackBonus: 5 }];
  assert.deepEqual(bagForSlot(bag, 'weapon', worn).map((item) => item.id), ['strong', 'weak']);
  assert.equal(itemSummary({ slot: 'weapon', combatLoadout: { role: 'Ranged' } }), 'Ranged weapon');
});

test('placing a fighter stays on your rows, swaps with a friend, and never mutates', () => {
  const team = sampleTeam();
  assert.equal(placeFighter(team, 'player-1', 3, 4), null);
  const swapped = placeFighter(team, 'player-1', 4, 7);
  assert.deepEqual(swapped.map((fighter) => fighter.position), [{ x: 4, y: 7 }, { x: 3, y: 5 }, { x: 2, y: 7 }]);
  assert.deepEqual(team[0].position, { x: 3, y: 5 });
  assert.deepEqual(Object.keys(placementsFor([...team, { ...team[0], id: 'other', ownerPlayerId: 'player-2' }], 'player-1')), ['player-1', 'mate-orla', 'mate-tomas']);
});

test('trait marks show progress to the next step', () => {
  assert.deepEqual(traitProgress({ count: 1, nextAt: 2 }), { marks: [true, false], note: '1 more' });
  assert.deepEqual(traitProgress({ count: 4, nextAt: null }), { marks: [true, true, true, true], note: 'Full strength' });
});

test('risk names who dies and what is lost, with counts or lists', () => {
  const lines = riskLines({ carriedGold: 64, lootGold: 14, lootItems: 1, teammates: 2 }, sampleTeam());
  assert.deepEqual(lines.map((line) => line.text), ['Orla Fen and Tomas Reed die for good', '64 Gold you carry is lost', '14 Gold and 1 item found in here are lost']);
  assert.equal(riskLines({ lootItems: [{}, {}], teammates: 1 })[0].text, '1 teammate dies for good');
  assert.deepEqual(riskLines({ carriedGold: 0, lootGold: 0, lootItems: 0, teammates: 0 }), []);
});

test('enemies of one kind are counted together', () => {
  const wisp = { name: 'Wisp', maxHp: 16, attack: 5 };
  assert.deepEqual(groupThreat([{ ...wisp, id: 'a' }, { ...wisp, id: 'b' }, { name: 'Guard', maxHp: 30, attack: 7, count: 2 }]).map((enemy) => [enemy.name, enemy.count]), [['Wisp', 2], ['Guard', 2]]);
});

test('map rows climb from the bottom and only reachable paths are lit', () => {
  const server = createPlayServer();
  const { body: run } = server.handle('POST', '/api/dungeon-runs', { dungeonId: 'frayed-hollow' });
  const { nodes, paths, rows } = layoutMap(run.map);
  assert.equal(rows, 8);
  assert.ok(nodes.every((node) => node.x > 5 && node.x < 95));
  assert.equal(nodes.find((node) => node.type === 'boss').x, 50);
  assert.equal(paths.filter((path) => path.state === 'open').length, 0);
  const moved = server.handle('POST', '/api/dungeon-runs/run-1/move', { version: run.version, nodeId: 'a2' }).body;
  assert.equal(moved.phase, 'prepare');
});

test('a new battle plays before its consequences are shown', () => {
  const battle = { id: 'b1', arenaReplay: {}, deaths: [] };
  assert.equal(runStage(null), 'chooser');
  assert.equal(runStage({ phase: 'finished', status: 'lost', lastBattle: battle }), 'fight');
  assert.equal(runStage({ phase: 'card', lastBattle: battle }, { seenBattleId: 'b1' }), 'aftermath');
  assert.equal(runStage({ phase: 'card', lastBattle: battle }, { seenBattleId: 'b1', aftermathId: 'b1' }), 'card');
  assert.equal(runStage({ phase: 'finished', status: 'lost', lastBattle: battle }, { seenBattleId: 'b1' }), 'finished');
});

test('only a leader with a ready partner starts a two-player fight', () => {
  const players = [{ playerId: 'a', name: 'Ada', ready: true, leader: true }, { playerId: 'b', name: 'Ben', ready: false, leader: false }];
  assert.equal(canFight({ players }, 'a').reason, 'Waiting for Ben to be ready.');
  assert.equal(canFight({ players }, 'b').reason, 'The leader starts the fight.');
  assert.equal(canFight({ players: players.map((player) => ({ ...player, ready: true })) }, 'a').ok, true);
  assert.equal(canFight({ players: [{ ...players[0], ready: false }] }, 'a').ok, true);
});

test('run endings say what was kept or lost', () => {
  const loot = { gold: 28, items: [{ id: 'ring' }] };
  assert.equal(runEnding({ status: 'left', loot }).kept, true);
  const bound = { id: 'staff', recovered: true, bound: true };
  const lost = runEnding({ status: 'lost', loot: { ...loot, items: [...loot.items, bound] }, fallen: [{ id: 'orla' }] }, { carriedGold: 64 });
  assert.deepEqual([lost.kept, lost.lostGold, lost.lostItems, lost.savedItems, lost.carriedUnknown], [false, 92, [{ id: 'ring' }], [bound], false]);
  assert.equal(runEnding({ status: 'lost', loot }).carriedUnknown, true);
  assert.equal(runEnding({ status: 'lost', loot, lastBattle: { outcome: 'draw' } }).title, 'Time ran out');
  assert.equal(survivesDeath({ source: 'honey-purchase' }), true);
  assert.equal(survivesDeath({ source: 'frayed-hollow' }), false);
});

test('a late Ready counts only while the room looks the same', () => {
  const run = { phase: 'prepare', currentNodeId: 'a2', team: [{ id: 'orla', position: { x: 1, y: 7 } }] };
  assert.equal(sameRoom(run, { ...run, version: 9 }), true);
  assert.equal(sameRoom(run, { ...run, team: [{ id: 'orla', position: { x: 2, y: 7 } }] }), false);
  assert.equal(sameRoom(run, { ...run, currentNodeId: 'b1' }), false);
  assert.equal(sameRoom(run, null), false);
});

test('two players each see their own share', () => {
  const run = { status: 'won', players: [{ playerId: 'a', leader: true }, { playerId: 'b' }], loot: { gold: 29, items: [{ id: 'ring', ownerPlayerId: 'a' }, { id: 'bow', ownerPlayerId: 'b' }] } };
  assert.deepEqual([runEnding(run, { viewerId: 'a' }).gold, runEnding(run, { viewerId: 'b' }).gold], [15, 14]);
  assert.deepEqual(runEnding(run, { viewerId: 'b' }).items.map((item) => item.id), ['bow']);
});

test('failures become plain directions, never raw server pages', () => {
  assert.match(explainFailure({ status: 404, message: '<!DOCTYPE html>' }, 'Your team').title, /Your team isn't open yet/);
  assert.equal(explainFailure({ status: 422, message: 'You need 9 more Gold.' }).copy, 'You need 9 more Gold.');
  assert.equal(explainFailure({ status: 400, message: '<html>' }).copy, 'Try again in a moment.');
  assert.match(explainFailure(new TypeError('fetch failed')).title, /Can't reach the game/);
});

test('small wording helpers', () => {
  assert.equal(questStory({ description: 'Bells ring. Objective: hunt 3.' }), 'Bells ring.');
  assert.equal(timeUntil(new Date(5 * 3600e3), 0), 'in 5 hours');
  assert.equal(timeUntil('nonsense'), 'soon');
});

test('contract replies are read bare or named, and commands carry version and key', async (context) => {
  assert.equal(teamFrom({ team: { fighters: [] } }).fighters.length, 0);
  assert.equal(runFrom({ run: null }), null);
  assert.throws(() => runCommand({ id: 'r', version: 1 }, 'cheat'), /Unknown run action/);
  const calls = [];
  const original = globalThis.fetch;
  context.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, key: new Headers(options.headers).get('Idempotency-Key'), body: JSON.parse(options.body) });
    if (calls.length === 1) throw new TypeError('network down');
    return new Response(JSON.stringify({ run: { id: 'r 1', map: {} } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  await runCommand({ id: 'r 1', version: 7 }, 'move', { nodeId: 'a1' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, '/api/dungeon-runs/r%201/move');
  assert.deepEqual(calls[1].body, { version: 7, nodeId: 'a1' });
  assert.ok(calls[0].key);
  assert.equal(calls[0].key, calls[1].key);
});
