import { getTeam, teamFrom } from '../api/play.js';
import { prepareView } from '../screens/useRemoteView.js';
import { resolveShellAsset } from './presentation.js';

const fetched = new Set();
const whenIdle = (work) => (window.requestIdleCallback ? window.requestIdleCallback(work, { timeout: 4000 }) : window.setTimeout(work, 1200));

/**
 * Fetches what the next taps will need while the phone has nothing to do: the
 * art of every monster a Hunt here can bring, and the Team screen.
 */
export function getReady({ areas, assets }) {
  if (!assets?.length || navigator.connection?.saveData) return;
  whenIdle(() => {
    for (const monster of areas?.currentAreaContent?.wildlife || []) {
      const src = resolveShellAsset(monster, assets, ['mob', 'boss'])?.src;
      if (!src || fetched.has(src)) continue;
      fetched.add(src);
      new Image().src = src;
    }
    prepareView('team', getTeam, teamFrom);
  });
}
