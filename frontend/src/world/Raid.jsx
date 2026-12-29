import { memo } from 'react';
import { usePlay } from '../screens/playContext.js';
import { Figure, Icon, Meter } from '../screens/ui.jsx';
import { useRaid } from './raid.js';
import './raid.css';

/** Behind the Quest board and the Shop, so it is there when Town opens. */
const SPOT = Object.freeze({ id: 'raid', x: 808 });

/** Whether a chest waits, also when the boss fell a moment ago while this player was looking. */
const chestWaits = (known, raid) => known.chests > 0 || (raid.id === known.id && raid.down && !known.down && known.helped);

/** Someone else's hit, floating up once. */
export function HitFloat({ hit, own }) {
  return hit && hit.id !== own ? <b className="raid-hit" key={hit.count} data-testid="raid-hit"><span>{hit.name}</span> −{hit.dealt}</b> : null;
}

const stateOf = (raid) => (raid.down ? 'It fell' : `${raid.hp} of ${raid.maxHp} HP`);

/** The boss itself, standing over the roofs of every Area. */
export const RaidGiant = memo(function RaidGiant({ raid: known, onOpen }) {
  const { shell } = usePlay();
  const { raid, hit } = useRaid(known);
  const waiting = chestWaits(known, raid);
  return <button type="button" className={`world__giant${raid.down ? ' is-down' : ''}${waiting ? ' is-hot' : ''}`} style={{ left: SPOT.x }} onClick={() => onOpen(SPOT)} data-testid="world-raid" aria-label={`${raid.name}, the boss everyone fights. ${stateOf(raid)}`}>
    <span className="world__giant-body" key={hit?.count || 0} data-hit={hit ? '' : undefined}><Figure entity={{ ...raid, isBoss: true }} side="foe" size={230} base={false} /></span>
    <span className="world__giant-sign">{raid.down || waiting ? null : <Meter tone="boss" value={raid.hp} max={raid.maxHp} label={stateOf(raid)} />}<strong>{waiting ? 'Open your chest' : raid.down ? `${raid.name} fell` : raid.name}</strong></span>
    <HitFloat hit={hit} own={shell.dashboard.character.id} />
  </button>;
}, (before, after) => before.raid === after.raid);

/** The same boss at the top of the list of places. */
export const RaidBanner = memo(function RaidBanner({ raid: known, onOpen }) {
  const { raid } = useRaid(known);
  const waiting = chestWaits(known, raid);
  const left = raid.id === known.id ? known.attacksLeft : 3;
  const copy = waiting ? 'A chest waits for you' : raid.down ? 'The next boss comes tomorrow' : left ? `${left} attack${left === 1 ? '' : 's'} left today` : 'New attacks tomorrow';
  return <button type="button" className={`raid-banner${waiting ? ' is-hot' : ''}`} onClick={onOpen} data-testid="town-place-raid">
    {waiting ? <Icon id="icon.chest.v1" size={56} /> : <Figure entity={{ ...raid, isBoss: true }} side="foe" size={64} base={false} />}
    <span><strong>{raid.name}</strong>{raid.down ? null : <Meter tone="boss" value={raid.hp} max={raid.maxHp} label={stateOf(raid)} />}<small>{copy}</small></span>
  </button>;
}, (before, after) => before.raid === after.raid);
