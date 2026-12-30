import { groupThreat } from './presentation.js';
import { Button, Figure, Icon } from './ui.jsx';
import './dungeon-depth.css';

/** The best level beaten, on the Dungeon list. */
export function BestLevel({ best = 0, max = 5 }) {
  if (!best) return null;
  return <small className="depth-best" data-testid="best-level"><span aria-hidden="true">{Array.from({ length: max }, (_, index) => <i key={index} className={index < best ? 'is-beaten' : ''} />)}</span>{best >= max ? 'Every level beaten' : `Level ${best} beaten`}</small>;
}

/** Which level to walk into: what makes it harder, and what it pays. A locked level can be read, not entered. */
export function LevelPicker({ levels, level, onPick, leading }) {
  const best = levels.filter((entry) => entry.beaten).length;
  if (!best) return <p className="depth-teaser" data-testid="level-teaser">Beat the boss to open <b>level 2</b>: harder monsters, better loot.</p>;
  const chosen = levels[level - 1];
  const twists = levels.slice(1, level).reverse();
  return <section className="depth-levels" data-testid="levels">
    <div role="radiogroup" aria-label="Level">{levels.map((entry) => <button type="button" key={entry.level} role="radio" aria-checked={entry.level === level} className={entry.beaten ? 'is-beaten' : entry.open ? 'is-open' : 'is-locked'} onClick={() => onPick(entry.level)} data-testid={`level-${entry.level}`} aria-label={`Level ${entry.level}${entry.beaten ? ', beaten' : entry.open ? ', open' : ', locked'}`}><b>{entry.level}</b><small>{entry.beaten ? 'Beaten' : entry.open ? 'Open' : 'Locked'}</small></button>)}</div>
    <div className="depth-levels__what" data-testid="level-details">
      {chosen.monsters ? <p><Icon id="icon.curse.v1" size={26} /><span>{chosen.monsters}</span></p> : <p><Icon id="icon.dungeon.v1" size={26} /><span>The Dungeon as you know it</span></p>}
      {twists.map((entry, index) => <p key={entry.level} className={index ? '' : 'is-new'}><Icon id="icon.curse.v1" size={26} /><span>{entry.twist}</span></p>)}
      {chosen.advice ? <p data-testid="level-advice"><Icon id="icon.level-up.v1" size={26} /><span>{chosen.advice}</span></p> : null}
      <p className="is-pay"><Icon id="icon.gold.v1" size={26} /><span>{chosen.pay}</span></p>
      <p className="is-pay"><Icon id="icon.chest.v1" size={26} /><span>{chosen.loot}</span></p>
    </div>
    {leading ? null : <p className="play-muted">The leader picks the level.</p>}
  </section>;
}

/** A "?" room. Every button says all it does, so nothing here is a trap. */
export function RunEvent({ run, leader, busy, act }) {
  const { event } = run.map.nodes.find((node) => node.id === run.currentNodeId);
  return <div className="run-rest depth-event" data-testid={`event-${event.id}`}>
    <Icon id={event.visualAssetId} size={104} />
    <h2 className="run-title">{event.name}</h2><p className="play-muted">{event.intro}</p>
    <ul className="run-options">{event.options.map((option) => <li key={option.id}><button type="button" disabled={busy || !leader || Boolean(option.blocked)} onClick={() => act('event', { optionId: option.id })} data-testid={`event-option-${option.id}`}><span><strong>{option.name}</strong>
      {option.changes.fight ? <span className="depth-event__foes">{groupThreat(option.changes.fight.threat).map((enemy) => <span key={enemy.name}><Figure entity={enemy} side="foe" size={46} base={false} /><small>{enemy.count > 1 ? `${enemy.count} × ` : ''}{enemy.name}, {enemy.maxHp} HP, {enemy.attack} Attack</small></span>)}</span> : null}
      {option.effects.map((effect) => <small key={effect.text} className={`is-${effect.tone}`}>{effect.text}</small>)}
      {option.blocked ? <small className="run-short">{option.blocked}</small> : null}</span></button></li>)}</ul>
    <div className="play-dock">{leader ? null : <p className="play-dock__note">The leader chooses.</p>}<Button wide disabled={busy || !leader} onClick={() => act('continue')} testId="run-continue">Walk on</Button></div>
  </div>;
}
