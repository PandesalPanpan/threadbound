import { useMemo } from 'react';
import { groundMarkup } from '../../battle/battleArt.js';
import { Figure } from '../../screens/ui.jsx';
import './hunt-waiting.css';

/**
 * The Hero sets off on the tap, while the server decides the fight. It gives
 * nothing away: the monster, the result and the loot all come with the reply.
 */
export function HuntWaiting({ hero, full = false }) {
  const ground = useMemo(() => ({ __html: groundMarkup('field') }), []);
  return <section className={`hunt-waiting${full ? ' is-full' : ''}`} data-testid="hunt-waiting" role={full ? 'status' : undefined}>
    <div className="hunt-waiting__ground" aria-hidden="true" dangerouslySetInnerHTML={ground} />
    <div className="hunt-waiting__field" aria-hidden="true" />
    <div className="hunt-waiting__hero" aria-hidden="true"><Figure entity={hero} size={full ? 190 : 128} /></div>
    <strong>On the hunt…</strong>
  </section>;
}
