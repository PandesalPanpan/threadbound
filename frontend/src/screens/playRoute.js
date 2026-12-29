import { useCallback, useEffect, useState } from 'react';

export const PLAY_VIEWS = Object.freeze(['home', 'team', 'dungeon', 'town', 'bag', 'profile', 'fight', 'auto-hunt', 'news', 'raid']);

/** Reads the open screen from the address. Unknown views fall back to Home. */
export function parseRoute(search = '') {
  const params = new URLSearchParams(search);
  const view = PLAY_VIEWS.includes(params.get('view')) ? params.get('view') : 'home';
  return { view, place: params.get('place') || null, id: params.get('id') || null };
}

export function routeSearch({ view = 'home', place = null, id = null } = {}) {
  const params = new URLSearchParams();
  if (view !== 'home') params.set('view', view);
  if (place) params.set('place', place);
  if (id) params.set('id', id);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** Opens a screen from code outside the play frame, such as the Resume bar. */
export function openPlayView(target) {
  window.history.pushState({ play: true, from: window.location.search }, '', `${window.location.pathname}${routeSearch(target)}`);
  window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
}

/** The one way into the current Dungeon run, or the Dungeon list when there is none. */
export const openDungeonRun = () => openPlayView({ view: 'dungeon' });

export const openAutoHunt = () => openPlayView({ view: 'auto-hunt' });

/** Screens live in the address, so Back, refresh, and shared links all work. */
export function usePlayRoute() {
  const [route, setRoute] = useState(() => parseRoute(window.location.search));
  useEffect(() => {
    const follow = () => setRoute(parseRoute(window.location.search));
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);
  const navigate = useCallback((next, { replace = false } = {}) => {
    const target = typeof next === 'string' ? { view: next } : next;
    const url = `${window.location.pathname}${routeSearch(target)}`;
    if (url === `${window.location.pathname}${window.location.search}`) return;
    window.history[replace ? 'replaceState' : 'pushState']({ play: true, from: window.location.search }, '', url);
    setRoute(parseRoute(routeSearch(target)));
  }, []);
  const back = useCallback((fallback = 'home') => {
    if (window.history.state?.play) window.history.back();
    else navigate(fallback, { replace: true });
  }, [navigate]);
  return { route, navigate, back };
}
