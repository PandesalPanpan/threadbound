import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onLiveChange } from '../shell/liveChanges.js';
import { withGuesses } from '../shell/optimistic.js';

// A reply already holds what a look right after it would find.
const FRESH_MS = 2000;

/** The last answer for each view, so coming back to a screen shows it at once. A sign-out reloads the page and empties this. */
const remembered = new Map();
const answeredAt = new Map();
const preparing = new Set();
// Someone acted while a screen was closed, so what it last showed is no longer fresh.
onLiveChange(() => answeredAt.clear());

/** What a screen last showed, or null. */
export const rememberedView = (name) => remembered.get(name) || null;

const replace = (next) => next;

/** Asks for a view the player is likely to open next. Its screen still checks with the server when it opens. */
export function prepareView(name, load, read) {
  if (remembered.has(name) || preparing.has(name)) return;
  preparing.add(name);
  load().then((payload) => { if (!remembered.has(name)) remembered.set(name, read(payload)); }).catch(() => {}).finally(() => preparing.delete(name));
}

/**
 * One server view: load, quietly refresh, and act. A command replaces the view
 * with the server's reply; a stale one reloads and says so.
 *
 * A command with a `guess` shows its result at once and may be followed by more
 * taps. Such commands still reach the server one at a time, in order, each with
 * the version the one before it produced.
 *
 * A view with a `name` opens on its last answer while the new one is on its way.
 * Commands wait for that new one, so none is ever sent about an old state.
 *
 * `live` names the notice that changes this view when someone else, or another
 * tab, acts. A notice that carries the view is shown at once; otherwise it is
 * asked for. `merge` decides what a new answer keeps of the last one.
 *
 * `reuse` is for a view that only its own commands and notices change: moving
 * between its screens does not ask again for what was answered a moment ago.
 */
export function useRemoteView({ load, read, pulse = null, name = null, live = null, merge = replace, reuse = false }) {
  const [state, setState] = useState(() => (name && remembered.has(name) ? { status: 'ready', data: remembered.get(name), error: null } : { status: 'loading', data: null, error: null }));
  const [guesses, setGuesses] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const actsRef = useRef(0);
  const statusRef = useRef('loading');
  const answerRef = useRef(null);
  const queueRef = useRef(Promise.resolve());
  const waitingRef = useRef(0);
  const answeredAtRef = useRef(0);
  statusRef.current = state.status;

  const answer = useCallback((next) => {
    const data = merge(next, answerRef.current);
    answerRef.current = data;
    answeredAtRef.current = Date.now();
    if (name) { remembered.set(name, data); answeredAt.set(name, answeredAtRef.current); }
    setState({ status: 'ready', data, error: null });
  }, [merge, name]);

  const reload = useCallback(async ({ quiet = false, opening = false } = {}) => {
    if (!quiet) setState((current) => ({ ...current, status: current.data ? 'ready' : 'loading', error: null }));
    const acts = actsRef.current;
    try {
      const data = read(await load());
      // A command answered while this was loading knows better.
      if (aliveRef.current && !(quiet && !opening && (waitingRef.current || acts !== actsRef.current))) answer(data);
      return data;
    } catch (error) {
      // A failed background refresh leaves the last good view on screen.
      if (aliveRef.current && !quiet) setState({ status: 'failed', data: null, error });
      return undefined;
    }
  }, [answer, load, read]);

  useEffect(() => {
    aliveRef.current = true;
    const known = name !== null && remembered.has(name);
    if (known && reuse && Date.now() - (answeredAt.get(name) || 0) < FRESH_MS) {
      answerRef.current = remembered.get(name);
      answeredAtRef.current = answeredAt.get(name);
      return () => { aliveRef.current = false; };
    }
    const opened = reload({ quiet: known, opening: true });
    if (known) queueRef.current = opened;
    return () => { aliveRef.current = false; };
  }, [name, reload, reuse]);

  const firstPulse = useRef(pulse);
  useEffect(() => {
    if (pulse === firstPulse.current || waitingRef.current || statusRef.current !== 'ready') return;
    firstPulse.current = pulse;
    if (Date.now() - answeredAtRef.current > FRESH_MS) reload({ quiet: true });
  }, [pulse, reload]);

  useEffect(() => (live ? onLiveChange((message) => {
    if (message.eventType !== live) return;
    const news = message.view ? read(message.view) : null;
    if (news) answer(news);
    // Asked once the commands on their way are answered, so it never races them.
    else queueRef.current.then(() => { if (aliveRef.current) reload({ quiet: true }); });
  }) : undefined), [answer, live, read, reload]);

  const send = useCallback(async (command, guess) => {
    try {
      const data = read(await command(answerRef.current));
      actsRef.current += 1;
      if (aliveRef.current && data !== null) answer(data);
      return data;
    } catch (error) {
      const stale = error.code === 'stale_run';
      // Never sent, because the tap before it was refused. That refusal already says why.
      if (aliveRef.current) setNotice((current) => (error.unsent && current) || (stale ? 'The run had already moved on. This is where it stands now.' : error.status === undefined ? 'That did not reach the game. Check your connection and try again.' : /[<>]|^Request failed/.test(error.message) ? 'That did not work. Try again in a moment.' : error.message));
      if (error.unsent) return null;
      // The server said no, so what the tap showed never happened. A run that moved on waits for how it stands now.
      if (guess && !stale && error.status < 500 && aliveRef.current) setGuesses((current) => current.filter((entry) => entry !== guess));
      const acts = actsRef.current;
      const latest = await load().then(read, () => undefined);
      if (aliveRef.current && latest !== undefined && acts === actsRef.current) answer(latest);
      return null;
    } finally {
      waitingRef.current -= 1;
      if (guess && aliveRef.current) setGuesses((current) => current.filter((entry) => entry !== guess));
    }
  }, [answer, load, read]);

  const act = useCallback(async (command, { guess = null } = {}) => {
    if (busyRef.current) return null;
    setNotice('');
    waitingRef.current += 1;
    if (guess) setGuesses((current) => [...current, guess]);
    else {
      busyRef.current = true;
      setBusy(true);
    }
    const result = queueRef.current.then(() => send(command, guess));
    queueRef.current = result;
    const data = await result;
    if (!guess) {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
    return data;
  }, [send]);

  const data = useMemo(() => withGuesses(state.data, guesses), [state.data, guesses]);
  return { ...state, data, busy, confirming: guesses.length > 0, notice, clearNotice: () => setNotice(''), reload, act, set: answer };
}
