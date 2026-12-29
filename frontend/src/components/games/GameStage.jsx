import { useEffect, useRef, useState } from 'react';
import { CoinBurst, buzz, prefersStill, winSize } from './winEffects.jsx';

const SYMBOLS = Object.freeze([
  { id: 'coin', name: 'Coin', asset: 'icon.gold.v1' },
  { id: 'sword', name: 'Sword', asset: 'icon.attack-sword.v1' },
  { id: 'shield', name: 'Shield', asset: 'icon.defense-shield.v1' },
  { id: 'crown', name: 'Crown', asset: 'icon.royal-currency.v1' },
]);
const REEL_STOPS = Object.freeze([160, 420, 720]);
const COIN_LANDS = 640;

function Art({ id, assets }) {
  const asset = assets.find((candidate) => candidate.id === id);
  return asset ? <img src={asset.src} alt="" data-visual-asset-id={asset.id} draggable="false" /> : null;
}

const symbolOf = (id) => SYMBOLS.find((symbol) => symbol.id === id) || SYMBOLS[0];
const slotsLine = (reels) => new Set(reels).size === 1 ? `Three ${symbolOf(reels[0]).name}s`
  : new Set(reels).size === 2 ? 'A pair, wager back' : 'No match';

/** How many parts of the result are on the table. A result already there when the card opened is simply shown. */
function useReveal(play, times) {
  const [shown, setShown] = useState({ id: play?.id, step: play ? times.length : 0 });
  const first = useRef(play?.id);
  useEffect(() => {
    if (!play?.id || play.id === first.current) return undefined;
    first.current = play.id;
    if (prefersStill()) { setShown({ id: play.id, step: times.length }); return undefined; }
    setShown({ id: play.id, step: 0 });
    const timers = times.map((time, index) => window.setTimeout(() => { setShown({ id: play.id, step: index + 1 }); buzz(); }, time));
    return () => { for (const timer of timers) window.clearTimeout(timer); };
  }, [play?.id, times]);
  return shown.id === play?.id ? shown.step : 0;
}

const COIN_TIMES = Object.freeze([COIN_LANDS]);

/**
 * The table for Coinflip and Slots. It starts moving on the tap and stops on
 * what the server answered; nothing here picks, hints at, or delays a result.
 */
export function GameStage({ game, result, playing, assets, onSettled }) {
  const play = result?.flip || result?.spin || null;
  const times = game === 'slots' ? REEL_STOPS : COIN_TIMES;
  const step = useReveal(play, times);
  const settled = Boolean(play) && !playing && step >= times.length;
  const size = settled ? winSize({ wager: Number(play.wager), payout: Number(play.payoutGold) }) : null;
  const opened = useRef(play?.id);
  const fresh = play?.id !== opened.current;
  useEffect(() => {
    if (!settled) return;
    onSettled?.();
    if (size && fresh) buzz(size);
  }, [settled, play?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const delta = Number(play?.payoutGold || 0) - Number(play?.wager || 0);
  const crowns = play?.outcome === 'jackpot';
  const landed = game === 'slots' ? (crowns ? 'Jackpot' : slotsLine(play?.reels || [])) : `Landed ${play?.result}`;
  return <div className={`game-stage${size ? ` is-win is-${size}` : ''}`} data-testid="game-stage" data-settled={settled || undefined}>
    {game === 'slots'
      ? <div className="game-reels" role="img" aria-label={settled ? play.reels.join(', ') : 'Slot reels'}>{[0, 1, 2].map((index) => {
        const stopped = play && !playing && step > index;
        const turning = playing || (play && step <= index);
        const symbol = stopped ? symbolOf(play.reels[index]) : SYMBOLS[(index + 3) % SYMBOLS.length];
        const paying = settled && play.reels.filter((reel) => reel === play.reels[index]).length === 3;
        return <span key={index} className={`game-reel${turning ? ' is-turning' : stopped && fresh ? ' is-stopped' : ''}${paying ? ' is-paying' : ''}`}><span>{turning ? [...SYMBOLS, SYMBOLS[0]].map((entry, place) => <Art key={place} id={entry.asset} assets={assets} />) : <Art id={symbol.asset} assets={assets} />}</span></span>;
      })}</div>
      : <div className={`game-coin${playing ? ' is-turning' : play && fresh ? ' is-landing' : ''}${!playing && play?.result === 'tails' ? ' is-tails' : ''}`} key={playing ? 'turning' : play?.id || 'idle'} role="img" aria-label={settled ? play.result : 'Coin'}><span><i><Art id="icon.royal-currency.v1" assets={assets} /></i><i><Art id="icon.attack-sword.v1" assets={assets} /></i></span></div>}
    {settled
      ? <p className="game-stage__line" role="status" data-testid="gambling-last-result"><strong>{landed}</strong><b>{delta > 0 ? '+' : delta < 0 ? '−' : '±'}{Math.abs(delta)} Gold</b></p>
      : <p className="game-stage__line">{playing || play ? null : game === 'slots' ? 'Three of a kind pays 2 to 6 times your wager.' : 'Call it right and double your wager.'}</p>}
    {size && fresh ? <CoinBurst key={`burst-${play.id}`} size={size} /> : null}
  </div>;
}
