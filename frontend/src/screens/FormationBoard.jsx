import { useEffect, useState } from 'react';
import { ENEMY_ROWS, FORMATION_ROWS } from './presentation.js';
import { Figure } from './ui.jsx';

/**
 * Tap a fighter, then tap a tile. Rows 5–7 are yours. With enemies, the whole
 * field is drawn so the player can see what each fighter will face.
 */
export function FormationBoard({ fighters, enemies = null, ownerPlayerId = null, selectedId, onSelect, onPlace, disabled = false, label = 'Formation' }) {
  const [hint, setHint] = useState('');
  const rows = enemies ? [...ENEMY_ROWS, 3, 4, ...FORMATION_ROWS] : FORMATION_ROWS;
  const mine = (fighter) => !ownerPlayerId || fighter.ownerPlayerId === ownerPlayerId;
  const selected = fighters.find((fighter) => fighter.id === selectedId && mine(fighter) && fighter.hp > 0);
  useEffect(() => { setHint(selected && !disabled ? `Tap a tile to move ${selected.name}` : disabled ? '' : 'Tap a fighter, then a tile'); }, [selected, disabled]);
  return <div className={`play-formation${enemies ? ' has-enemies' : ''}${selected && !disabled ? ' is-placing' : ''}`}>
    <div className="play-formation__grid" role="group" aria-label={label}>
      {rows.flatMap((y) => Array.from({ length: 8 }, (_, x) => {
        const fighter = fighters.find((candidate) => candidate.hp > 0 && candidate.position?.x === x && candidate.position?.y === y);
        const enemy = enemies?.find((candidate) => candidate.position?.x === x && candidate.position?.y === y);
        const yours = FORMATION_ROWS.includes(y);
        const className = `play-tile${(x + y) % 2 ? ' is-odd' : ''}${yours ? ' is-yours' : enemies && ENEMY_ROWS.includes(y) ? ' is-theirs' : ''}`;
        if (!yours) return <span className={className} key={`${x},${y}`}>{enemy ? <span className="play-tile__piece" title={enemy.name}><Figure entity={enemy} side="foe" size={72} flip move="idle" /></span> : null}</span>;
        const own = fighter && mine(fighter);
        const place = `row ${y - 4}, column ${x + 1}`;
        const text = fighter ? `${fighter.name}, ${place}${fighter.id === selectedId ? ', selected' : own ? '' : ', your partner places this fighter'}` : selected ? `Move ${selected.name} to ${place}` : `Empty, ${place}`;
        return <button type="button" key={`${x},${y}`} className={`${className}${fighter?.id === selectedId && own ? ' is-selected' : ''}`} data-testid={`formation-${x}-${y}`} aria-label={text} aria-pressed={fighter ? fighter.id === selectedId : undefined}
          disabled={disabled || (fighter && !own) || (!fighter && !selected)}
          onClick={() => {
            if (fighter && (!selected || fighter.id === selected.id)) onSelect(fighter.id === selectedId ? null : fighter.id);
            else if (selected) onPlace(selected.id, x, y);
          }}>{fighter ? <span className="play-tile__piece"><Figure entity={fighter} size={72} move="idle" /></span> : null}</button>;
      }))}
    </div>
    <p className="play-formation__hint">{hint || (disabled ? 'Your formation is set' : '')}</p>
  </div>;
}
