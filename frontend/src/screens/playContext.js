import { createContext, useContext, useSyncExternalStore } from 'react';

/** What any screen or chat card needs from the play frame. */
export const PlayContext = createContext({ route: { view: 'home' }, navigate: () => {}, back: () => {}, shell: null, homeActive: true });
export const usePlay = () => useContext(PlayContext);

/** Fights already in the chat, by battle id, so one can open full screen. */
const fights = new Map();
const listeners = new Set();
let revision = 0;

export function rememberFight(id, fight) {
  if (!id || fights.get(id)?.replay === fight.replay) return;
  fights.set(id, fight);
  revision += 1;
  for (const listener of listeners) listener();
}

export function useFight(id) {
  useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => revision);
  return fights.get(id) || null;
}
