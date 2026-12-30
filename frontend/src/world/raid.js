import { useRef, useSyncExternalStore } from 'react';

const QUIET = Object.freeze({ raid: null, hit: null, hits: Object.freeze([]) });
const TOP = 5;

/**
 * The shared boss, as the live connection tells it. Only what draws the boss
 * listens, so a friend's attack moves one bar and asks the server for nothing.
 */
export function createRaidLive() {
  let heard = QUIET;
  let count = 0;
  const listeners = new Set();
  return {
    receive({ raid, hit }) {
      const latest = hit ? { ...hit, count: (count += 1) } : null;
      const before = heard.raid?.id === raid.id ? heard.hits : QUIET.hits;
      heard = { raid: newestRaid(heard.raid, raid), hit: latest, hits: latest ? [...before.filter((entry) => entry.id !== hit.id), latest] : before };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    now: () => heard,
  };
}

/** Its HP only ever goes down, so of two answers about one boss the lower is the later one. */
export function newestRaid(known, heard) {
  if (!known || !heard) return known || heard;
  if (known.id !== heard.id) return known.id > heard.id ? known : heard;
  return { ...known, hp: Math.min(known.hp, heard.hp), down: known.down || heard.down };
}

export const raidLive = createRaidLive();

/**
 * The boss right now, from what a screen was given and what was heard since.
 * `hits` holds everyone's latest attack on it, and `hit` the last one, unless
 * it landed before this was on the screen.
 */
export function useRaid(known) {
  const heard = useSyncExternalStore(raidLive.subscribe, raidLive.now);
  const missed = useRef(heard.hit).current;
  const raid = newestRaid(known, heard.raid);
  const same = heard.raid && heard.raid.id === raid?.id;
  return { raid, hit: same && heard.hit !== missed ? heard.hit : null, hits: same ? heard.hits : QUIET.hits };
}

/** The top list with the new totals in it. */
export function withHits({ count, top }, hits) {
  const totals = new Map(top.map((helper) => [helper.id, helper]));
  for (const { id, name, level, visualAssetId, damage } of hits) if (damage > (totals.get(id)?.damage || 0)) totals.set(id, { id, name, level, visualAssetId, damage });
  return { count: Math.max(count, ...hits.map((hit) => hit.helpers)), top: [...totals.values()].sort((left, right) => right.damage - left.damage).slice(0, TOP) };
}
