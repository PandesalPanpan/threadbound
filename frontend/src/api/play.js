import { sendOwn } from '../shell/liveChanges.js';
import { api, commandKey } from './client.js';

/**
 * Client for the Team, Dungeon-run, and Auto-hunt contract in
 * `docs/AUTOBATTLER_RUNS.md`. Nothing here invents a response: a failed or
 * missing endpoint reaches the screen as an error with a plain message.
 */

const segment = (value) => encodeURIComponent(String(value));

async function mutate(path, body = {}) {
  const key = commandKey('play');
  const options = { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(body) };
  return sendOwn(key, async () => {
    try {
      return await api(path, options);
    } catch (error) {
      // No status means the reply never arrived. The same key makes one retry safe.
      if (error.status !== undefined) throw error;
      return api(path, options);
    }
  });
}

export const getTeam = () => api('/api/team');
export const hireFighter = (offerId) => mutate('/api/team/hire', { offerId });
export const dismissFighter = (fighterId) => mutate('/api/team/dismiss', { fighterId });
export const equipFighter = (fighterId, itemId) => mutate('/api/team/equip', { fighterId, itemId });
export const unequipFighter = (fighterId, slot) => mutate('/api/team/unequip', { fighterId, slot });
export const saveFormation = (placements) => mutate('/api/team/formation', { placements });

export const getActiveRun = () => api('/api/dungeon-runs/active');
/** Also answers for a finished run, which `active` no longer knows about. */
export const getRun = (runId) => api(`/api/dungeon-runs/${segment(runId)}`);
export const getRunPreview = (dungeonId) => api(`/api/dungeon-runs/preview/${segment(dungeonId)}`);
export const startRun = (dungeonId, level = 1) => mutate('/api/dungeon-runs', { dungeonId, level });

export const RUN_ACTIONS = Object.freeze(['move', 'formation', 'ready', 'fight', 'card', 'buy', 'rest', 'event', 'potion', 'heal', 'continue', 'leave']);

/** Every run command carries the version the player was looking at. */
export function runCommand(run, action, body = {}) {
  if (!RUN_ACTIONS.includes(action)) throw new Error(`Unknown run action: ${action}`);
  return mutate(`/api/dungeon-runs/${segment(run.id)}/${action}`, { version: run.version, ...body });
}

export const getAutoHunt = () => api('/api/auto-hunt');
export const startAutoHunt = (settings) => mutate('/api/auto-hunt', settings);
export const stopAutoHunt = () => mutate('/api/auto-hunt/stop');

export const getRaid = () => api('/api/raid');
export const attackRaid = (raidId) => mutate(`/api/raid/${segment(raidId)}/attack`);
export const openRaidChest = (raidId) => mutate(`/api/raid/${segment(raidId)}/chest`);

/** The view inside a reply, whether the server sends it bare or under a name. */
export const teamFrom = (payload) => payload?.team?.fighters ? payload.team : payload?.fighters ? payload : null;
export const runFrom = (payload) => (payload && 'run' in payload ? payload.run : payload?.id && payload?.map ? payload : null);

const looksLikeProse = (message) => Boolean(message) && !/[<>{}]|^Request failed/.test(message) && message.length < 220;

/** What to tell the player when a request fails. */
export function explainFailure(error, subject = 'This') {
  if (error?.status === 401) return { title: 'You are signed out', copy: 'Sign in again to carry on. Nothing was lost.', retry: false };
  if (error?.status === 404) return { title: `${subject} isn't open yet`, copy: 'This part of the game is not running here right now. You can still Hunt, visit Town, and use your Bag.', retry: true };
  if (error?.status === undefined) return { title: "Can't reach the game", copy: 'Check your connection, then try again.', retry: true };
  if (error.status >= 500) return { title: 'Something broke on our side', copy: 'Your last saved progress is safe. Try again in a moment.', retry: true };
  return { title: 'That did not work', copy: looksLikeProse(error.message) ? error.message : 'Try again in a moment.', retry: true };
}
