import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatDuration, useSecondsUntil } from '../../shell/countdown.js';
import { CoinBurst, buzz, winSize } from './winEffects.jsx';
import { PanelButton, StateMessage } from '../common/RichCard.jsx';

const CARD_SUITS = Object.freeze({ C: '♣', D: '♦', H: '♥', S: '♠' });

function PlayingCard({ code, hidden = false, testId, deal = null, turn = false, waiting = false, label = 'Hidden dealer card' }) {
  const dealt = deal === null ? {} : { style: { '--deal': deal } };
  const moving = deal === null ? '' : turn ? ' is-turned' : ' is-dealt';
  if (hidden) return <span {...dealt} className={`shell-playing-card shell-playing-card--back${moving}${waiting ? ' is-waiting' : ''}`} data-testid={testId} aria-label={label}>?</span>;
  const value = String(code || '').trim().toUpperCase();
  const rank = value.slice(0, -1) || '?';
  const suit = CARD_SUITS[value.slice(-1)] || '•';
  const red = value.endsWith('D') || value.endsWith('H');
  return <span {...dealt} className={`shell-playing-card${red ? ' is-red' : ''}${moving}`} data-testid={testId} data-card-code={value} aria-label={`${rank} ${suit}`}>{rank}<small>{suit}</small></span>;
}

function outcomeTone(round, active) {
  if (active) return 'is-neutral';
  const delta = Number(round?.payoutGold || 0) - Number(round?.wager || 0);
  return delta > 0 ? 'is-win' : delta < 0 ? 'is-loss' : 'is-push';
}

/** Told which of the player's hands have their buttons in view, so the Resume bar does not offer a hand already on the table. */
export const TableInView = createContext(() => {});

function useTableInView(roundId, own) {
  const report = useContext(TableInView);
  const ref = useRef(null);
  // Before the first paint: the next card of a hand takes over from the last one without a gap.
  useLayoutEffect(() => {
    if (!own || !roundId) return undefined;
    report(ref, roundId);
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([seen]) => report(ref, seen.isIntersecting ? roundId : null), { threshold: .5 });
    if (ref.current) observer?.observe(ref.current);
    return () => { observer?.disconnect(); report(ref, null); };
  }, [roundId, own, report]);
  return ref;
}

const NEW_BUTTONS_REST_MS = 350;

/** Four cards on the way, face down. Nothing is known yet, so nothing is hinted at. */
export function BlackjackDealing({ wager = 0, carriedGold = 0, actorName = 'Player' }) {
  return <section className="shell-gambling-surface shell-blackjack-surface is-dealing" data-testid="blackjack-dealing" role="status" aria-label="Dealing">
    <div className="shell-gambling-balance"><span>BLACKJACK · DEALING</span><strong>{carriedGold} Gold carried</strong></div>
    <div className="stream-outcome-banner shell-gambling-outcome is-neutral"><span>NEW HAND</span><strong>{actorName}'s hand</strong><b>{wager} GOLD WAGER</b></div>
    <div className="shell-blackjack-hands">{['Dealer', 'You'].map((seat, row) => <div className="shell-blackjack-hand" key={seat}><div className="shell-gambling-label"><span>{seat}</span><strong>&nbsp;</strong></div>
      <div className="shell-playing-card-row" aria-hidden="true">{[0, 1].map((index) => <PlayingCard key={index} hidden deal={index + (row ? 0 : 2)} />)}</div></div>)}</div>
    <div className="shell-gambling-meta"><span>Wager <strong>{wager} Gold</strong></span></div>
    <span className="blackjack-time" />
    <div className="shell-card-actions" aria-hidden="true"><PanelButton primary disabled>Hit</PanelButton><PanelButton disabled>Stand</PanelButton></div>
  </section>;
}

