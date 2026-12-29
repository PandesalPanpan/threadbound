import { useSyncExternalStore } from 'react';
import { api } from '../api/client.js';

/** The phone reports a walk at most this often, and always the last one. */
const REPORT_MS = 1200;
const NOBODY = Object.freeze({ area: null, count: 0, people: Object.freeze([]) });

/**
 * The other players in the street, as the live connection tells it. Only the
 * drawing of the street listens, so nothing else is drawn again when somebody
 * walks, and it is told nothing while it cannot be seen.
 */
export function createStreet({ report, away = () => document.hidden, now = Date.now } = {}) {
  let street = NOBODY;
  let drawn = NOBODY;
  let you = null;
  let told = null;
  let mine = null;
  let reportedAt = -Infinity;
  let timer = null;
  let visible = true;
  const listeners = new Set();

  const draw = () => {
    if (drawn === street || !visible || away()) return;
    drawn = street;
    listeners.forEach((listener) => listener());
  };
  const reportWalk = () => {
    timer = null;
    // With nobody to see it, the walk stays on the phone until somebody comes.
    if (away() || !street.people.length || mine?.area !== street.area || mine.x === told) return;
    told = mine.x;
    reportedAt = now();
    report(told);
  };
  const plan = () => { if (timer === null) timer = setTimeout(reportWalk, Math.max(0, reportedAt + REPORT_MS - now())); };

  return {
    receive(message) {
      if (message.you) { you = message.you; told = message.x; } else if (message.area !== street.area) return;
      const people = new Map(message.you ? [] : street.people.map((person) => [person.id, person]));
      for (const person of message.came) if (person.id !== you) people.set(person.id, person);
      for (const [id, x] of message.moved || []) if (people.has(id)) people.set(id, { ...people.get(id), x });
      for (const id of message.left || []) people.delete(id);
      street = { area: message.area, count: Math.max(people.size, message.count - 1), people: [...people.values()] };
      draw();
      plan();
    },
    /** Without a live connection nobody can say who is here. */
    clear() { street = NOBODY; draw(); },
    walk(area, x) { mine = { area, x: Math.round(x) }; plan(); },
    /** Whether the street is on the screen right now. */
    look(on) { visible = on; draw(); },
    /** The game came back to the front. */
    wake() { draw(); plan(); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    now: () => drawn,
  };
}

export const street = createStreet({ report: (x) => { api('/api/street/walk', { method: 'POST', body: JSON.stringify({ x }) }).catch(() => {}); } });
globalThis.document?.addEventListener('visibilitychange', () => { if (!document.hidden) street.wake(); });

export const useStreet = () => useSyncExternalStore(street.subscribe, street.now);

export const getNeighbour = (id) => api(`/api/street/${encodeURIComponent(id)}`);
