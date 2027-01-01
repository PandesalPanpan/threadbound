import { useEffect, useState } from 'react';
import './moves.css';

/** The rows of a figure's sheet, eight frames each. */
export const MOVE_ROWS = Object.freeze({ idle: 0, walk: 1, attack: 2, skill: 3 });

const ready = new Set();
const coming = new Map();
const wantsLess = () => navigator.connection?.saveData || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Fetches and decodes a sheet once. The still picture stands in until then. */
export function loadMoves(src) {
  if (!src || wantsLess()) return Promise.resolve(false);
  if (!coming.has(src)) {
    const sheet = new Image();
    sheet.src = src;
    coming.set(src, sheet.decode().then(() => { ready.add(src); return true; }, () => { coming.delete(src); return false; }));
  }
  return coming.get(src);
}

/**
 * The sheet's address once it can be drawn without a gap, otherwise null.
 * `wanted` false uses a sheet that is here already but never fetches one: a
 * fight that is over stands still, and a chat full of them must cost nothing.
 */
export function useMoves(src, wanted = true) {
  const [, setLoaded] = useState(0);
  useEffect(() => {
    if (!src || !wanted || ready.has(src)) return undefined;
    let gone = false;
    // A moment later, because an old fight only finds out it is over once it is drawn.
    const timer = window.setTimeout(() => loadMoves(src).then((done) => { if (done && !gone) setLoaded((count) => count + 1); }), 60);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [src, wanted]);
  return src && ready.has(src) ? src : null;
}

/** A sheet played by the page itself. Only a transform moves, so the phone's main thread stays free. */
export function MovingSheet({ src, move = 'idle' }) {
  return <span className={`play-moves is-${move}`} aria-hidden="true"><span style={{ backgroundImage: `url("${src}")` }} /></span>;
}
