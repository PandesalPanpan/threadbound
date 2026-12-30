import { useState } from 'react';
import { Figure, Icon } from './ui.jsx';
import './traits.css';

const traitIcon = (id) => `icon.trait-${id}.v1`;
const titleOf = (id) => String(id).replace(/-/g, ' ').replace(/^./, (letter) => letter.toUpperCase());

/** Only the icons, for a small place such as a fighter's tab. */
export function TraitMarks({ ids = [] }) {
  return <span className="trait-marks" aria-label={ids.map(titleOf).join(', ')}>{ids.map((id) => <Icon key={id} id={traitIcon(id)} size={18} />)}</span>;
}

/** What one fighter brings. For a recruit, `team` lets it say which bonus they would switch on. */
export function TraitTags({ ids = [], team = [] }) {
  return <p className="trait-tags">{ids.map((id) => {
    const trait = team.find((entry) => entry.id === id);
    return <span key={id} className={trait?.active ? 'is-active' : ''}><Icon id={traitIcon(id)} size={22} />{trait?.name || titleOf(id)}</span>;
  })}</p>;
}

/** Every bonus the team is building: its icon, who feeds it, and what is still missing. */
export function Traits({ traits = [], fighters = [], onPick = null }) {
  const [openId, setOpenId] = useState(null);
  if (!traits.length) return null;
  const ordered = [...traits].sort((left, right) => Number(right.active) - Number(left.active) || right.count - left.count);
  return <section className="team-bonuses" aria-label="Team bonuses">
    <h2>Team bonuses</h2>
    <ul>{ordered.map((trait) => {
      const missing = trait.nextAt ? trait.nextAt - trait.count : 0;
      const reached = (trait.tiers || []).filter((tier) => tier.reached).at(-1);
      const open = trait.id === openId;
      return <li key={trait.id} className={trait.active ? 'is-active' : ''} data-testid={`trait-row-${trait.id}`}>
        <button type="button" aria-expanded={open} data-testid={`trait-${trait.id}`} onClick={() => setOpenId(open ? null : trait.id)}>
          <Icon id={traitIcon(trait.id)} size={38} />
          <span><strong>{trait.name}</strong><small>{reached ? `Active: ${reached.text}` : `${missing} more to switch it on`}</small></span>
        </button>
        <ul className="trait-members" aria-label={`Fighters with ${trait.name}`}>{(trait.memberIds || []).map((id) => {
          const fighter = fighters.find((entry) => entry.id === id);
          return fighter ? <li key={id}>{onPick ? <button type="button" onClick={() => onPick(id)} aria-label={`Show ${fighter.name}`}><Figure entity={fighter} size={44} base={false} /></button> : <span title={fighter.name}><Figure entity={fighter} size={44} base={false} /></span>}</li> : null;
        })}{Array.from({ length: Math.max(0, missing) }, (_, index) => <li key={`free-${index}`} className="is-free" aria-hidden="true" />)}</ul>
        {open ? <div className="trait-more"><p>{trait.summary}.</p><ol>{(trait.tiers || []).map((tier) => <li key={tier.count} className={tier.reached ? 'is-reached' : ''}><b>{tier.count} fighters</b> {tier.text}</li>)}</ol></div> : null}
      </li>;
    })}</ul>
  </section>;
}
