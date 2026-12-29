import { useCountUp } from '../games/winEffects.jsx';
import { GoalsChip } from '../../screens/DailyGoals.jsx';
import { currentAreaName, goldValue, healthValue } from '../../shell/presentation.js';

export function GameTopBar({ dashboard, areas, connected, onOpen }) {
  const character = dashboard?.character;
  const health = healthValue(character);
  const gold = useCountUp(goldValue(character));
  return (
    <header className="game-shell-topbar">
      <a className="game-shell-brand" href="/game" aria-label="Threadbound Adventure Stream"><span className="game-shell-brand__mark">✦</span><span>Threadbound</span></a>
      <div className="game-shell-location"><strong>{currentAreaName(areas, dashboard)}</strong><span>{dashboard?.activeRun ? 'In a Dungeon' : ''}</span></div>
      <nav className="game-shell-nav" aria-label="Threadbound"><a data-testid="react-nav-play" href="/game" aria-current="page">Play</a><a data-testid="react-nav-codex" href="/codex">Codex</a>{dashboard?.capabilities?.arcWorkshop ? <a data-testid="react-nav-workshop" href="/arc-workshop">Arc Workshop</a> : null}</nav>
      <div className="game-shell-topbar__status">
        <GoalsChip daily={dashboard?.dailyGoals} />
        <button className="game-shell-currency" type="button" onClick={() => onOpen('bank')} aria-label="Open Bank"><span>◈</span>{gold} <small>Gold</small></button>
        <button className="game-shell-health" type="button" onClick={() => onOpen('status')} aria-label="Open Profile" data-testid="game-shell-health"><span className="health-dot" />{health.current}/{health.max}</button>
        <span className={`game-shell-connection${connected ? ' is-live' : ''}`} aria-label={connected ? 'Connected' : 'Reconnecting'}><i />{connected ? 'Live' : 'Connecting'}</span>
      </div>
    </header>
  );
}
