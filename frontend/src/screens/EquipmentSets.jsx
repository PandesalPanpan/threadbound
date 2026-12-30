import { itemSet, setLines } from './presentation.js';
import './equipment-sets.css';

/** The sets someone wears two or more of: pieces, what they give, and what comes next. */
export function SetList({ equipment, testId = 'worn-sets' }) {
  const sets = setLines(equipment);
  if (!sets.length) return null;
  return <ul className="gear-sets" data-testid={testId} aria-label="Sets worn">{sets.map((set) => <li key={set.id}>
    <strong>{set.name} set</strong><small>{set.worn} worn</small><b>{set.bonus}</b>{set.next ? <span>{set.next}</span> : null}
  </li>)}</ul>;
}

/** The set one item belongs to, with the bonuses it turns on. */
export function ItemSet({ item, equipment, wearing }) {
  const set = itemSet(item, equipment);
  if (!set) return null;
  return <section className="gear-set" data-testid="item-set"><h3>{set.name} set, {set.worn} worn{wearing ? '' : ' with this'}</h3>
    <ul>{set.bonuses.map((bonus) => <li key={bonus.pieces} className={bonus.on ? 'is-on' : ''}><span>{bonus.pieces} pieces</span><b>{bonus.text}</b>{bonus.on ? <i aria-label="on">✓</i> : null}</li>)}</ul>
  </section>;
}
