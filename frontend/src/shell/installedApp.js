import { useSyncExternalStore } from 'react';

const AWAY_MS = 20_000;
const LOOK_AGAIN_MS = 5 * 60_000;

let ready = false;
let lookedAt = 0;
const listeners = new Set();
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

/** True once a newer version is on the phone and only a restart is missing. */
export const useNewVersion = () => useSyncExternalStore(subscribe, () => ready);

/** For a game that stayed open while its server was away: it may have been updated. */
export function lookForNewVersion(now = Date.now()) {
  if (now - lookedAt < LOOK_AGAIN_MS) return;
  lookedAt = now;
  navigator.serviceWorker?.controller?.postMessage({ type: 'look-for-newer' });
}

/** Keeps the game's files on the phone, and moves to a newer version when that interrupts nobody. */
export function startInstalledApp() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  let touched = false;
  let hiddenAt = null;
  const touch = () => { touched = true; };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, touch, { once: true, capture: true });
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type !== 'new-version') return;
    // The files are already here, so before the first touch this is only a blink.
    if (!touched) { window.location.reload(); return; }
    ready = true;
    for (const listener of listeners) listener();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (ready && hiddenAt !== null && Date.now() - hiddenAt > AWAY_MS) window.location.reload();
  });
  const register = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
  // After the first screen, so it never competes with it.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
  window.setTimeout(() => { try { sessionStorage.removeItem('threadbound.restarted'); } catch { /* Private mode. */ } }, 10_000);
}
