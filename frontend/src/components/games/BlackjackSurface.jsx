import { useEffect } from 'react';
import { compactText } from '../../shell/presentation.js';
import { formatDuration, useSecondsUntil } from '../../shell/countdown.js';
import { CoinBurst, buzz, winSize } from './winEffects.jsx';
import { PanelButton, StateMessage } from '../common/RichCard.jsx';

const CARD_SUITS = Object.freeze({ C: '♣', D: '♦', H: '♥', S: '♠' });

function PlayingCard({ code, hidden = false, testId, deal = null }) {
  const dealt = deal === null ? {} : { style: { '--deal': deal } };
  const moving = deal === null ? '' : ' is-dealt';
  if (hidden) return <span {...dealt} className={`shell-playing-card shell-playing-card--back${moving}`} data-testid={testId} aria-label="Hidden dealer card">?</span>;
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

export function BlackjackSurface({ state, actorName = 'Player', canAct = false, onAction = () => {}, busy = false, testIdPrefix = 'shared-blackjack', fresh = false }) {
  const round = state?.round || state || null;
  const size = fresh && canAct && round && round.status !== 'active' ? winSize({ wager: Number(round.wager), payout: Number(round.payoutGold) }) : null;
  useEffect(() => { if (size) buzz(size); }, [size]);
  const secondsLeft = useSecondsUntil(round?.status === 'active' ? round.expiresAt : null);
  if (!round) return <StateMessage title="Blackjack is ready" copy="Choose a wager to deal a hand." />;
  const active = round.status === 'active';
  const dealerCards = round.dealerHand || [];
  const delta = Number(round.payoutGold || 0) - Number(round.wager || 0);
  const tone = outcomeTone(round, active);
  const playerCards = round.playerHand || [];
  // Only the cards that are new on the table fly in: the first deal, a card just drawn, or the dealer's reveal.
  const playerDeal = (index) => !fresh ? null : playerCards.length === 2 && (active || dealerCards.length <= 2) ? index : active && index === playerCards.length - 1 ? 0 : null;
  const dealerDeal = (index) => !fresh ? null : active ? (playerCards.length === 2 ? index + 2 : null) : index > 0 ? index - 1 : null;
  const ownerPrompt = active && canAct ? 'Choose Hit or Stand' : active ? `${actorName} is choosing · view only` : 'This hand is resolved for everyone';
  return (
    <section className={`shell-gambling-surface shell-blackjack-surface shared-blackjack-surface ${active ? 'is-active' : 'is-result'}`} data-testid={`${testIdPrefix}-${active ? 'active' : 'result'}`} data-round-id={round.id || undefined}>
      <div className="shell-gambling-balance"><span>BLACKJACK · {active ? 'OPEN HAND' : 'RESULT'}</span><strong>{state?.carriedGold ?? 0} Gold carried</strong></div>
      <div className={`stream-outcome-banner shell-gambling-outcome ${tone}`}><span>{active ? 'LIVE HAND' : String(round.outcome || 'resolved').toUpperCase()}</span><strong>{active ? `${actorName}'s hand` : delta > 0 ? `${actorName} won` : delta < 0 ? `${actorName} lost` : 'Push'}</strong><b>{active ? `${round.wager} GOLD WAGER` : `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${Math.abs(delta)} GOLD`}</b>{size ? <CoinBurst size={size} /> : null}</div>
      <div className="shell-blackjack-hands">
        <div className="shell-blackjack-hand"><div className="shell-gambling-label"><span>Dealer</span><strong>{round.dealerScore}{round.dealerHiddenCardCount ? '+' : ''}</strong></div><div className="shell-playing-card-row">{dealerCards.map((card, index) => <PlayingCard key={`${card}-${index}`} code={card} testId={`${testIdPrefix}-dealer-card-${index}`} deal={dealerDeal(index)} />)}{Array.from({ length: round.dealerHiddenCardCount || 0 }, (_, index) => <PlayingCard key={`hidden-${index}`} hidden testId={`${testIdPrefix}-dealer-card-hidden-${index}`} deal={dealerDeal(dealerCards.length + index)} />)}</div></div>
        <div className="shell-blackjack-hand"><div className="shell-gambling-label"><span>{canAct ? 'You' : actorName}</span><strong>{round.playerScore}</strong></div><div className="shell-playing-card-row">{playerCards.map((card, index) => <PlayingCard key={`${card}-${index}`} code={card} testId={`${testIdPrefix}-player-card-${index}`} deal={playerDeal(index)} />)}</div></div>
      </div>
      <div className="shell-gambling-meta"><span>Wager <strong>{round.wager} Gold</strong></span><span>{active ? ownerPrompt : <>Outcome <strong>{compactText(round.outcome, 'resolved')}</strong> · payout <strong>{round.payoutGold ?? 0} Gold</strong></>}</span></div>
      {active && secondsLeft !== null ? <span className="blackjack-time" data-testid={`${testIdPrefix}-time`}>{secondsLeft > 0 ? `Stands automatically in ${formatDuration(secondsLeft)}` : 'Time is up. Standing…'}</span> : null}
      {canAct ? <div className="shell-card-actions">{active ? <><PanelButton primary disabled={busy} onClick={() => onAction('hit')} testId={`${testIdPrefix}-hit`}>Hit</PanelButton><PanelButton disabled={busy} onClick={() => onAction('stand')} testId={`${testIdPrefix}-stand`}>Stand</PanelButton></> : <><PanelButton primary disabled={busy} onClick={() => onAction(`blackjack ${round.wager}`)} testId={`${testIdPrefix}-play`}>Deal again · {round.wager} Gold</PanelButton><PanelButton disabled={busy} onClick={() => onAction('blackjack')} testId={`${testIdPrefix}-change-wager`}>Change wager</PanelButton></>}</div> : null}
    </section>
  );
}

export { PlayingCard };
