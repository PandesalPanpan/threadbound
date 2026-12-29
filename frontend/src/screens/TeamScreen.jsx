import { useEffect, useMemo, useRef, useState } from 'react';
import { dismissFighter, equipFighter, getTeam, hireFighter, saveFormation, teamFrom, unequipFighter } from '../api/play.js';
import { fetchArt } from '../shell/getReady.js';
import { guessDismiss, guessHire, guessTeamEquip, guessTeamFormation, guessTeamUnequip, isArriving } from '../shell/optimistic.js';
import { SetList } from './EquipmentSets.jsx';
import { FormationBoard } from './FormationBoard.jsx';
import { usePlay } from './playContext.js';
import { SLOTS, SLOT_ICONS, SLOT_LABELS, bagForSlot, compareItems, itemStats, placeFighter, placementsFor, timeUntil, traitProgress } from './presentation.js';
import { Button, Comparison, Confirm, Failure, Figure, Gold, Icon, ItemArt, Loading, Meter, Notice, ScreenHead, Sheet, StatList } from './ui.jsx';
import { useRemoteView } from './useRemoteView.js';

export const fighterStats = (fighter) => [['Attack', fighter.attack], ['Defense', fighter.defense], ['Speed', fighter.speed], ['Crit', `${Math.round(Number(fighter.critChance || 0) * 100)}%`]];

export function Traits({ traits = [] }) {
  const [openId, setOpenId] = useState(null);
  if (!traits.length) return null;
  const open = traits.find((trait) => trait.id === openId);
  return <section className="play-traits" aria-label="Traits">
    <ul>{traits.map((trait) => { const { marks, note } = traitProgress(trait); return <li key={trait.id}><button type="button" className={trait.active ? 'is-active' : ''} data-testid={`trait-${trait.id}`} aria-expanded={trait.id === openId} onClick={() => setOpenId(trait.id === openId ? null : trait.id)}><strong>{trait.name}</strong><span className="play-pips" aria-hidden="true">{marks.map((filled, index) => <i key={index} className={filled ? 'is-filled' : ''} />)}</span><small>{trait.active && trait.nextAt ? 'Active' : note}</small></button></li>; })}</ul>
    {open ? <p className="play-traits__note">{open.description}{open.nextAt ? ` ${traitProgress(open).note} fighter${open.nextAt - open.count === 1 ? '' : 's'} with ${open.name} to improve it.` : ''}</p> : null}
  </section>;
}

function GearSheet({ fighter, slot, bag, wearers, busy, locked, error, onClearError, onClose, onEquip, onUnequip }) {
  if (!fighter || !slot) return null;
  const worn = fighter.equipment?.[slot] || null;
  const choices = bagForSlot(bag, slot, worn);
  return <Sheet open title={`${fighter.name}'s ${SLOT_LABELS[slot].toLowerCase()}`} onClose={onClose} error={error} onClearError={onClearError} testId="team-gear-sheet">
    <div className="play-worn">{worn ? <><ItemArt item={worn} size={56} /><div><strong>{worn.name}</strong><p>{itemStats(worn).map((stat) => `${stat.text} ${stat.label}`).join(', ') || 'No stat bonuses'}</p></div><Button disabled={busy || locked} onClick={() => onUnequip(slot)}>Take off</Button></> : <p className="play-muted">Nothing worn here.</p>}</div>
    <h3>In your Bag</h3>
    {choices.length ? <ul className="play-list">{choices.map((item) => <li key={item.id} className="play-swap"><ItemArt item={item} size={52} /><div><strong>{item.name}</strong>{wearers.get(item.id) ? <small>{wearers.get(item.id)} is wearing this</small> : null}<Comparison rows={compareItems(item, worn, fighter.equipment)} /></div><Button tone="primary" disabled={busy || locked} onClick={() => onEquip(item.id)}>Equip</Button></li>)}</ul> : <p className="play-muted">No {SLOT_LABELS[slot].toLowerCase()} in your Bag. Hunt, or visit the Shop.</p>}
  </Sheet>;
}

