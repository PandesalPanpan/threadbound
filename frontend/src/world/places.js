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

/** A short dash, never a wait: at most a quarter of a second, however far. */
export function runTime(from, to) {
  return Math.min(260, Math.round(Math.abs(to - from) * 0.9));
}
