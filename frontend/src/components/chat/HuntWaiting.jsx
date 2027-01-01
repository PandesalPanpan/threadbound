import { GROUND, sceneColor } from '../../battle/battleArt.js';
import { scene } from '../../world/scenes.js';
import { Figure } from '../../screens/ui.jsx';
import './hunt-waiting.css';

/**
 * The Hero sets off on the tap, while the server decides the fight. It gives
 * nothing away: the monster, the result and the loot all come with the reply.
 */
export const SETTING_OFF = Object.freeze({ hunt: 'On the hunt…', adventure: 'Setting out…', duel: 'Into the ring…' });

export function HuntWaiting({ hero, kind = 'hunt', full = false }) {
  const environment = kind === 'duel' ? 'ring' : 'field';
  const backdrop = {
    '--outer': sceneColor(environment),
    '--ground-w': `${GROUND.columns * GROUND.tile}px`,
    '--ground-h': `${GROUND.rows * GROUND.tile}px`,
    backgroundImage: `url("${scene(`ground-${environment}`)}")`,
  };
  return <section data-kind={kind} className={`hunt-waiting${full ? ' is-full' : ''}`} data-testid="hunt-waiting" role={full ? 'status' : undefined}>
    <div className="hunt-waiting__ground" aria-hidden="true" style={backdrop} />
    <div className="hunt-waiting__field" aria-hidden="true" />
    <div className="hunt-waiting__hero" aria-hidden="true"><Figure entity={hero} size={full ? 190 : 128} move="walk" /></div>
    <strong>{SETTING_OFF[kind]}</strong>
  </section>;
}
