import { getCodex } from '../api/client.js';
import { getTeam, teamFrom } from '../api/play.js';
import { writeCodex } from './codexKept.js';
import { prepareView } from '../screens/useRemoteView.js';
import { resolveShellAsset } from './presentation.js';
import { fetchScenes } from '../world/scenes.js';

const fetched = new Set();
let codexAsked = false;
const whenIdle = (work) => (window.requestIdleCallback ? window.requestIdleCallback(work, { timeout: 4000 }) : window.setTimeout(work, 1200));

/** Fetches art a next tap will draw, while the phone has nothing else to do. */
export function fetchArt(entities, assets, kinds) {
  if (!assets?.length || navigator.connection?.saveData) return;
  const wanted = entities.map((entity) => resolveShellAsset(entity, assets, kinds)?.src).filter((src) => src && !fetched.has(src));
  if (!wanted.length) return;
  for (const src of wanted) fetched.add(src);
  whenIdle(() => { for (const src of new Set(wanted)) new Image().src = src; });
}

/**
 * Fetches what the next taps will need while the phone has nothing to do: the
 * art of every monster a Hunt here can bring, this Area's street, the Team
 * screen, and the Codex.
 */
export function getReady({ areas, assets }) {
  if (!assets?.length || navigator.connection?.saveData) return;
  fetchArt(areas?.currentAreaContent?.wildlife || [], assets, ['mob', 'boss']);
  if (areas?.currentAreaNumber) whenIdle(() => fetchScenes(areas.currentAreaNumber));
  whenIdle(() => {
    prepareView('team', getTeam, teamFrom);
    if (codexAsked) return;
    codexAsked = true;
    // Later than the rest, once the last screen it belongs to has been kept.
    window.setTimeout(() => { getCodex().then((result) => writeCodex(result)).catch(() => {}); }, 4000);
  });
}