export function BlackjackSurface({ state, actorName = 'Player', canAct = false, onAction = () => {}, busy = false, testIdPrefix = 'shared-blackjack', fresh = false }) {
  const round = state?.round || state || null;
  const size = fresh && canAct && round && round.status !== 'active' ? winSize({ wager: Number(round.wager), payout: Number(round.payoutGold) }) : null;
  useEffect(() => { if (size) buzz(size); }, [size]);
  // The tap moves the table at once: a card slides in face down, and only the server's answer turns it over.
  const [asked, setAsked] = useState(null);
  useEffect(() => { if (!busy) setAsked(null); }, [busy, round?.id, round?.playerHand?.length, round?.status]);
  const ask = (action) => { setAsked(action.split(' ')[0]); onAction(action); };
  const secondsLeft = useSecondsUntil(round?.status === 'active' ? round.expiresAt : null);
  const actionsRef = useTableInView(round?.id, canAct && asked !== 'blackjack');
  // Hit and Deal again share one spot. When they swap, a double tap must not play the second one too.
  const [resting, setResting] = useState(fresh && canAct && (round?.status !== 'active' || round.playerHand?.length === 2));
  useEffect(() => {
    if (!resting) return undefined;
    const timer = window.setTimeout(() => setResting(false), NEW_BUTTONS_REST_MS);
    return () => window.clearTimeout(timer);
  }, [resting]);
  const still = busy || resting;
  if (asked === 'blackjack') return <BlackjackDealing wager={round?.wager} carriedGold={state?.carriedGold ?? 0} actorName={actorName} />;
  if (!round) return <StateMessage title="Blackjack is ready" copy="Choose a wager to deal a hand." />;
  const active = round.status === 'active';
  const dealerCards = round.dealerHand || [];
  const delta = Number(round.payoutGold || 0) - Number(round.wager || 0);
  const tone = outcomeTone(round, active);
  const playerCards = round.playerHand || [];
  // Only the cards that are new on the table fly in: the first deal, a card just drawn, or the dealer's reveal.
  const playerDeal = (index) => !fresh ? null : playerCards.length === 2 && (active || dealerCards.length <= 2) ? index : active && index === playerCards.length - 1 ? 0 : null;
  const dealerDeal = (index) => !fresh ? null : active ? (playerCards.length === 2 ? index + 2 : null) : index > 0 ? index - 1 : null;
  const ownerPrompt = active && canAct ? 'Choose Hit or Stand' : active ? `${actorName} is choosing · view only` : '';
  return (
    <section className={`shell-gambling-surface shell-blackjack-surface shared-blackjack-surface ${active ? 'is-active' : 'is-result'}`} data-testid={`${testIdPrefix}-${active ? 'active' : 'result'}`} data-round-id={round.id || undefined}>
      <div className="shell-gambling-balance"><span>BLACKJACK · {active ? 'OPEN HAND' : 'RESULT'}</span><strong>{state?.carriedGold ?? 0} Gold carried</strong></div>
      <div className={`stream-outcome-banner shell-gambling-outcome ${tone}`}><span>{active ? 'LIVE HAND' : String(round.outcome || 'resolved').toUpperCase()}</span><strong>{active ? `${actorName}'s hand` : delta > 0 ? `${actorName} won` : delta < 0 ? `${actorName} lost` : 'Push'}</strong><b>{active ? `${round.wager} GOLD WAGER` : `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${Math.abs(delta)} GOLD`}</b>{size ? <CoinBurst size={size} /> : null}</div>
      <div className="shell-blackjack-hands">
        <div className="shell-blackjack-hand"><div className="shell-gambling-label"><span>Dealer</span><strong>{round.dealerScore}{round.dealerHiddenCardCount ? '+' : ''}</strong></div><div className="shell-playing-card-row">{dealerCards.map((card, index) => <PlayingCard key={`${card}-${index}`} code={card} testId={`${testIdPrefix}-dealer-card-${index}`} deal={dealerDeal(index)} />)}{Array.from({ length: round.dealerHiddenCardCount || 0 }, (_, index) => <PlayingCard key={`hidden-${index}`} hidden testId={`${testIdPrefix}-dealer-card-hidden-${index}`} deal={dealerDeal(dealerCards.length + index)} waiting={asked === 'stand'} />)}</div></div>
        <div className="shell-blackjack-hand"><div className="shell-gambling-label"><span>{canAct ? 'You' : actorName}</span><strong>{round.playerScore}</strong></div><div className="shell-playing-card-row">{playerCards.map((card, index) => <PlayingCard key={`${card}-${index}`} code={card} testId={`${testIdPrefix}-player-card-${index}`} deal={playerDeal(index)} turn={active && playerCards.length > 2} />)}{asked === 'hit' ? <PlayingCard hidden deal={0} testId={`${testIdPrefix}-drawing`} label="Drawing a card" /> : null}</div></div>
      </div>
      <div className="shell-gambling-meta"><span>Wager <strong>{round.wager} Gold</strong></span><span>{active ? ownerPrompt : <>Paid <strong>{round.payoutGold ?? 0} Gold</strong></>}</span></div>
      {/* Always there, so the buttons below never move when a hand ends. */}
      <span className="blackjack-time" data-testid={active ? `${testIdPrefix}-time` : undefined}>{!active || secondsLeft === null ? null : secondsLeft > 0 ? `Stands automatically in ${formatDuration(secondsLeft)}` : 'Time is up. Standing…'}</span>
      {canAct ? <div className="shell-card-actions" ref={actionsRef}>{active ? <><PanelButton primary disabled={still} onClick={() => ask('hit')} testId={`${testIdPrefix}-hit`}>Hit</PanelButton><PanelButton disabled={still} onClick={() => ask('stand')} testId={`${testIdPrefix}-stand`}>Stand</PanelButton></> : <><PanelButton primary disabled={still} onClick={() => ask(`blackjack ${round.wager}`)} testId={`${testIdPrefix}-play`}>Deal again · {round.wager} Gold</PanelButton><PanelButton disabled={still} onClick={() => onAction('blackjack')} testId={`${testIdPrefix}-change-wager`}>Change wager</PanelButton></>}</div> : null}
    </section>
  );
}

export { PlayingCard };
