import { useSyncExternalStore } from 'react';

const SPEED_KEY = 'threadbound:arena-replay-speed';
export const REPLAY_SPEEDS = Object.freeze([0.5, 1, 2, 4]);

export const validSpeed = (value) => (REPLAY_SPEEDS.includes(Number(value)) ? Number(value) : 1);

const listeners = new Set();
let speed = null;

function currentSpeed() {
  if (speed === null) {
    try { speed = validSpeed(window.localStorage.getItem(SPEED_KEY)); } catch { speed = 1; }
  }
  return speed;
}

export function setReplaySpeed(next) {
  speed = validSpeed(next);
  try { window.localStorage.setItem(SPEED_KEY, String(speed)); } catch { /* Speed still applies to this visit. */ }
  for (const notify of listeners) notify();
}

function subscribe(notify) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** One speed for every fight on the page, so full screen and chat always agree. */
export const useReplaySpeed = () => useSyncExternalStore(subscribe, currentSpeed);
