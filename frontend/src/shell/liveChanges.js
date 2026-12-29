import { useCallback, useRef } from 'react';

/**
 * Who a live notice is news to. The server names the command behind each one.
 * The phone that sent it already gets the result in its reply, so it does not
 * ask again. For everyone else, the open screen hears about it at once.
 */

const own = new Set();
const listeners = new Set();
let onTheWay = 0;

/** Runs a command under its key, and remembers the key so its notice is known to be our own. */
export async function sendOwn(key, send) {
  own.add(key);
  if (own.size > 60) own.delete(own.values().next().value);
  onTheWay += 1;
  try { return await send(); } finally { onTheWay -= 1; }
}

export function onLiveChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Passes a notice to the open screens. False when it only repeats what a reply already said. */
export function tellLiveChange(message) {
  if (message.command && own.has(message.command)) return false;
  for (const listener of listeners) listener(message);
  return true;
}

const GATHER_MS = 80;

/**
 * One quiet look at the server for everything that asks for one within a moment.
 * A single fight can announce six things; none is worth its own trip. It waits
 * for a command still on its way, so it never brings the state from before it.
 */
export function useQuietCheck(look) {
  const lookRef = useRef(look);
  lookRef.current = look;
  const wantedRef = useRef(null);
  return useCallback((wants = {}) => {
    const waiting = wantedRef.current;
    wantedRef.current = { ...waiting, ...wants };
    if (waiting) return;
    const start = () => {
      if (onTheWay) { window.setTimeout(start, GATHER_MS); return; }
      const wanted = wantedRef.current;
      wantedRef.current = null;
      lookRef.current(wanted).catch(() => {});
    };
    window.setTimeout(start, GATHER_MS);
  }, []);
}
