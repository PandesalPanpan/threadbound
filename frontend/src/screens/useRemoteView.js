import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * One server view: load, quietly refresh, and act. A command replaces the view
 * with the server's reply; a stale one reloads and says so.
 */
export function useRemoteView({ load, read, pulse = null }) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const actsRef = useRef(0);
  const statusRef = useRef('loading');
  statusRef.current = state.status;

  const reload = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setState((current) => ({ ...current, status: current.data ? 'ready' : 'loading', error: null }));
    const acts = actsRef.current;
    try {
      const data = read(await load());
      // A command answered while this was loading knows better.
      if (aliveRef.current && !(quiet && (busyRef.current || acts !== actsRef.current))) setState({ status: 'ready', data, error: null });
      return data;
    } catch (error) {
      // A failed background refresh leaves the last good view on screen.
      if (aliveRef.current && !quiet) setState({ status: 'failed', data: null, error });
      return undefined;
    }
  }, [load, read]);

  useEffect(() => {
    aliveRef.current = true;
    reload();
    return () => { aliveRef.current = false; };
  }, [reload]);

  const firstPulse = useRef(pulse);
  useEffect(() => {
    if (pulse === firstPulse.current || busyRef.current || statusRef.current !== 'ready') return;
    firstPulse.current = pulse;
    reload({ quiet: true });
  }, [pulse, reload]);

  const act = useCallback(async (send) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setNotice('');
    try {
      const data = read(await send());
      actsRef.current += 1;
      if (aliveRef.current && data !== null) setState({ status: 'ready', data, error: null });
      return data;
    } catch (error) {
      busyRef.current = false;
      const stale = error.code === 'stale_run';
      if (aliveRef.current) setNotice(stale ? 'The run had already moved on. This is where it stands now.' : error.status === undefined ? 'That did not reach the game. Check your connection and try again.' : /[<>]|^Request failed/.test(error.message) ? 'That did not work. Try again in a moment.' : error.message);
      await reload({ quiet: true });
      return null;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  }, [read, reload]);

  return { ...state, busy, notice, clearNotice: () => setNotice(''), reload, act, set: (data) => setState({ status: 'ready', data, error: null }) };
}