function Offer({ offer, gold, full, locked, busy, traitNames, onHire }) {
  const { fighter } = offer;
  const free = Number(offer.price) === 0;
  const short = Number(offer.price) - Number(gold);
  const blocked = offer.hired ? 'Hired' : locked ? 'Team is away' : full ? 'Team is full' : short > 0 ? `${short} Gold short` : null;
  return <li className={`play-offer${offer.hired ? ' is-hired' : ''}`} data-testid={`hire-${offer.id}`}>
    <Figure entity={fighter} size={104} />
    <div className="play-offer__copy"><h3>{fighter.name}</h3><p>Level {fighter.level} {fighter.roleLabel || fighter.role}</p><p className="play-tags">{(fighter.traits || []).map((id) => <span key={id}>{traitName(traitNames, id)}</span>)}</p></div>
    <StatList stats={[['HP', fighter.maxHp], ...fighterStats(fighter).slice(0, 2)]} />
    <Button tone={blocked ? 'plain' : 'primary'} disabled={busy || Boolean(blocked)} onClick={() => onHire(offer.id)} aria-label={blocked ? `${fighter.name}: ${blocked}` : `Hire ${fighter.name} ${free ? 'for free' : `for ${offer.price} Gold`}`}>{blocked || (free ? 'Hire for free' : `Hire for ${offer.price} Gold`)}</Button>
  </li>;
}

const readTeam = (payload) => teamFrom(payload);
// The team view names only the traits already on the team. A recruit may bring a new one.
const traitName = (names, id) => names.get(id) || String(id).replace(/-/g, ' ').replace(/^./, (letter) => letter.toUpperCase());

