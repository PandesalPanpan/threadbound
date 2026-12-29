import { useEffect, useState } from 'react';

let serverOffsetMs = 0;

/** Phones can have a wrong clock, so countdowns follow the server's. */
export function syncServerClock(serverTime) {
  const parsed = Date.parse(serverTime);
  if (Number.isFinite(parsed)) serverOffsetMs = parsed - Date.now();
}

/** Now, by the server's clock. */
export const serverNow = () => Date.now() + serverOffsetMs;

export function formatDuration(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  const two = (value) => String(value).padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  return `${hours ? `${hours}:${two(Math.floor(whole / 60) % 60)}` : Math.floor(whole / 60)}:${two(whole % 60)}`;
}

/** Whole seconds until a server time, refreshed every second, or null without one. */
export function useSecondsUntil(serverTime) {
  const target = Date.parse(serverTime || '');
  const [, tick] = useState(0);
  const active = Number.isFinite(target);
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => tick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return active ? Math.max(0, Math.ceil((target - Date.now() - serverOffsetMs) / 1000)) : null;
}
