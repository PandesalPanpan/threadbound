import { useEffect, useMemo, useRef, useState } from 'react';
import { BAG_SELL_LIMIT, betterGear, sellBlock, spareGear } from '../../../src/domain/BagPolicy.js';
import { api } from '../api/client.js';
import { goldValue, healthValue } from '../shell/presentation.js';
import { ItemSet, SetList } from './EquipmentSets.jsx';
import { usePlay } from './playContext.js';
import { SLOTS, SLOT_ICONS, SLOT_LABELS, bagStatus, compareItems, isEquipped, itemStats, roleCopy, sortBag } from './presentation.js';
import { Button, Comparison, Confirm, Gold, Icon, ItemArt, Meter, ScreenHead, Sheet } from './ui.jsx';

const total = (items) => items.reduce((sum, item) => sum + Number(item.sellValue || 0), 0);
const plural = (count, word = 'item') => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Items the server has already been told about, so they are new for one visit only. */
const told = new Set();

/** What arrived since the last visit. It keeps its mark until the player looks at it or leaves the Bag. */
function useNewItems(items) {
  const [fresh] = useState(() => new Set());
  const arrived = items.filter((item) => item.isNew && !told.has(item.id)).map((item) => item.id).slice(0, BAG_SELL_LIMIT);
  for (const id of arrived) fresh.add(id);
  const key = arrived.join();
  useEffect(() => {
    if (!key) return;
    const itemIds = key.split(',');
    itemIds.forEach((id) => told.add(id));
    api('/api/items/seen', { method: 'POST', body: JSON.stringify({ itemIds }) }).catch(() => itemIds.forEach((id) => told.delete(id)));
  }, [key]);
  return fresh;
}

function Tile({ item, note, tone = '', isNew = false, picked = null, onClick }) {
  return <li><button type="button" className={picked ? 'is-picked' : ''} aria-pressed={picked ?? undefined} onClick={onClick} data-testid={`bag-item-${item.id}`} aria-label={`${item.name}, ${note}${item.locked ? ', locked' : ''}${isNew ? ', new' : ''}`}>
    <span className="bag-art"><ItemArt item={item} size={68} />{isNew ? <em>New</em> : null}{item.locked ? <Icon id="icon.locked.v1" size={24} /> : null}{picked ? <i aria-hidden="true">✓</i> : null}</span>
    <strong>{item.name}</strong><small className={tone}>{note}</small>
  </button></li>;
}

const countSlots = (items) => items.reduce((counts, item) => ({ ...counts, [item.slot]: (counts[item.slot] || 0) + 1 }), { all: items.length });

/** Slot filter and order, one line each. */
function Shelf({ items, slot, setSlot, sort, setSort }) {
  const counts = countSlots(items);
  return <>
    <div className="bag-slots" role="group" aria-label="Show">{['all', ...SLOTS].map((name) => <button type="button" key={name} aria-pressed={slot === name} aria-label={`${name === 'all' ? 'All' : SLOT_LABELS[name]}, ${counts[name] || 0}`} onClick={() => setSlot(name)}>{name === 'all' ? <b>All</b> : <Icon id={SLOT_ICONS[name]} size={28} />}<small>{counts[name] || 0}</small></button>)}</div>
    <div className="town-chips" role="group" aria-label="Order">{[['new', 'Newest'], ['strong', 'Strongest']].map(([name, label]) => <button type="button" key={name} aria-pressed={sort === name} onClick={() => setSort(name)}>{label}</button>)}</div>
  </>;
}