export function TeamScreen() {
  const { shell, navigate } = usePlay();
  const view = useRemoteView({ name: 'team', load: getTeam, read: readTeam, pulse: shell.dashboard, live: 'TeamChanged' });
  const [selectedId, setSelectedId] = useState(null);
  const [slot, setSlot] = useState(null);
  const cameAlone = useRef(null);
  const [leaving, setLeaving] = useState(null);
  const team = view.data;
  const traitNames = useMemo(() => new Map((team?.traits || []).map((trait) => [trait.id, trait.name])), [team]);

  const bag = shell.dashboard?.inventory;
  useEffect(() => {
    if (!team) return;
    fetchArt([...team.fighters.flatMap((fighter) => Object.values(fighter.equipment || {})), ...(bag || [])].filter(Boolean), shell.assets, ['item', 'icon']);
  }, [bag, shell.assets, Boolean(team)]);

  if (view.status === 'loading') return <><ScreenHead title="Team" /><Loading label="Calling your team" /></>;
  if (view.status === 'failed' || !team) return <><ScreenHead title="Team" /><Failure error={view.error || {}} subject="Your team" onRetry={() => view.reload()}><Button onClick={() => navigate('profile')}>See your Hero</Button></Failure></>;

  const { fighters } = team;
  const mates = team.fighters.filter((fighter) => fighter.kind === 'teammate');
  const chosen = fighters.find((fighter) => fighter.id === selectedId) || fighters[0];
  const locked = Boolean(team.locked);
  const offers = team.roster?.offers || [];
  const wearers = new Map(team.fighters.flatMap((fighter) => Object.values(fighter.equipment || {}).filter(Boolean).map((item) => [item.id, fighter.kind === 'hero' ? 'Your Hero' : fighter.name])));

  const place = (fighterId, x, y) => {
    const next = placeFighter(fighters, fighterId, x, y);
    if (!next) return;
    const placements = placementsFor(next);
    view.act(() => saveFormation(placements), { guess: guessTeamFormation({ placements }) });
  };
  const act = async (send, guess) => { const result = await view.act(send, { guess }); if (result) shell.check(); return result; };
  const hireOne = async (offerId) => {
    const result = await act(() => hireFighter(offerId), guessHire({ offerId }));
    if (result) setSelectedId((current) => (current === `new:${offerId}` ? result.fighters.at(-1).id : current));
  };
  // The sheet closes on the tap. If the server refuses, it opens again and says why.
  const changeGear = async (send, guess) => { const name = slot; setSlot(null); if (!await act(send, guess)) setSlot((open) => open || name); };

  // Alone, hiring is the thing to do, so it comes first, and stays put until the team is full.
  if (cameAlone.current === null) cameAlone.current = !mates.length;
  const hireFirst = cameAlone.current && mates.length < team.maxTeammates;
  const hire = <section className="play-section" aria-labelledby="hire-title"><header><h2 id="hire-title">For hire today</h2><p>New faces {timeUntil(team.roster?.refreshesAt)}</p></header>
      {offers.length ? <ul className="play-offers">{offers.map((offer) => <Offer key={offer.id} offer={offer} gold={team.gold} full={mates.length >= team.maxTeammates} locked={locked} busy={view.busy} traitNames={traitNames} onHire={hireOne} />)}</ul> : <p className="play-muted">Nobody is looking for work right now.</p>}
    </section>;

  return <>
    <ScreenHead title="Team" copy={mates.length ? `${mates.length} of ${team.maxTeammates} teammates` : 'Just you, for now'}><Gold amount={team.gold} /></ScreenHead>
    {locked ? <Notice testId="team-locked">{team.locked === 'auto-hunt' ? 'Your team is out Auto-hunting. Changes open when they are back.' : 'Your team is in a Dungeon. Changes open when the run ends.'}</Notice> : null}
    {view.notice ? <Notice tone="bad" onClose={view.clearNotice} testId="team-error">{view.notice}</Notice> : null}
    {hireFirst ? hire : null}
    <FormationBoard fighters={fighters} selectedId={selectedId} onSelect={setSelectedId} onPlace={place} disabled={locked} label="Your formation. Enemies come from the top." />
    <Traits traits={team.traits} />
    <div className="play-tabs" role="tablist" aria-label="Fighters">{fighters.map((fighter) => <button type="button" role="tab" key={fighter.id} aria-selected={chosen?.id === fighter.id} data-testid={`fighter-tab-${fighter.id}`} onClick={() => setSelectedId(fighter.id)}><Figure entity={fighter} size={64} base={false} /><span>{fighter.kind === 'hero' ? 'You' : fighter.name}</span></button>)}</div>
    {chosen ? <section className="play-fighter" data-testid="fighter-detail" role="tabpanel" aria-label={chosen.name}>
      <header><div><h2>{chosen.name}</h2><p>Level {chosen.level} {chosen.roleLabel || chosen.role}{chosen.kind === 'hero' ? ', your Hero' : ''}</p></div>{chosen.kind === 'teammate' ? <Button disabled={locked || isArriving(chosen)} onClick={() => setLeaving(chosen)}>Dismiss</Button> : null}</header>
      <div className="play-hp"><Meter value={chosen.hp} max={chosen.maxHp} label={`${chosen.hp} of ${chosen.maxHp} HP`} /><b>{chosen.hp}/{chosen.maxHp} HP</b></div>
      <StatList stats={fighterStats(chosen)} />
      {chosen.skill ? <p className="play-skill"><Icon id="icon.mana.v1" size={24} /><span><strong>{chosen.skill.name}</strong> {chosen.skill.description}</span></p> : null}
      <p className="play-tags">{(chosen.traits || []).map((id) => <span key={id}>{traitName(traitNames, id)}</span>)}</p>
      <ul className="play-gear">{SLOTS.map((name) => { const item = chosen.equipment?.[name]; return <li key={name}><button type="button" disabled={isArriving(chosen)} onClick={() => { setSelectedId(chosen.id); setSlot(name); }} data-testid={`gear-${name}`} aria-label={`${SLOT_LABELS[name]}: ${item?.name || 'empty'}`}>{item ? <ItemArt item={item} size={46} /> : <span className="play-item-art is-empty" style={{ width: 46, height: 46 }}><Icon id={SLOT_ICONS[name]} size={28} /></span>}<small>{SLOT_LABELS[name]}</small></button></li>; })}</ul>
      <SetList equipment={chosen.equipment} testId="fighter-sets" />
    </section> : null}
    {hireFirst ? null : hire}
    <section className="play-section"><header><h2>Play with a friend</h2></header><p className="play-muted">In a Dungeon for two, you each bring your Hero and one teammate.</p><Button onClick={() => { navigate('home'); shell.run('party'); }}>Open Party in chat</Button></section>
    <GearSheet fighter={slot ? chosen : null} slot={slot} bag={bag || []} wearers={wearers} busy={view.busy} locked={locked} error={view.notice} onClearError={view.clearNotice} onClose={() => setSlot(null)}
      onEquip={(itemId) => changeGear(() => equipFighter(chosen.id, itemId), guessTeamEquip({ fighterId: chosen.id, item: bag.find((item) => item.id === itemId) }))} onUnequip={(name) => changeGear(() => unequipFighter(chosen.id, name), guessTeamUnequip({ fighterId: chosen.id, slot: name }))} />
    <Confirm open={Boolean(leaving)} title={`Dismiss ${leaving?.name}?`} confirmLabel={`Dismiss ${leaving?.name}`} cancelLabel={`Keep ${leaving?.name}`} busy={view.busy} onClose={() => setLeaving(null)} testId="dismiss-confirm"
      onConfirm={() => { const { id } = leaving; setLeaving(null); setSelectedId(null); act(() => dismissFighter(id), guessDismiss({ fighterId: id })); }}>
      <p>{leaving?.name} leaves for good and you don't get your Gold back. Anything they wear returns to your Bag.</p>
    </Confirm>
  </>;
}
