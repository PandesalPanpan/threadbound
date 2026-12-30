import { pickFrom, seededRandom, shuffled } from './SeededRandom.js';

/**
 * Eight rows. Every route passes the same number of fights, so choosing a route
 * is about elites, shops, rest, "?" rooms, and which enemies to meet, never about length.
 */
const ROWS = Object.freeze([
  { width: [2, 3], stops: ['fight', 'fight', 'fight'], tier: 'early' },
  { width: [2, 3], stops: ['fight', 'fight', 'fight'], tier: 'early' },
  { width: [2, 3], stops: ['elite', 'fight', 'fight'], tier: 'middle' },
  { width: [3, 3], stops: ['event', 'rest', 'shop'] },
  { width: [2, 3], stops: ['fight', 'fight', 'fight'], tier: 'middle' },
  { width: [2, 3], stops: ['fight', 'elite', 'fight'], tier: 'late' },
  { width: [2, 3], stops: ['rest', 'shop', 'event'] },
  { width: [1, 1], stops: ['boss'] },
]);

/** The rows that change when Elites are more common. The number of rooms stays the same. */
const MORE_ELITES = Object.freeze({ 2: ['elite', 'elite', 'fight'], 4: ['fight', 'elite', 'fight'], 5: ['elite', 'elite', 'fight'] });

/** Walks both rows side by side: every node gets a way in and out, no path crosses. */
function connectRows(from, to, random) {
  let left = 0;
  let right = 0;
  from[0].next.push(to[0].id);
  while (left < from.length - 1 || right < to.length - 1) {
    const roll = random();
    const canMoveLeft = left < from.length - 1;
    const canMoveRight = right < to.length - 1;
    if (canMoveLeft && (!canMoveRight || roll < 0.7)) left += 1;
    if (canMoveRight && (!canMoveLeft || roll >= 0.35)) right += 1;
    from[left].next.push(to[right].id);
  }
}

export function generateDungeonMap({ seed, groups, moreElites = false }) {
  const random = seededRandom(`map:${seed}`);
  const rows = ROWS.map(({ width: [minimum, maximum], stops: usual, tier }, row) => {
    const stops = (moreElites && MORE_ELITES[row]) || usual;
    const width = minimum + Math.floor(random() * (maximum - minimum + 1));
    const types = shuffled(stops.slice(0, width), random);
    let candidates = [];
    return types.map((type, col) => {
      const node = { id: `r${row}c${col}`, row, col, type, next: [], groupId: null };
      if (type === 'fight' || type === 'elite' || type === 'boss') {
        const pool = groups[type === 'fight' ? tier : type];
        // Different fights in one row keep the route choice meaningful.
        if (!candidates.length || type !== 'fight') candidates = shuffled(pool, random);
        node.groupId = (type === 'fight' ? candidates.pop() : pickFrom(pool, random)).id;
        if (type !== 'fight') candidates = [];
      }
      return node;
    });
  });
  for (let row = 0; row < rows.length - 1; row += 1) connectRows(rows[row], rows[row + 1], random);
  return { rows: rows.length, nodes: rows.flat() };
}

export function openNodeIds(map, currentNodeId, phase) {
  if (phase !== 'map') return [];
  if (!currentNodeId) return map.nodes.filter((node) => node.row === 0).map((node) => node.id);
  return map.nodes.find((node) => node.id === currentNodeId).next;
}
