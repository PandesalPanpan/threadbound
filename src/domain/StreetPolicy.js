/** The street of every Area is this wide. The phone draws it at the same width (`LAND` in frontend/src/world/places.js). */
export const STREET_WIDTH = 1900;
/** The most people one phone is told about by name when it arrives. Everyone is still counted. */
export const MOST_NAMED = 60;
/** What a Hero can show the street. The phone draws them (`EMOTES` in frontend/src/world/acts.js). */
export const EMOTES = Object.freeze(['wave', 'cheer', 'laugh', 'dance', 'thumbs', 'sleepy']);
/** A player may report a few walks at once, then about one a second. Emotes have the same allowance, counted apart. */
const WALKS_AT_ONCE = 3;
const WALK_EVERY_MS = 1000;

/** A place on the street, or null when it is not one. */
export function streetSpot(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(STREET_WIDTH, Math.round(value)));
}

/** One of the known emotes, or null. */
export function streetEmote(name) {
  return EMOTES.includes(name) ? name : null;
}

/** Takes one walk or emote from an allowance `{ left, at }`. Null when it is used up. */
export function takeWalk(allowance, now) {
  const left = allowance ? Math.min(WALKS_AT_ONCE, allowance.left + Math.max(0, now - allowance.at) / WALK_EVERY_MS) : WALKS_AT_ONCE;
  return left < 1 ? null : { left: left - 1, at: now };
}
