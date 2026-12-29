const AWAY_MS = 20_000;

/** Keeps the game's files on the phone, and moves to a newer version when that interrupts nobody. */
export function startInstalledApp() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  let touched = false;
  let waiting = false;
  let hiddenAt = null;
  const touch = () => { touched = true; };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, touch, { once: true, capture: true });
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type !== 'new-version') return;
    // The files are already here, so before the first touch this is only a blink.
    if (touched) waiting = true;
    else window.location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (waiting && hiddenAt !== null && Date.now() - hiddenAt > AWAY_MS) window.location.reload();
  });
  const register = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
  // After the first screen, so it never competes with it.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
  window.setTimeout(() => { try { sessionStorage.removeItem('threadbound.restarted'); } catch { /* Private mode. */ } }, 10_000);
}
