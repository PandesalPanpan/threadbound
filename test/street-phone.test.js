import test from 'node:test';
import assert from 'node:assert/strict';
import { STREET_WIDTH } from '../src/domain/StreetPolicy.js';
import { TOWN_CATALOG, projectTown } from '../src/content/TownCatalog.js';
import { LAND, MOST_DRAWN, landFor, placeBeside, placeNeighbours, standBy, standingSpots } from '../frontend/src/world/places.js';
import { createStreet } from '../frontend/src/world/street.js';

const person = (id, x = null) => ({ id, name: id, level: 1, x });
const everyArea = TOWN_CATALOG.map((town) => landFor({ people: projectTown(town).npcs }));

test('the phone and the server agree on how long a street is', () => {
  assert.equal(LAND.width, STREET_WIDTH);
});

test('in every Area there is room for everyone who is drawn, clear of the people of the Town', () => {
  assert.ok(everyArea.length >= 4);
  for (const land of everyArea) {
    const spots = standingSpots(land);
    for (const mine of [735, 880, 1765]) assert.equal(placeNeighbours(Array.from({ length: 30 }, (_none, index) => person(`p${index}`, 735)), { spots, mine }).size, MOST_DRAWN);
    for (const npc of land.filter((spot) => spot.kind === 'npc')) assert.ok(spots.every((x) => Math.abs(x - npc.x) >= 64));
    spots.slice(1).forEach((x, index) => assert.ok(x - spots[index] >= 88));
  }
});

test('one walk moves one Hero, and nobody stands where the player stands', () => {
  const spots = standingSpots(everyArea[0]);
  const before = placeNeighbours([person('ana', 880), person('bo', 880), person('cy')], { spots, mine: 200 });
  const after = placeNeighbours([person('ana', 1340), person('bo', 880), person('cy')], { spots, mine: 200, before });
  assert.equal(after.get('bo'), before.get('bo'));
  assert.equal(after.get('cy'), before.get('cy'));
  assert.deepEqual([after.get('ana').left, after.get('ana').ms > 0, Math.abs(after.get('ana').x - 1340) < 60], [false, true, true]);
  const aside = placeNeighbours([person('ana', 1340), person('bo', 880), person('cy')], { spots, mine: after.get('ana').x, before: after });
  assert.notEqual(aside.get('ana').x, after.get('ana').x);
  assert.equal(aside.get('bo'), before.get('bo'));
});

function phone(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const state = { hidden: false, reports: [], draws: 0 };
  const street = createStreet({ report: (x) => state.reports.push(x), away: () => state.hidden });
  street.subscribe(() => { state.draws += 1; });
  const scene = (came, x = null) => street.receive({ type: 'street', area: 1, you: 'me', x, count: came.length + 1, came });
  return { street, state, scene, pass: (ms) => t.mock.timers.tick(ms) };
}

test('the phone knows who is here and forgets who left', (t) => {
  const { street, scene } = phone(t);
  scene([person('ana')]);
  street.receive({ type: 'street', area: 1, count: 3, came: [person('bo', 5), person('me')], moved: [['ana', 9], ['stranger', 9]], left: [] });
  assert.deepEqual([street.now().count, street.now().people.map(({ id, x }) => [id, x])], [2, [['ana', 9], ['bo', 5]]]);
  const { people } = street.now();
  street.receive({ type: 'street', area: 1, count: 2, came: [], moved: [], left: ['ana'] });
  assert.equal(street.now().people[0], people[1], 'who did not change is not drawn again');
  street.receive({ type: 'street', area: 2, count: 9, came: [person('far')], moved: [], left: [] });
  assert.equal(street.now().count, 1, 'late news from the last Area is ignored');
  street.clear();
  assert.equal(street.now().count, 0);
});

test('nothing is drawn while the game is hidden or the street is scrolled away', (t) => {
  const { street, state, scene } = phone(t);
  scene([person('ana', 1)]);
  const drawn = state.draws;
  state.hidden = true;
  street.receive({ type: 'street', area: 1, count: 2, came: [], moved: [['ana', 50]], left: [] });
  assert.equal(state.draws, drawn);
  state.hidden = false;
  street.wake();
  assert.deepEqual([state.draws, street.now().people[0].x], [drawn + 1, 50]);
  street.look(false);
  street.receive({ type: 'street', area: 1, count: 2, came: [], moved: [['ana', 70]], left: [] });
  assert.equal(state.draws, drawn + 1);
  street.look(true);
  assert.equal(street.now().people[0].x, 70);
});

test('walks are reported rarely, always the last one, and only when somebody is there', (t) => {
  const { street, state, scene, pass } = phone(t);
  scene([]);
  street.walk(1, 100);
  pass(5_000);
  assert.deepEqual(state.reports, []);
  street.receive({ type: 'street', area: 1, count: 2, came: [person('ana')], moved: [], left: [] });
  pass(0);
  assert.deepEqual(state.reports, [100]);
  street.walk(1, 200);
  street.walk(1, 300);
  pass(1_000);
  assert.deepEqual(state.reports, [100]);
  pass(200);
  assert.deepEqual(state.reports, [100, 300]);
  scene([person('ana')], 300);
  pass(5_000);
  assert.deepEqual(state.reports, [100, 300], 'the server already knows');
  street.receive({ type: 'street', area: 2, you: 'me', x: null, count: 2, came: [person('bo')] });
  pass(5_000);
  assert.deepEqual(state.reports, [100, 300], 'a place in the last Area means nothing here');
});

test('the Hero never stands on the Hunt sign, and walks up to others without pushing them aside', () => {
  const field = everyArea[0].find((spot) => spot.kind === 'field');
  assert.ok(field.x - standBy(field, 735) > 90);
  assert.deepEqual([standBy({ npc: {}, x: 500 }, 100), standBy({ npc: {}, x: 500 }, 900), standBy({ kind: 'shop', x: 880 }, 100)], [454, 546, 880]);
  const spots = standingSpots(everyArea[0]);
  for (const x of spots) for (const from of [0, x - 100, x, x + 100, LAND.width]) {
    const beside = placeBeside(x, from);
    assert.ok(beside === from || (beside >= 40 && beside <= LAND.width - 40 && Math.abs(beside - x) === 88));
    if (beside !== from) assert.equal(placeNeighbours([person('ana', x)], { spots, mine: beside }).get('ana').x, x);
  }
});

test('emotes reach the drawing once, never your own, and are sent only when somebody is there', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const seen = [];
  const sent = [];
  const street = createStreet({ report: () => {}, act: (...act) => sent.push(act), emoted: (...act) => seen.push(act), away: () => false });
  street.emote('wave');
  street.receive({ type: 'street', area: 1, you: 'me', x: null, count: 2, came: [person('ana')] });
  street.emote('wave', 'ana');
  assert.deepEqual(sent, [['wave', 'ana']]);
  street.receive({ type: 'street', area: 1, count: 2, came: [], moved: [], left: [], acted: [['ana', 'dance'], ['me', 'cheer'], ['ana', 'wave', 'me']] });
  street.receive({ type: 'street', area: 2, count: 2, came: [], moved: [], left: [], acted: [['far', 'dance']] });
  assert.deepEqual(seen, [['ana', 'dance', false], ['ana', 'wave', true]]);
});
