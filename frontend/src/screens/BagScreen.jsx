import { useState } from 'react';
import { goldValue, healthValue } from '../shell/presentation.js';
import { usePlay } from './playContext.js';
import { SLOTS, SLOT_ICONS, SLOT_LABELS, compareItems, isEquipped, itemStats, roleCopy } from './presentation.js';
import { Button, Comparison, Confirm, Gold, Icon, ItemArt, Meter, ScreenHead, Sheet } from './ui.jsx';

export function BagScreen() {
  const { shell, navigate } = usePlay();
  const { dashboard, busy } = shell;
  const character = dashboard.character;
  const equipment = character.equipment || {};
  const items = dashboard.inventory || [];
  const potions = (character.potions || []).filter((potion) => Number(potion.quantity) > 0);
  const health = healthValue(character);
  const [slot, setSlot] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [selling, setSelling] = useState(null);
  const shown = items.filter((item) => slot === 'all' || item.slot === slot).sort((left, right) => Number(isEquipped(right, equipment)) - Number(isEquipped(left, equipment)));
  const chosen = items.find((item) => item.id === openId);
  const worn = chosen ? equipment[chosen.slot] || null : null;
  const wearing = chosen && isEquipped(chosen, equipment);
  const send = (verb, item) => shell.request(`${verb} ${item.name}`, `/api/items/${encodeURIComponent(item.id)}/${verb === 'sell' ? 'salvage' : verb}`, { method: 'POST' });
  return <>
    <ScreenHead title="Bag" copy={`${items.length} item${items.length === 1 ? '' : 's'}`}><Gold amount={goldValue(character)} /></ScreenHead>
    <section className="bag-worn" aria-label="What you wear"><ul className="play-gear">{SLOTS.map((name) => { const item = equipment[name]; return <li key={name}><button type="button" onClick={() => (item ? setOpenId(item.id) : setSlot(name))} aria-label={`${SLOT_LABELS[name]}: ${item?.name || 'empty'}`} data-testid={`bag-slot-${name}`}>{item ? <ItemArt item={item} size={52} /> : <span className="play-item-art is-empty" style={{ width: 52, height: 52 }}><Icon id={SLOT_ICONS[name]} size={30} /></span>}<small>{SLOT_LABELS[name]}</small></button></li>; })}</ul></section>
    <section className="play-section"><header><h2>Potions</h2><p>{health.current}/{health.max} HP</p></header><Meter value={health.current} max={health.max} />{potions.length ? null : <p className="play-muted">No potions left. You recover slowly on your own, and the Town sells more.</p>}<ul className="play-list">{potions.map((potion) => <li key={potion.id}><ItemArt item={potion} size={48} /><div><strong>{potion.name}</strong><small>+{potion.heal} HP, {potion.quantity} left</small></div><Button tone="primary" disabled={busy || health.current >= health.max} onClick={() => { shell.heal(potion.id); }}>Drink</Button></li>)}</ul></section>
    <section className="play-section"><header><h2>Equipment</h2></header>
      <div className="town-chips" role="group" aria-label="Show">{['all', ...SLOTS].map((name) => <button type="button" key={name} aria-pressed={slot === name} onClick={() => setSlot(name)}>{name === 'all' ? 'All' : SLOT_LABELS[name]}</button>)}</div>
      {shown.length ? <ul className="bag-grid">{shown.map((item) => { const on = isEquipped(item, equipment); const better = !on && compareItems(item, equipment[item.slot]).reduce((sum, row) => sum + Math.sign(row.change), 0); return <li key={item.id}><button type="button" onClick={() => setOpenId(item.id)} data-testid={`bag-item-${item.id}`} aria-label={`${item.name}${on ? ', equipped' : ''}`}><ItemArt item={item} size={68} /><strong>{item.name}</strong><small>{on ? 'Equipped' : better > 0 ? 'Better' : better < 0 ? 'Worse' : 'Similar'}</small></button></li>; })}</ul>
        : <div className="play-empty"><p>{slot === 'all' ? 'Your Bag is empty. Win a Hunt or buy something to fill it.' : `No ${SLOT_LABELS[slot].toLowerCase()} yet.`}</p><Button tone="primary" onClick={() => navigate({ view: 'town', place: 'shop' })}>Go to the Shop</Button></div>}
    </section>
    <Sheet open={Boolean(chosen) && !selling} title={chosen?.name || ''} onClose={() => setOpenId(null)} testId="bag-item-sheet">{chosen ? <>
      <div className="play-worn"><ItemArt item={chosen} size={76} /><div><p className="play-tags"><span>{chosen.rarity || 'common'}</span><span>{SLOT_LABELS[chosen.slot] || 'Item'}</span></p>{chosen.combatLoadout ? <p><strong>{chosen.combatLoadout.role}</strong> {roleCopy(chosen.combatLoadout.role)}</p> : null}{chosen.effect?.code && chosen.effect.code !== 'none' ? <p>{chosen.effect.description}</p> : null}</div></div>
      <h3>{wearing ? 'You are wearing this' : worn ? `Compared with ${worn.name}` : 'You wear nothing here'}</h3>
      {wearing ? <ul className="play-compare">{itemStats(chosen).map((stat) => <li key={stat.label} className="is-same"><span>{stat.label}</span><b>{stat.text}</b></li>)}</ul> : <Comparison rows={compareItems(chosen, worn)} />}
      <div className="play-actions is-stacked">{wearing ? null : <Button tone="primary" wide disabled={busy} onClick={async () => { setOpenId(null); if (!await shell.quick.equip(chosen)) setOpenId((open) => open ?? chosen.id); }}>Equip</Button>}<div className="play-actions"><Button disabled={busy} onClick={() => send('upgrade', chosen)}>Upgrade</Button>{wearing ? null : <Button disabled={busy} onClick={() => setSelling(chosen)}>Sell</Button>}</div></div>
    </> : null}</Sheet>
    <Confirm open={Boolean(selling)} title={`Sell ${selling?.name}?`} confirmLabel="Sell it" cancelLabel="Keep it" busy={busy} onClose={() => setSelling(null)} testId="sell-confirm" onConfirm={async () => { await send('sell', selling); setSelling(null); setOpenId(null); }}><p>You get Gold for it, and it is gone.</p></Confirm>
  </>;
}
