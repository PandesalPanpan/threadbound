export const LAND = Object.freeze({ width: 1900, height: 380 });

/** Where each thing stands along the street. Shared by every Area, so a player learns the way once. */
const STREET = Object.freeze([
  { id: 'travel', kind: 'travel', name: 'the road signs', sign: 'Travel', x: 470 },
  { id: 'bank', kind: 'bank', name: 'the Bank', sign: 'Bank', x: 590 },
  { id: 'quests', kind: 'quests', name: 'the Quest board', sign: 'Quests', x: 735 },
  { id: 'shop', kind: 'shop', name: 'the Shop', sign: 'Shop', x: 880 },
  { id: 'smith', kind: 'smith', name: 'the Smith', sign: 'Upgrade', x: 1040 },
  { id: 'heal', kind: 'heal', name: 'the Healer', sign: 'Healer', x: 1195 },
  { id: 'games', kind: 'games', name: 'the Games tent', sign: 'Games', x: 1340 },
  { id: 'leaderboard', kind: 'leaderboard', name: 'the Leaderboard', sign: 'Leaderboard', x: 1475 },
  { id: 'codex', kind: 'codex', name: 'the Codex', sign: 'Codex', x: 1595 },
  { id: 'field', kind: 'field', name: 'the hunting field', sign: 'Hunt', x: 1765 },
]);
const BESIDE = Object.freeze({ shop: 948, upgrade: 1108, heal: 1262, bank: 660, quest: 806 });
const ELSEWHERE = Object.freeze([530, 1405, 1530, 410]);

/** Everything a player can tap: up to two Dungeon gates, the Town, its people, and the field. */
export function landFor({ gates = [], people = [] }) {
  const free = [...ELSEWHERE];
  const taken = new Set();
  const standing = people.slice(0, 6).map((npc) => {
    const own = BESIDE[npc.service];
    const x = own && !taken.has(own) ? own : free.shift() ?? 410;
    taken.add(x);
    return { id: `npc-${npc.id}`, kind: 'npc', npc, name: npc.name, sign: npc.name.split(' ')[0], x, up: 62 };
  });
  return [
    ...gates.slice(0, 2).map((gate, index, all) => ({ id: `gate-${gate.id}`, kind: 'gate', dungeonId: gate.id, name: gate.name, sign: gate.name, x: all.length > 1 ? 105 + index * 205 : 200, up: 118 })),
    ...STREET.map((spot) => ({ ...spot, up: spot.kind === 'field' ? 70 : 128 })),
    ...standing,
  ];
}

/** Where the Hero stops: beside a person, before the hunting field so its sign stays free, and in front of any other door. */
export function standBy(spot, from) {
  if (spot.kind === 'field') return spot.x - 104;
  return spot.npc ? spot.x + (from < spot.x ? -46 : 46) : spot.x;
}

/** Next to another Hero, on the side you come from, without making them step aside. Whoever is there already stays. */
export function placeBeside(x, from) {
  if (Math.abs(from - x) <= SPOT_WIDTH * 1.5) return from;
  const left = x - SPOT_WIDTH;
  return from < x && left >= 40 || x + SPOT_WIDTH > LAND.width - 40 ? left : x + SPOT_WIDTH;
}

/** A short dash, never a wait: at most a quarter of a second, however far. */
export function runTime(from, to) {
  return Math.min(260, Math.round(Math.abs(to - from) * 0.9));
}

/** Other Heroes are never crowded: this many at most, one to a spot, clear of the people of the Town and the Hunt sign. */
export const MOST_DRAWN = 12;
const SPOT_WIDTH = 88;
/** Slow enough to follow with your eyes, and the same however far: Heroes who set off together arrive together, which the phone draws at once. */
const STROLL_MS = 900;
const CLEAR_OF = Object.freeze({ npc: 64, field: 88 });

export function standingSpots(land) {
  const kept = land.filter((spot) => CLEAR_OF[spot.kind]);
  const spots = [];
  for (let x = 40; x <= LAND.width - 40;) {
    const near = kept.filter((spot) => Math.abs(spot.x - x) < CLEAR_OF[spot.kind]);
    if (near.length) { x = Math.max(...near.map((spot) => spot.x + CLEAR_OF[spot.kind])); continue; }
    spots.push(x);
    x += SPOT_WIDTH;
  }
  return spots;
}

/** Someone who has not walked yet stands somewhere in Town, always the same place. */
function restingPlace(id) {
  let hash = 0;
  for (const letter of String(id)) hash = (hash * 31 + letter.charCodeAt(0)) % 9973;
  return 480 + (hash % 1000);
}

/**
 * Gives each Hero the free spot nearest to where they walked. Whoever has not
 * moved keeps the spot from `before`, so one walk moves one Hero. `mine` is
 * where the player stands: others step aside, so no name is ever covered.
 */
export function placeNeighbours(people, { spots, mine, before = new Map() }) {
  const free = new Set(spots.filter((x) => Math.abs(x - mine) >= SPOT_WIDTH));
  const placed = new Map();
  const shown = people.slice(0, MOST_DRAWN);
  const wanted = (person) => person.x ?? restingPlace(person.id);
  for (const person of shown) {
    const last = before.get(person.id);
    if (last?.wanted === wanted(person) && free.delete(last.x)) placed.set(person.id, last);
  }
  for (const person of shown) {
    if (placed.has(person.id) || !free.size) continue;
    const goal = wanted(person);
    const x = [...free].reduce((best, spot) => (Math.abs(spot - goal) < Math.abs(best - goal) ? spot : best));
    free.delete(x);
    const last = before.get(person.id);
    placed.set(person.id, { wanted: goal, x, ms: last ? STROLL_MS : 0, left: last ? x < last.x : false, step: last ? last.step + 1 : 0 });
  }
  return placed;
}
