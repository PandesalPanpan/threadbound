import { MOST_NAMED, streetEmote, streetSpot, takeWalk } from '../domain/StreetPolicy.js';

function refuse(code, message) {
  return Object.assign(new Error(message), { code });
}

/**
 * Who stands in the street of each Area right now: players with a live
 * connection, in the Area they last travelled to. It lives in memory and is a
 * picture for other players, never game state, so nothing may be decided by it.
 *
 * What happens within one short beat goes out as one message per Area, however
 * many people move, and only to the players in that Area.
 */
export class StreetService {
  constructor({ describe, areaOf, partyOf = () => [], send, now = Date.now, beatMs = 250, graceMs = 3000 }) {
    this.describe = describe;
    this.areaOf = areaOf;
    this.partyOf = partyOf;
    this.send = send;
    this.now = now;
    this.beatMs = beatMs;
    this.graceMs = graceMs;
    this.people = new Map();
    this.streets = new Map();
    this.news = new Map();
    this.beat = null;
  }

  /** `reply` reaches only the connection that just opened. */
  opened(playerId, reply) {
    let person = this.people.get(playerId);
    if (!person) {
      const looks = this.describe(playerId);
      if (!looks) return;
      person = { id: playerId, ...looks, x: null, area: null, connections: 0, allowance: null, emotes: null, acting: null, leaving: null };
      this.people.set(playerId, person);
      this.#enter(person, this.areaOf(playerId));
    }
    clearTimeout(person.leaving);
    person.leaving = null;
    person.connections += 1;
    reply(this.#scene(person));
  }

  /** A phone that only reconnects, or reloads, comes back within the grace time and nobody sees it blink. */
  closed(playerId) {
    const person = this.people.get(playerId);
    if (!person) return;
    person.connections = Math.max(0, person.connections - 1);
    if (person.connections || person.leaving) return;
    person.leaving = setTimeout(() => {
      this.people.delete(playerId);
      this.#leave(person);
    }, this.graceMs);
    person.leaving.unref?.();
  }

  travelled(playerId) {
    const person = this.people.get(playerId);
    if (!person) return;
    const area = this.areaOf(playerId);
    if (area === person.area) return;
    this.#leave(person);
    person.x = null;
    this.#enter(person, area);
    this.send(this.#scene(person), [playerId]);
  }

  /** A new look or title. Everyone here gets the person anew, as when somebody arrives. */
  changed(playerId) {
    const person = this.people.get(playerId);
    if (!person) return;
    Object.assign(person, { title: null }, this.describe(playerId));
    this.#tell(person, 'came');
  }

  walk(playerId, x) {
    const spot = streetSpot(x);
    if (spot === null) throw refuse('invalid_spot', 'That is not a place on the street.');
    const person = this.people.get(playerId);
    if (!person) return;
    const allowance = takeWalk(person.allowance, this.now());
    if (!allowance) throw refuse('walking_too_fast', 'Slow down a little.');
    person.allowance = allowance;
    if (person.x === spot) return;
    person.x = spot;
    this.#tell(person, 'moved');
  }

  /** A wave or a dance, for whoever is looking now. It is kept nowhere. `atId` is someone it is meant for, if they are here. */
  emote(playerId, name, atId = null) {
    const emote = streetEmote(name);
    if (!emote) throw refuse('invalid_emote', 'Your Hero does not know that one.');
    const person = this.people.get(playerId);
    if (!person) return;
    const emotes = takeWalk(person.emotes, this.now());
    if (!emotes) throw refuse('emoting_too_fast', 'Slow down a little.');
    person.emotes = emotes;
    // Alone in the street, nobody is there to see it, now or in a moment.
    if (this.streets.get(person.area).size === 1) return;
    person.acting = this.together(playerId, atId) ? [emote, atId] : [emote];
    this.#tell(person, 'acted');
  }

  /** Both players are in the same street right now. Any other answer would tell who is online elsewhere. */
  together(playerId, otherId) {
    const area = this.people.get(playerId)?.area;
    return Boolean(area) && playerId !== otherId && this.people.get(otherId)?.area === area;
  }

  close() {
    clearTimeout(this.beat);
    for (const person of this.people.values()) clearTimeout(person.leaving);
    this.people.clear();
    this.streets.clear();
    this.news.clear();
  }

  /** The whole street, as one player finds it. Their party comes first. */
  #scene(person) {
    const street = this.streets.get(person.area);
    const party = this.partyOf(person.id).map((id) => street.get(id)).filter((mate) => mate && mate !== person);
    const named = new Set(party);
    for (const other of street.values()) {
      if (named.size >= MOST_NAMED) break;
      if (other !== person) named.add(other);
    }
    return { type: 'street', area: person.area, you: person.id, x: person.x, count: street.size, came: [...named].map(seen) };
  }

  #enter(person, area) {
    person.area = area;
    person.acting = null;
    if (!this.streets.has(area)) this.streets.set(area, new Map());
    this.streets.get(area).set(person.id, person);
    this.#tell(person, 'came');
  }

  #leave(person) {
    const street = this.streets.get(person.area);
    street.delete(person.id);
    this.#tell(person, 'left');
    if (!street.size) this.streets.delete(person.area);
  }

  #tell(person, what) {
    if (!this.news.has(person.area)) this.news.set(person.area, new Map());
    const news = this.news.get(person.area);
    // Someone who arrived in this beat is told about in full, wherever they walked since. An emote only adds to what is told.
    const told = news.get(person.id);
    if (!told || !['moved', 'acted'].includes(what) || (told === 'acted' && what === 'moved')) news.set(person.id, what);
    if (this.beat) return;
    this.beat = setTimeout(() => this.#flush(), this.beatMs);
    this.beat.unref?.();
  }

  #flush() {
    this.beat = null;
    const news = [...this.news];
    this.news.clear();
    for (const [area, changes] of news) {
      const street = this.streets.get(area);
      // Nobody else to tell.
      if (!street || (street.size === 1 && changes.size === 1 && changes.has([...street.keys()][0]))) continue;
      const message = { type: 'street', area, count: street.size, came: [], moved: [], left: [] };
      for (const [id, what] of changes) {
        const person = street.get(id);
        if (person?.acting) {
          (message.acted ||= []).push([id, ...person.acting]);
          person.acting = null;
        }
        if (what === 'left') message.left.push(id);
        else if (what === 'came') message.came.push(seen(person));
        else if (what === 'moved') message.moved.push([id, person.x]);
      }
      this.send(message, [...street.keys()]);
    }
  }
}

/** Everything other players learn. The Leaderboard shows the same. */
function seen({ id, name, level, title, visualAssetId, x }) {
  return { id, name, level, ...(title ? { title } : {}), visualAssetId, x };
}
