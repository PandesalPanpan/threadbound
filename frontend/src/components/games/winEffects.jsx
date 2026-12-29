import { useEffect, useRef, useState } from 'react';
import { serverNow } from '../../shell/countdown.js';
import './win-effects.css';

export const prefersStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** How loudly to celebrate. A push or a loss stays quiet, so the noise always means Gold was won. */
export function winSize({ wager = 0, payout = 0 } = {}) {
  if (!(payout > wager)) return null;
  const times = payout / Math.max(1, wager);
  return times >= 6 ? 'huge' : times >= 3 ? 'big' : 'small';
}

const COINS = Object.freeze({ small: 8, big: 14, huge: 22 });
const BUZZ = Object.freeze({ small: 18, big: [20, 50, 30], huge: [25, 45, 25, 45, 70] });

/** One tick for a landing, more for a bigger win. Phones without it, and still-motion players, get nothing. */
export function buzz(size) {
  if (prefersStill()) return;
  try { navigator.vibrate?.(BUZZ[size] || 8); } catch { /* A phone may refuse; nothing depends on it. */ }
}

/** Coins thrown from the middle of the nearest positioned box. Only transform and opacity move, and they are gone in about a second. */
export function CoinBurst({ size = 'small' }) {
  const [done, setDone] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setDone(true), 1300); return () => window.clearTimeout(timer); }, []);
  if (done || prefersStill()) return null;
  const count = COINS[size] || COINS.small;
  return <span className="coin-burst" aria-hidden="true">{Array.from({ length: count }, (_, index) => {
    // The golden angle spreads any number of coins evenly without looking like a ring.
    const angle = index * 2.4;
    const reach = 46 + (index * 37) % 74;
    return <i key={index} style={{ '--x': `${Math.round(Math.cos(angle) * reach * 1.35)}px`, '--y': `${Math.round(Math.sin(angle) * reach - 46)}px`, animationDelay: `${(index % 6) * 22}ms` }} />;
  })}</span>;
}

/** A number that runs up to its new value. A fall shows at once: only gains are worth watching. */
export function useCountUp(value) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (value <= start || prefersStill()) { from.current = value; setShown(value); return undefined; }
    const began = performance.now();
    let frame = 0;
    const step = (now) => {
      const part = Math.min(1, (now - began) / 600);
      from.current = Math.round(start + (value - start) * (1 - (1 - part) ** 3));
      setShown(from.current);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown;
}

/** True for a few seconds after something happened, so history never replays its party when the chat is opened again. */
export function useJustHappened(createdAt, forMs = 4000) {
  const left = () => Date.parse(createdAt || '') + forMs - serverNow();
  const [fresh, setFresh] = useState(() => left() > 0);
  useEffect(() => {
    if (!fresh) return undefined;
    const timer = window.setTimeout(() => setFresh(false), Math.min(forMs, Math.max(0, left())));
    return () => window.clearTimeout(timer);
    // The moment is fixed when the card first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh]);
  return fresh;
}
