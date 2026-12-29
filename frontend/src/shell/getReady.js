import { getCodex } from '../api/client.js';
import { getTeam, teamFrom } from '../api/play.js';
import { writeCodex } from './codexKept.js';
import { prepareView } from '../screens/useRemoteView.js';
import { resolveShellAsset } from './presentation.js';

const fetched = new Set();
let codexAsked = false;
const whenIdle = (work) => (window.requestIdleCallback ? window.requestIdleCallback(work, { timeout: 4000 }) : window.setTimeout(work, 1200));

/**
 * Fetches what the next taps will need while the phone has nothing to do: the
 * art of every monster a Hunt here can bring, the Team screen, and the Codex.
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
    if (codexAsked) return;
    codexAsked = true;
    // Later than the rest, once the last screen it belongs to has been kept.
    window.setTimeout(() => { getCodex().then((result) => writeCodex(result)).catch(() => {}); }, 4000);
  });
}
