import { openPlayView } from '../../screens/playRoute.js';
import './next-step.css';

const PLACES = Object.freeze({
  hire: ['Team', { view: 'team' }], wear: ['Bag', { view: 'bag' }], quest: ['Quests', { view: 'town', place: 'quests' }], dungeon: ['Dungeons', { view: 'dungeon' }],
});

/** What a new player does next, until their first Dungeon. Always the same height, so it never moves the chat. */
export function NextStep({ step, busy, onHunt }) {
  if (!step) return null;
  const [label, place] = PLACES[step.id] || ['Hunt', null];
  return <button type="button" className="next-step" data-testid="next-step" data-step={step.id} disabled={busy} onClick={() => (place ? openPlayView(place) : onHunt())}>
    <span><strong>{step.title}</strong><small>{step.detail}</small></span><b>{label}</b>
  </button>;
}
