import { useEffect, useRef, useState } from 'react';
import { PanelButton, RichCard } from '../common/RichCard.jsx';
import { BlackjackSurface } from './BlackjackSurface.jsx';
import { GameStage } from './GameStage.jsx';
import { useCountUp } from './winEffects.jsx';
import './gambling-panel.css';

const GAMES = Object.freeze([
  { id: 'blackjack', name: 'Blackjack', hint: 'Hit or stand' },
  { id: 'coinflip', name: 'Coinflip', hint: 'Heads or tails' },
  { id: 'slots', name: 'Slots', hint: 'Spin three reels' },
]);
const CHIPS = Object.freeze([1, 5, 10, 25, 50, 100]);

function WagerPicker({ wager, gold, onChange, busy }) {
  return <div className="wager-picker">
    <div className="wager-picker__chips" role="group" aria-label="Wager">
      {CHIPS.map((chip) => <button key={chip} type="button" aria-pressed={Number(wager) === chip} disabled={busy || chip > gold} onClick={() => onChange(String(chip))} data-testid={`wager-chip-${chip}`}>{chip}</button>)}
    </div>
    <label className="wager-picker__custom">Custom wager<input value={wager} inputMode="numeric" pattern="[0-9]*" maxLength={7} onChange={(event) => onChange(event.target.value.replace(/[^0-9]/g, ''))} data-testid="wager-custom" /></label>
  </div>;
}

/**
 * Tappable Gold games. `data.game` picks the open game, `data.result` is the last
 * Coinflip or Slots response, and `blackjack` is the player's open hand if any.
 */
export function GamblingPanel({ data, blackjack, dashboard, onCommand, onPlay, assets = [], busy = false }) {
  const [game, setGame] = useState(GAMES.some(({ id }) => id === data?.game) ? data.game : null);
  const [wager, setWager] = useState(String(data?.wager || 1));
  const gold = Number(dashboard?.character?.gold || 0);
  const amount = Number(wager);
  const hand = blackjack?.round?.status === 'active' ? blackjack : null;
  const problem = !Number.isInteger(amount) || amount < 1 ? 'Enter a wager of at least 1 Gold.'
    : amount > gold ? `You only have ${gold} Gold.` : null;
  const blocked = busy || Boolean(problem);
  const result = data?.result?.[game];
  const resultId = (result?.flip || result?.spin)?.id || null;
  // The table moves from the tap, and the purse keeps its old total until the result is on it.
  const [playing, setPlaying] = useState(false);
  const [settledId, setSettledId] = useState(resultId);
  const purse = useRef(gold);
  if (!playing && settledId === resultId) purse.current = gold;
  const shownGold = useCountUp(purse.current);
  const start = async (command) => {
    setPlaying(true);
    try { await onPlay(command); } finally { setPlaying(false); }
  };
  const stage = game === 'blackjack' ? null : <GameStage key={game} game={game} result={result} playing={playing} assets={assets} onSettled={() => setSettledId(resultId)} />;
  // The card grows when a game opens or a result lands; keep its buttons in view.
  const endRef = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [game, hand?.round?.id]);

  const play = game === 'blackjack' && hand
    ? <BlackjackSurface state={hand} actorName={dashboard?.character?.displayName} canAct onAction={onCommand} busy={busy} testIdPrefix="resume-blackjack" />
    : gold < 1 ? <div className="gambling-empty">{stage}<p>You have no Gold to wager. Hunt to earn some.</p><PanelButton primary disabled={busy} onClick={() => onCommand('hunt')}>Hunt</PanelButton></div>
      : <>
        {stage}
        <WagerPicker wager={wager} gold={gold} onChange={setWager} busy={busy} />
        {problem ? <p className="gambling-problem" role="status" data-testid="wager-problem">{problem}</p> : null}
        <div className="gambling-play">
          {game === 'blackjack' ? <PanelButton primary disabled={blocked} onClick={() => onPlay(`blackjack ${amount}`)} testId="blackjack-deal">Deal · {amount || 0} Gold</PanelButton> : null}
          {game === 'coinflip' ? ['heads', 'tails'].map((side) => <PanelButton key={side} primary disabled={blocked} onClick={() => start(`coinflip ${amount} ${side}`)} testId={`coinflip-${side}`}>{side === 'heads' ? 'Heads' : 'Tails'} · {amount || 0} Gold</PanelButton>) : null}
          {game === 'slots' ? <PanelButton primary disabled={blocked} onClick={() => start(`slots ${amount}`)} testId="slots-spin">{result ? 'Spin again' : 'Spin'} · {amount || 0} Gold</PanelButton> : null}
        </div>
      </>;

  return <RichCard kind="gambling" kicker={`GAMES · ${shownGold} GOLD`} title={game ? GAMES.find(({ id }) => id === game).name : 'Choose a Gold game'} testId="gambling-rich-card" className="gambling-panel">
    <div className="gambling-games" role="group" aria-label="Games">{GAMES.map((option) => <button key={option.id} type="button" aria-pressed={game === option.id} disabled={busy} onClick={() => setGame(option.id)} data-testid={`game-${option.id}`}><strong>{option.name}</strong><small>{option.id === 'blackjack' && hand ? 'Hand open' : option.hint}</small></button>)}</div>
    {game ? play : null}
    <span ref={endRef} className="gambling-panel__end" />
  </RichCard>;
}