/** Picking several items and selling them as one command. */
function SellSeveral({ items, equipment, teamSize, shelf, fresh, picked, setPicked, onClose }) {
  const { shell } = usePlay();
  const [asking, setAsking] = useState(false);
  const top = useRef(null);
  useEffect(() => { top.current?.scrollIntoView?.({ block: 'start' }); }, []);
  const sellable = useMemo(() => items.filter((item) => !item.settling && !sellBlock(item, equipment)), [items, equipment]);
  const spare = useMemo(() => spareGear(sellable.length ? items : [], equipment, teamSize).slice(0, BAG_SELL_LIMIT), [items, sellable, equipment, teamSize]);
  const chosen = sellable.filter((item) => picked.has(item.id));
  const allSpare = spare.length > 0 && spare.every((item) => picked.has(item.id));
  const toggle = (id) => setPicked((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });
  const sell = async () => {
    const kept = picked;
    setAsking(false); onClose();
    // The items leave on the tap, and come back picked if the server says no.
    if (!await shell.quick.sell(chosen)) onClose(kept);
  };
  return <div ref={top} data-testid="bag-sell">
    <ScreenHead title="Sell items" onBack={() => onClose()} backLabel="Back to the Bag"><Gold amount={goldValue(shell.dashboard.character)} /></ScreenHead>
    {spare.length ? <><Button wide testId="bag-pick-spare" onClick={() => setPicked(allSpare ? new Set() : new Set([...picked, ...spare.map((item) => item.id)]))}>{allSpare ? 'Unpick all' : `Pick ${plural(spare.length, 'spare item')}`}</Button>
      <p className="bag-why">{teamSize > 1 ? 'Spare: you own something better for everyone on your team.' : 'Spare: you own something better.'} Worn and locked gear is not listed.</p></> : <p className="bag-why">You need all of this: nothing is clearly worse than the rest. Worn and locked gear is not listed.</p>}
    <Shelf {...shelf} items={sellable} />
    <ul className="bag-grid">{sortBag(sellable, shelf.sort).filter((item) => shelf.slot === 'all' || item.slot === shelf.slot).map((item) => <Tile key={item.id} item={item} isNew={fresh.has(item.id)} note={`${item.sellValue} Gold`} picked={picked.has(item.id)} onClick={() => toggle(item.id)} />)}</ul>
    <div className="play-dock"><div className="play-actions"><Button onClick={() => onClose()}>Cancel</Button><Button tone="primary" testId="bag-sell-picked" disabled={shell.busy || !chosen.length || chosen.length > BAG_SELL_LIMIT} onClick={() => setAsking(true)}>{chosen.length > BAG_SELL_LIMIT ? `${BAG_SELL_LIMIT} at a time` : chosen.length ? `Sell ${chosen.length} for ${total(chosen)} Gold` : 'Pick items'}</Button></div></div>
    <Confirm open={asking && chosen.length > 0} title={`Sell ${plural(chosen.length)}?`} confirmLabel={`Sell for ${total(chosen)} Gold`} cancelLabel="Keep them" busy={shell.busy} onClose={() => setAsking(false)} onConfirm={sell} testId="sell-confirm">
      <ul className="bag-bill">{chosen.map((item) => <li key={item.id}><span>{item.name}</span><b>{item.sellValue} Gold</b></li>)}</ul>
    </Confirm>
  </div>;
}

/** What one tap on "Wear the best" changed, with the rule that chose it. */
function BestSheet({ best, equipment, onClose }) {
  return <Sheet open={Boolean(best)} title={best ? `Now wearing ${plural(best.changes.length, 'better item')}` : ''} onClose={onClose} testId="bag-best">{best ? <>
    <ul className="play-list">{best.changes.map(({ slot, item, before }) => <li key={slot}><ItemArt item={item} size={52} /><div><strong>{item.name}</strong><small>{before ? `Instead of ${before.name}` : SLOT_LABELS[slot]}</small><Comparison rows={compareItems(item, before)} /></div></li>)}</ul>
    <SetList equipment={equipment} testId="bag-best-sets" />
    {best.otherWeapon ? <p className="bag-why">{best.otherWeapon.name} is stronger, but {best.otherWeapon.combatLoadout?.role}. It would change how you fight, so that choice is yours.</p> : null}
    <p className="bag-why">Picked by Strength: 1 Attack, 1 Defense, 1 Speed, 4 Max HP or 1% Crit each count as 1, and a special effect adds 1. Set bonuses count too.</p>
    <div className="play-actions"><Button tone="primary" wide onClick={onClose}>Good</Button></div></> : null}</Sheet>;
}

