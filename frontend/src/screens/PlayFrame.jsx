import { useEffect, useMemo } from 'react';
import { AutoHuntScreen } from './AutoHuntScreen.jsx';
import { BagScreen } from './BagScreen.jsx';
import { NewsCall, NewsScreen } from './News.jsx';
import { DungeonScreen } from './DungeonScreen.jsx';
import { FightScreen } from './FightScreen.jsx';
import { ProfileScreen } from './ProfileScreen.jsx';
import { RaidScreen } from './RaidScreen.jsx';
import { RunNotice } from './RunNotice.jsx';
import { TeamScreen } from './TeamScreen.jsx';
import { TownScreen } from './TownScreen.jsx';
import { AssetsContext, OwnHeroContext, PlayContext } from './playContext.js';
import { usePlayRoute } from './playRoute.js';
import { Icon, Notice } from './ui.jsx';
import { DuelCalls } from '../world/Duels.jsx';
import { TitleNote } from './HeroStyle.jsx';
import './theme.css';
import './screens.css';

const SCREENS = Object.freeze({ team: TeamScreen, dungeon: DungeonScreen, town: TownScreen, bag: BagScreen, profile: ProfileScreen, fight: FightScreen, 'auto-hunt': AutoHuntScreen, news: NewsScreen, raid: RaidScreen });
const TABS = Object.freeze([
  { view: 'home', label: 'Home', icon: 'icon.campfire.v1' },
  { view: 'team', label: 'Team', icon: 'icon.party.v1' },
  { view: 'dungeon', label: 'Dungeon', icon: 'icon.dungeon.v1' },
  { view: 'town', label: 'Town', icon: 'icon.camp.v1' },
  { view: 'bag', label: 'Bag', icon: 'icon.inventory-bag.v1' },
]);

/**
 * Holds the chat and the full-screen views side by side. The chat stays
 * mounted, so its place, its fights, and its live connection survive a visit
 * to another screen.
 */
export function PlayFrame({ shell, children }) {
  const { route, navigate, back } = usePlayRoute();
  const home = route.view === 'home';
  const Screen = SCREENS[route.view] || null;
  // An error belongs to the screen it happened on.
  useEffect(() => { shell.clearError(); }, [route.view, route.place]);
  const value = useMemo(() => ({ route, navigate, back, shell, homeActive: home }), [route, navigate, back, shell, home]);
  const { id = null, visualAssetId = null } = shell.dashboard?.character || {};
  const ownHero = useMemo(() => ({ id, visualAssetId }), [id, visualAssetId]);
  return <AssetsContext.Provider value={shell.assets}><OwnHeroContext.Provider value={ownHero}><PlayContext.Provider value={value}>
    <div className="play-frame" data-view={route.view} data-mood={route.view === 'dungeon' ? 'dread' : 'camp'}>
      <div className="play-home" hidden={!home}>{children}</div>
      {Screen ? <main className={`play-screen is-${route.view}`} key={`${route.view}-${route.place || ''}`} data-testid={`screen-${route.view}`}>
        {shell.error ? <Notice tone="bad" onClose={shell.clearError} testId="screen-error">{shell.error}</Notice> : null}
        {['town', 'bag'].includes(route.view) ? <RunNotice /> : null}
        <Screen />
      </main> : null}
      <DuelCalls fallback={<NewsCall />} />
      <TitleNote />
      <nav className="play-nav" aria-label="Main">{TABS.map((tab) => { const here = tab.view === route.view || (tab.view === 'home' && ['fight', 'auto-hunt'].includes(route.view)) || (tab.view === 'team' && route.view === 'profile') || (tab.view === 'town' && route.view === 'raid'); return <a key={tab.view} href={tab.view === 'home' ? window.location.pathname : `${window.location.pathname}?view=${tab.view}`} aria-current={here ? 'page' : undefined} data-testid={`nav-${tab.view}`} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return; event.preventDefault(); navigate(tab.view); }}><Icon id={tab.icon} size={30} /><span>{tab.label}</span></a>; })}</nav>
    </div>
  </PlayContext.Provider></OwnHeroContext.Provider></AssetsContext.Provider>;
}
