import { isPlainChat, normalizeCommand } from '../shell/presentation.js';

/** The names the server knows (`EMOTES` in src/domain/StreetPolicy.js), with what a screen reader calls them. */
export const EMOTES = Object.freeze([['wave', 'Wave'], ['cheer', 'Cheer'], ['laugh', 'Laugh'], ['dance', 'Dance'], ['thumbs', 'Thumbs up'], ['sleepy', 'Sleepy']]);
/** About two lines of a bubble. The whole message is in the chat. */
const MOST_LETTERS = 42;
/** Bubbles closer together than this would touch, so each takes the next line up. */
const BUBBLE_WIDTH = 160;
const LINES = 3;
const EMOTE_MS = 1600;
const MOMENT_MS = 2800;
const NOTHING = Object.freeze({ over: null, emote: null });

export function shorten(text) {
  const letters = Array.from(String(text || '').replace(/\s+/g, ' ').trim());
  return letters.length > MOST_LETTERS ? `${letters.slice(0, MOST_LETTERS - 1).join('').trimEnd()}…` : letters.join('');
}
const readingTime = (text) => 2600 + text.length * 55;

/** What someone said in this chat entry, or null. Commands typed in chat are not talk. */
export function wordsIn({ kind, body, metadata }) {
  if (kind !== 'chat') return null;
  return metadata?.source === 'street' || isPlainChat(normalizeCommand(body)) ? shorten(body) : null;
}

const GREAT_FINDS = new Set(['epic', 'legendary', 'mythic']);

/** Something worth a cheer in a receipt every phone already gets, or null. Only what the receipt says, the best of it first. */
export function momentIn({ kind, metadata: facts }) {
  if (kind === 'chat' || !facts) return null;
  if (facts.leveledUp || facts.levelsGained > 0) return `Level ${facts.progression?.level ?? facts.level}!`;
  if (facts.rare === true && facts.victory) return `${facts.enemyName} beaten!`;
  const rarity = [facts.itemRarity, facts.chest?.item?.rarity].find((found) => GREAT_FINDS.has(found));
  if (rarity) return `${rarity[0].toUpperCase()}${rarity.slice(1)} find!`;
  if (facts.chest?.name) return `${facts.chest.name}!`;
  const play = facts.spin || facts.flip || facts.round;
  return play?.wager > 0 && play.payoutGold >= play.wager * 3 ? `+${play.payoutGold - play.wager} Gold!` : null;
}

/**
 * What the Heroes in the street say, show, and celebrate at this moment. Each
 * drawn Hero listens for itself, so a bubble draws one Hero and never the
 * street. One bubble and one emote at a time each, and nothing at all while the
 * street cannot be seen.
 */
export function createActs({ seen = () => true } = {}) {
  const here = new Map();
  let view = null;
  let count = 0;

  const show = (hero, part, act, ms) => {
    clearTimeout(hero.timers[part]);
    hero.shown = Object.freeze({ ...hero.shown, [part]: act });
    if (act) hero.timers[part] = setTimeout(() => show(hero, part, null), ms);
    hero.draw();
  };

  /** Leans in when the edge of the screen would cut the bubble off, but never lets go of its Hero. */
  const spotFor = (x, text) => {
    if (!view) return x;
    const [left, width] = view();
    const half = Math.min(BUBBLE_WIDTH / 2, 16 + text.length * 4);
    if (x < left - half || x > left + width + half) return x;
    const inside = Math.max(left + half, Math.min(left + width - half, x));
    return Math.round(x + Math.max(14 - half, Math.min(half - 14, inside - x)));
  };

  const over = (id, kind, text, ms) => {
    const hero = here.get(id);
    if (!hero) return;
    const at = spotFor(hero.x, text);
    const near = [...here.values()].filter((other) => other !== hero && other.shown.over && Math.abs(other.shown.over.at - at) < BUBBLE_WIDTH);
    const taken = new Set(near.map((other) => other.shown.over.line));
    let line = 0;
    while (taken.has(line)) line += 1;
    if (line >= LINES) {
      // No room left: the oldest has been read.
      line = near.reduce((oldest, other) => (other.shown.over.key < oldest.shown.over.key ? other : oldest)).shown.over.line;
      for (const other of near) if (other.shown.over.line === line) show(other, 'over', null);
    }
    show(hero, 'over', Object.freeze({ key: count += 1, kind, text, line, at, shift: at - hero.x }), ms);
  };

  const acts = {
    /** A Hero is drawn from now on. Returns how to take them away. */
    join(id, draw) {
      const hero = { x: 0, mine: false, draw, shown: NOTHING, timers: {} };
      here.set(id, hero);
      return () => {
        Object.values(hero.timers).forEach(clearTimeout);
        if (here.get(id) === hero) here.delete(id);
      };
    },
    place(id, x, mine) { Object.assign(here.get(id) || {}, { x, mine }); },
    /** Where a drawn Hero stands, or null. */
    where: (id) => here.get(id)?.x ?? null,
    of: (id) => here.get(id)?.shown || NOTHING,
    /** How to ask which part of the street is on the screen: `[left, width]`. */
    watch(ask) { view = ask; },

    say(id, text) {
      const words = shorten(text);
      // Your own words come back from the server a moment later.
      if (words && acts.of(id).over?.text !== words) over(id, 'say', words, readingTime(words));
    },
    /** The server refused it. */
    unsay(id) { if (here.get(id)?.shown.over) show(here.get(id), 'over', null); },
    emote(id, name) { if (here.has(id)) show(here.get(id), 'emote', Object.freeze({ key: count += 1, name }), EMOTE_MS); },

    /** A chat entry that just arrived live. */
    heard(entry) {
      const hero = here.get(entry?.actorPlayerId);
      if (!hero || !seen()) return;
      const words = wordsIn(entry);
      if (words) { acts.say(entry.actorPlayerId, words); return; }
      // Your own fight may still be playing, and this would give its end away.
      const moment = hero.mine ? null : momentIn(entry);
      if (moment) over(entry.actorPlayerId, 'moment', moment, MOMENT_MS);
    },
    /** News from the street: someone emoted, perhaps at this player. */
    emoted(id, name, atMe) {
      if (!here.has(id) || !seen()) return;
      acts.emote(id, name);
      if (atMe) over(id, 'wave', 'waves at you', MOMENT_MS);
    },
  };
  return acts;
}