export function BagScreen() {
  const { shell, navigate } = usePlay();
  const { dashboard, busy } = shell;
  const character = dashboard.character;
  const equipment = character.equipment || {};
  const items = dashboard.inventory || [];
  const gold = goldValue(character);
  const potions = (character.potions || []).filter((potion) => Number(potion.quantity) > 0);
  const health = healthValue(character);
  const role = character.combatLoadout?.profileCode;
  const [slot, setSlot] = useState('all');
  const [sort, setSort] = useState('new');
  const [openId, setOpenId] = useState(null);
  const [selling, setSelling] = useState(null);
  const [picked, setPicked] = useState(null);
  const [best, setBest] = useState(null);
  const gear = useRef(null);
  const fresh = useNewItems(items);
  const better = useMemo(() => betterGear(items, equipment, role), [items, equipment, role]);
  const loose = items.filter((item) => !isEquipped(item, equipment));
  const shown = sortBag(loose, sort).filter((item) => slot === 'all' || item.slot === slot);
  const chosen = items.find((item) => item.id === openId);
  const worn = chosen ? equipment[chosen.slot] || null : null;
  const wearing = chosen && isEquipped(chosen, equipment);
  const blocked = chosen ? sellBlock(chosen, equipment) : null;
  const next = chosen?.nextUpgrade;
  const others = chosen ? loose.filter((item) => item.slot === chosen.slot).length : 0;
  const shelf = { slot, setSlot, sort, setSort };

  const wearBest = async () => {
    setBest(better);
    const reply = await shell.quick.wearBest(better.changes);
    setBest((open) => (!open || !reply ? null : reply.worn?.length ? { ...open, changes: reply.worn } : open));
  };
  const sellOne = async () => {
    const item = selling;
    setSelling(null); setOpenId(null);
    if (!await shell.quick.sell([item])) setOpenId((open) => open ?? item.id);
  };

  if (picked) return <SellSeveral items={items} equipment={equipment} teamSize={dashboard.teamSize} shelf={shelf} fresh={fresh} picked={picked} setPicked={setPicked} onClose={(again = null) => setPicked(again)} />;
  return <>
    <ScreenHead title="Bag" copy={plural(items.length)}><Gold amount={gold} /></ScreenHead>
    <section className="bag-worn" aria-label="What you wear"><ul className="play-gear">{SLOTS.map((name) => { const item = equipment[name]; return <li key={name}><button type="button" onClick={() => (item ? setOpenId(item.id) : setSlot(name))} aria-label={`${SLOT_LABELS[name]}: ${item?.name || 'empty'}`} data-testid={`bag-slot-${name}`}>{item ? <ItemArt item={item} size={52} /> : <span className="play-item-art is-empty" style={{ width: 52, height: 52 }}><Icon id={SLOT_ICONS[name]} size={30} /></span>}<small>{SLOT_LABELS[name]}</small></button></li>; })}</ul>
      <SetList equipment={equipment} />
      {better.changes.length ? <Button tone="primary" wide testId="bag-wear-best" disabled={busy} onClick={wearBest}>Wear the best ({better.changes.length} better)</Button>
        : items.length ? <p className="play-muted" data-testid="bag-best-worn">You wear your best.{better.otherWeapon ? ` ${better.otherWeapon.name} is stronger, but ${better.otherWeapon.combatLoadout?.role}.` : ''}</p> : null}</section>
    <section className="play-section"><header><h2>Potions</h2><p>{health.current}/{health.max} HP</p></header><Meter value={health.current} max={health.max} />{potions.length ? null : <div className="bag-none"><p className="play-muted">No potions left. You recover slowly on your own.</p><Button onClick={() => navigate({ view: 'town', place: 'heal' })}>Buy</Button></div>}<ul className="play-list">{potions.map((potion) => <li key={potion.id}><ItemArt item={potion} size={48} /><div><strong>{potion.name}</strong><small>+{potion.heal} HP, {potion.quantity} left</small></div><Button tone="primary" disabled={busy || health.current >= health.max} onClick={() => { shell.heal(potion.id); }}>Drink</Button></li>)}</ul></section>
    <section className="play-section" ref={gear}><header><h2>Equipment</h2>{loose.length > 1 ? <Button testId="bag-sell-several" disabled={busy} onClick={() => setPicked(new Set())}>Sell several</Button> : null}</header>
      {loose.length ? <Shelf {...shelf} items={loose} /> : null}
      {shown.length ? <ul className="bag-grid">{shown.map((item) => <Tile key={item.id} item={item} isNew={fresh.has(item.id)} {...bagStatus(item, equipment, role)} onClick={() => { fresh.delete(item.id); setOpenId(item.id); }} />)}</ul>
        : <div className="play-empty"><p>{slot !== 'all' && loose.length ? `No other ${SLOT_LABELS[slot].toLowerCase()} in your Bag.` : items.length ? 'You wear all you own. Win a Hunt or buy something.' : 'Your Bag is empty. Win a Hunt or buy something to fill it.'}</p><Button tone="primary" onClick={() => navigate({ view: 'town', place: 'shop' })}>Go to the Shop</Button></div>}
    </section>
    <Sheet open={Boolean(chosen) && !selling} title={chosen?.name || ''} onClose={() => setOpenId(null)} testId="bag-item-sheet">{chosen ? <>
      <div className="play-worn"><ItemArt item={chosen} size={76} /><div><p className="play-tags"><span>{chosen.rarity || 'common'}</span><span>{SLOT_LABELS[chosen.slot] || 'Item'}</span><span>Strength {chosen.strength}</span>{chosen.progression?.level ? <span>Upgraded {chosen.progression.level}/{chosen.progression.maxLevel}</span> : null}</p>{chosen.combatLoadout ? <p><strong>{chosen.combatLoadout.role}</strong> {roleCopy(chosen.combatLoadout.role)}</p> : null}{chosen.effect?.code && chosen.effect.code !== 'none' ? <p>{chosen.effect.description}</p> : null}{chosen.wornBy ? <p>{chosen.wornBy} wears this.</p> : null}</div></div>
      <h3>{wearing ? 'You are wearing this' : worn ? `Compared with ${worn.name}` : 'You wear nothing here'}</h3>
      {wearing ? <ul className="play-compare">{itemStats(chosen).map((stat) => <li key={stat.label} className="is-same"><span>{stat.label}</span><b>{stat.text}</b></li>)}</ul> : <Comparison rows={compareItems(chosen, worn, equipment)} />}
      <ItemSet item={chosen} equipment={equipment} wearing={wearing} />
      <div className="play-actions is-stacked">
        {wearing ? others ? <Button wide onClick={() => { setSlot(chosen.slot); setSort('strong'); setOpenId(null); gear.current?.scrollIntoView?.({ block: 'start' }); }}>See {others} other{others === 1 ? '' : 's'}</Button> : null
          : <Button tone="primary" wide disabled={busy} onClick={async () => { setOpenId(null); if (!await shell.quick.equip(chosen)) setOpenId((open) => open ?? chosen.id); }}>Equip</Button>}
        <Button wide testId="bag-upgrade" disabled={busy || !next || next.cost > gold} onClick={() => shell.quick.upgrade(chosen)}>{next ? next.cost > gold ? `Upgrade: ${next.cost - gold} Gold short` : `Upgrade ${next.statText} for ${next.cost} Gold` : chosen.settling ? 'Upgrading…' : 'Fully upgraded'}</Button>
        <div className="play-actions"><Button testId="bag-lock" disabled={busy || chosen.sellValue == null} aria-pressed={Boolean(chosen.locked)} onClick={() => shell.quick.lock(chosen, !chosen.locked)}>{chosen.locked ? 'Unlock' : 'Lock'}</Button>{wearing ? null : <Button testId="bag-sell-one" disabled={busy || Boolean(blocked) || chosen.settling} onClick={() => setSelling(chosen)}>{chosen.sellValue == null ? "Can't be sold" : chosen.locked ? 'Locked' : `Sell for ${chosen.sellValue} Gold`}</Button>}</div>
      </div>
    </> : null}</Sheet>
    <Confirm open={Boolean(selling)} title={`Sell ${selling?.name}?`} confirmLabel={`Sell for ${selling?.sellValue} Gold`} cancelLabel="Keep it" busy={busy} onClose={() => setSelling(null)} testId="sell-confirm" onConfirm={sellOne}><p>You get {selling?.sellValue} Gold, and it is gone.</p></Confirm>
    <BestSheet best={best} equipment={equipment} onClose={() => setBest(null)} />
  </>;
}
