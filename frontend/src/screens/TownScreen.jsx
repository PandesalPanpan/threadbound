import { useCallback, useMemo, useRef, useState } from 'react';
import { LeaderboardPanel } from '../components/panels/GameplayPanels.jsx';
import { activeQuest, goldValue, healthValue } from '../shell/presentation.js';
import { RaidBanner } from '../world/Raid.jsx';
import { AreaStrip, World } from '../world/World.jsx';
import { DailyGoals } from './DailyGoals.jsx';
import { usePlay } from './playContext.js';
import { SLOT_LABELS, compareItems, itemSummary, questStory, roleCopy, serviceCopy } from './presentation.js';
import { Button, Comparison, Figure, Gold, Icon, ItemArt, Loading, Meter, ScreenHead, Sheet } from './ui.jsx';

const MOST_POTIONS = 20;
const NOBODY = Object.freeze([]);

/** How many to buy, with the whole price on the button below. */
function Amount({ value, max, onChange }) {
  return <div className="town-amount" role="group" aria-label="How many"><Button disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label="One less">−</Button><output data-testid="shop-amount">{value}</output><Button disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="One more">+</Button><Button disabled={value >= max} onClick={() => onChange(max)}>Max {max}</Button></div>;
}

function Shop({ shell }) {
  const { shop, dashboard, busy } = shell;
  const [picked, setPicked] = useState(null);
  const [count, setCount] = useState(1);
  if (!shop) return <Loading label="Finding the shopkeeper" />;
  const gold = goldValue(dashboard.character);
  const offers = shop.offers || [];
  const chosen = offers.find((offer) => offer.sku === picked);
  const groups = [['Equipment', offers.filter((offer) => offer.kind === 'equipment')], ['Potions', offers.filter((offer) => offer.kind !== 'equipment')]];
  const wornFor = (offer) => dashboard.character.equipment?.[offer.item?.slot] || null;
  // The sheet closes on the tap, and comes back with the reason if the server says no.
  const buy = async (offer, times) => { setPicked(null); if (!await shell.quick.buy(offer, times)) setPicked((open) => open ?? offer.sku); };
  const potion = chosen?.potionId ? (dashboard.character.potions || []).find((entry) => entry.id === chosen.potionId) : null;
  const most = potion ? Math.max(1, Math.min(MOST_POTIONS, Math.floor(gold / chosen.cost))) : 1;
  const times = Math.min(count, most);
  const price = chosen ? chosen.cost * times : 0;
  return <div data-testid="town-shop">
    <div className="town-keeper"><Figure entity={shop.vendor || {}} size={120} move="idle" /><p>{shop.vendor?.tagline || 'Have a look around.'}</p></div>
    {shop.available === false ? <p className="play-dock__note" role="status">{shop.unavailableReason || 'The Shop is closed right now.'}</p> : null}
    {groups.map(([name, list]) => list.length ? <section className="play-section" key={name}><header><h2>{name}</h2></header><ul className="play-list">{list.map((offer) => <li key={offer.sku} data-testid={`shop-offer-${offer.sku}`}><button type="button" className="play-row" onClick={() => { setCount(1); setPicked(offer.sku); }} aria-label={`Look at ${offer.name}, ${offer.cost} Gold`}><ItemArt item={{ ...offer, ...offer.item }} size={54} /><span><strong>{offer.name}</strong><small>{offer.kind === 'equipment' ? itemSummary(offer.item) : offer.description}</small></span><b className={offer.cost > gold ? 'is-short' : ''}>{offer.cost}<span className="sr-only"> Gold</span></b></button></li>)}</ul></section> : null)}
    <Sheet open={Boolean(chosen)} title={chosen?.name || ''} onClose={() => setPicked(null)} testId="shop-sheet">{chosen ? <>
      <div className="play-worn"><ItemArt item={{ ...chosen, ...chosen.item }} size={72} /><div>{chosen.item?.combatLoadout ? <p><strong>{chosen.item.combatLoadout.role}</strong> {roleCopy(chosen.item.combatLoadout.role)}</p> : <p>{chosen.kind === 'equipment' ? SLOT_LABELS[chosen.item?.slot] : chosen.description}</p>}{chosen.item?.effect?.code && chosen.item.effect.code !== 'none' ? <p>{chosen.item.effect.description}</p> : null}</div></div>
      {chosen.kind === 'equipment' ? <><h3>{wornFor(chosen) ? `Instead of ${wornFor(chosen).name}` : 'You wear nothing here'}</h3><Comparison rows={compareItems(chosen.item, wornFor(chosen), dashboard.character.equipment)} /></> : null}
      {potion ? <><p className="play-muted">You have {potion.quantity || 0}.{chosen.quantity * times > 1 ? ` This adds ${chosen.quantity * times}.` : ''}</p>{most > 1 ? <Amount value={times} max={most} onChange={setCount} /> : null}</> : null}
      <div className="play-actions is-stacked"><Button tone="primary" wide disabled={busy || chosen.available === false || chosen.cost > gold} onClick={() => buy(chosen, times)}>{chosen.available === false ? 'Not for sale right now' : chosen.cost > gold ? `${chosen.cost - gold} Gold short` : `Buy ${times > 1 ? `${times} ` : ''}for ${price} Gold`}</Button></div></> : null}</Sheet>
  </div>;
}

function Bank({ shell }) {
  const carried = goldValue(shell.dashboard.character);
  const banked = Number(shell.shop?.bank?.bankedGold || 0);
  const [value, setValue] = useState('');
  const sum = Math.floor(Number(value));
  const valid = Number.isFinite(sum) && sum > 0;
  const move = async (kind) => { setValue(''); if (!await shell.quick.bank(kind, sum)) setValue((typed) => typed || String(sum)); };
  return <div data-testid="town-bank">
    <dl className="town-balance"><div><dt>You carry</dt><dd><Gold amount={carried} /></dd><p>Lost if your team falls in a Dungeon.</p></div><div><dt>In the Bank</dt><dd><Gold amount={banked} /></dd><p>Always safe.</p></div></dl>
    <form className="town-bank-form" onSubmit={(event) => event.preventDefault()}><label htmlFor="town-bank-amount">How much Gold?</label><input id="town-bank-amount" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={value} onChange={(event) => setValue(event.target.value.replace(/\D/g, ''))} placeholder="0" />
      <div className="town-chips"><button type="button" onClick={() => setValue(String(Math.floor(carried / 2)))} disabled={carried < 2}>Half</button><button type="button" onClick={() => setValue(String(carried))} disabled={!carried}>All I carry</button><button type="button" onClick={() => setValue(String(banked))} disabled={!banked}>All in the Bank</button></div>
      <div className="play-actions"><Button disabled={shell.busy || !valid || sum > banked} onClick={() => move('withdraw')}>Take out</Button><Button tone="primary" disabled={shell.busy || !valid || sum > carried} onClick={() => move('deposit')}>Put in</Button></div>
      {valid && sum > carried && sum > banked ? <p className="play-dock__note">You don't have {sum} Gold in either place.</p> : null}</form>
  </div>;
}

function Quests({ shell }) {
  const list = shell.quests?.quests;
  if (!list) return <Loading label="Reading the board" />;
  const order = { claimable: 0, active: 1, available: 2, completed: 3 };
  const sorted = [...list].sort((left, right) => (order[left.state] ?? 4) - (order[right.state] ?? 4));
  const stories = sorted.map(questStory);
  const repeated = (story) => stories.filter((other) => other === story).length > 1;
  const send = (quest, verb) => verb === 'accept' ? shell.quick.acceptQuest(quest) : shell.request(`${verb} quest ${quest.title}`, `/api/quests/${encodeURIComponent(quest.id)}/${verb}`, { method: 'POST' });
  return <><DailyGoals /><ul className="town-quests" data-testid="town-quests">{sorted.map((quest) => <li key={quest.id} className={`is-${quest.state}`} data-testid={`town-quest-${quest.id}`}>
    <h2>{quest.title}</h2>{repeated(questStory(quest)) ? null : <p>{questStory(quest)}</p>}
    {(quest.objectives || []).map((objective) => { const have = objective.current ?? 0; const need = objective.required ?? objective.target ?? 1; return <div className="town-objective" key={objective.id}><span>{objective.label}</span><Meter value={have} max={need} tone="gold" label={`${have} of ${need}`} /><b>{have}/{need}</b></div>; })}
    <footer><span className="town-reward"><Icon id="icon.gold.v1" size={24} />{quest.reward?.gold || 0}<span className="sr-only"> Gold</span><Icon id="icon.level-up.v1" size={24} />{quest.reward?.experience || 0} XP</span>{quest.state === 'available' ? <Button tone="primary" disabled={shell.busy} onClick={() => send(quest, 'accept')}>Take it on</Button> : quest.state === 'claimable' ? <Button tone="primary" disabled={shell.busy} onClick={() => send(quest, 'claim')}>Claim reward</Button> : <small>{quest.state === 'completed' ? 'Done' : 'In progress'}</small>}</footer>
  </li>)}{sorted.length ? null : <li><p>No Quests in this Area. Try another Area.</p></li>}</ul></>;
}

function Healer({ shell }) {
  const character = shell.dashboard.character;
  const health = healthValue(character);
  const recovery = Number(character.healthRecovery?.fullHealthInSeconds || 0);
  const potions = (character.potions || []).filter((potion) => potion.unlocked !== false);
  const gold = goldValue(character);
  const offerFor = (potion) => (shell.shop?.offers || []).find((offer) => offer.potionId === potion.id && offer.quantity === 1);
  return <div data-testid="town-heal"><div className="town-patient"><Figure entity={character} size={132} move="idle" /><div><h2>{health.current}/{health.max} HP</h2><Meter value={health.current} max={health.max} /><p>{health.current >= health.max ? 'Fighting fit.' : recovery ? `Rests back to full in ${recovery < 60 ? `${recovery} seconds` : `${Math.ceil(recovery / 60)} minutes`}.` : 'Rest, or drink a potion.'}</p></div></div>
    <ul className="play-list">{potions.map((potion) => <li key={potion.id}><ItemArt item={potion} size={52} /><div><strong>{potion.name}</strong><small>+{potion.heal} HP, you have {potion.quantity || 0}</small></div>{potion.quantity || !offerFor(potion) ? <Button tone="primary" disabled={shell.busy || !potion.quantity || health.current >= health.max} onClick={() => { shell.heal(potion.id); }}>Drink</Button> : <Button disabled={shell.busy || offerFor(potion).available === false || offerFor(potion).cost > gold} onClick={() => { shell.quick.buy(offerFor(potion)); }}>Buy, {offerFor(potion).cost} Gold</Button>}</li>)}</ul></div>;
}

function Travel({ shell }) {
  const { navigate } = usePlay();
  const go = async (area) => { if (await shell.request(`travel to ${area.name}`, `/api/areas/${area.number}/travel`, { method: 'POST' })) navigate('town', { replace: true }); };
  const areas = shell.areas;
  if (!areas) return <Loading label="Unrolling the map" />;
  const next = areas.nextLockedArea;
  return <ul className="town-areas" data-testid="town-travel">{(areas.areas || []).map((area) => <li key={area.id} className={area.current ? 'is-here' : ''}><AreaStrip area={area.number} /><span><strong>{area.name}</strong><small>Area {area.number}{area.current && areas.currentAreaContent?.recommendedLevel ? `, for levels ${areas.currentAreaContent.recommendedLevel.min} to ${areas.currentAreaContent.recommendedLevel.max}` : ''}</small></span>{area.current ? <b>You are here</b> : <Button tone="primary" disabled={shell.busy} onClick={() => go(area)} aria-label={`Travel to ${area.name}`}>Travel</Button>}</li>)}
    {next ? <li className="is-locked"><AreaStrip area={next.number} /><span><strong>{next.name}</strong><small>{next.lockReason}</small></span><Icon id="icon.locked.v1" size={36} /></li> : null}</ul>;
}

function Rankings({ shell }) {
  const { navigate } = usePlay();
  // The Duel plays in chat, so go and watch it.
  const send = (command, path, options) => {
    if (path.startsWith('/api/duels/')) navigate('home');
    return shell.request(command, path, options);
  };
  return <div className="town-legacy"><LeaderboardPanel areas={shell.areas} assets={shell.assets} busy={shell.busy} onRequest={send} /></div>;
}

const PLACES = Object.freeze({
  shop: { title: 'Shop', View: Shop }, bank: { title: 'Bank', View: Bank }, quests: { title: 'Quests', View: Quests }, heal: { title: 'Healer', View: Healer }, travel: { title: 'Travel', View: Travel },
  leaderboard: { title: 'Leaderboard', View: Rankings },
});

export function TownScreen() {
  const { shell, route, navigate, back } = usePlay();
  const [speech, setSpeech] = useState(null);
  const { dashboard, areas, quests, shop } = shell;
  // The street keeps the same props until something in it changes.
  const areaNumber = Number(areas?.currentAreaNumber || 1);
  const gates = useMemo(() => (dashboard.dungeons || []).filter((dungeon) => dungeon.door?.areaNumber === areaNumber), [dashboard.dungeons, areaNumber]);
  const latest = useRef({});
  const onOpen = useCallback((spot) => latest.current.visit(spot), []);
  const onTalk = useCallback((npc) => latest.current.talk(npc), []);
  const character = dashboard.character;
  const place = PLACES[route.place];
  if (place) return <><ScreenHead title={place.title} onBack={() => back('town')} backLabel="Back to Town">{['shop', 'bank'].includes(route.place) ? <Gold amount={goldValue(character)} /> : null}</ScreenHead><place.View shell={shell} /></>;

  const town = areas?.towns?.[0];
  const health = healthValue(character);
  const quest = activeQuest(quests);
  const claimable = (quests?.quests || []).filter((entry) => entry.state === 'claimable').length;
  const chests = dashboard.dailyGoals?.chests.length || 0;
  const offered = (quests?.quests || []).filter((entry) => entry.state === 'available').length;
  const tiles = [
    { place: 'shop', icon: 'icon.gold.v1', title: 'Shop', copy: `${shop?.offers?.length || 0} things for sale` },
    { place: 'quests', icon: 'icon.quest-scroll.v1', title: 'Quests', copy: chests ? `${chests} chest${chests === 1 ? '' : 's'} to open` : claimable ? `${claimable} reward${claimable === 1 ? '' : 's'} to claim` : quest ? quest.title : `${offered} on the board`, hot: claimable + chests > 0 },
    { place: 'heal', icon: 'icon.healing.v1', title: 'Healer', copy: `${health.current}/${health.max} HP`, hot: health.current < health.max * 0.35 },
    { place: 'bank', icon: 'icon.key.v1', title: 'Bank', copy: `${Number(shop?.bank?.bankedGold || 0)} Gold safe` },
    { place: 'travel', icon: 'icon.map.v1', title: 'Travel', copy: areas?.nextLockedArea ? `Next: ${areas.nextLockedArea.name}` : 'Every Area is open' },
    { place: 'leaderboard', icon: 'icon.royal-currency.v1', title: 'Leaderboard', copy: 'Find someone to Duel' },
  ];
  const people = town?.npcs || NOBODY;
  const visit = (spot) => {
    if (spot.dungeonId) navigate({ view: 'dungeon', place: spot.dungeonId });
    else if (spot.id === 'smith') navigate('bag');
    else if (spot.id === 'raid') navigate('raid');
    else if (spot.id === 'codex') window.location.assign('/codex');
    else if (spot.id === 'games' || spot.id === 'field') { navigate('home'); shell.run(spot.id === 'games' ? 'gambling' : 'hunt'); }
    else navigate({ view: 'town', place: spot.id });
  };
  const talk = async (npc) => {
    // They speak at once. The server's line replaces it when it knows about your Quests.
    setSpeech({ npc, line: npc.dialogue || 'Hello there.' });
    const reply = await shell.request(`talk ${npc.name}`, `/api/towns/${encodeURIComponent(town.id)}/npcs/${encodeURIComponent(npc.id)}/interact`, { method: 'POST' });
    if (reply?.interaction) setSpeech((open) => (open?.npc.id === npc.id ? { npc, line: reply.interaction.dialogue } : open));
  };
  latest.current = { visit, talk };
  return <>
    <ScreenHead title={town?.name || 'Town'} copy={areas?.currentArea?.name}><Gold amount={goldValue(character)} /></ScreenHead>
    <World area={areaNumber} known={Boolean(areas)} areaName={areas?.currentArea?.name || 'Town'} hero={character} people={people} wildlife={areas?.currentAreaContent?.wildlife || NOBODY} gates={gates} raid={dashboard.raid} hotQuests={claimable + chests > 0} hotHeal={health.current < health.max * 0.35} onOpen={onOpen} onTalk={onTalk} />
    {dashboard.raid ? <RaidBanner raid={dashboard.raid} onOpen={() => navigate('raid')} /> : null}
    <ul className="town-places">{tiles.map((tile) => <li key={tile.place}><button type="button" className={tile.hot ? 'is-hot' : ''} onClick={() => navigate({ view: 'town', place: tile.place })} data-testid={`town-place-${tile.place}`}><Icon id={tile.icon} size={42} /><span><strong>{tile.title}</strong><small>{tile.copy}</small></span></button></li>)}
      <li><a href="/codex" data-testid="town-place-codex"><Icon id="icon.magic-necklace.v1" size={42} /><span><strong>Codex</strong><small>Everything you've met</small></span></a></li>
      <li><button type="button" onClick={() => { navigate('home'); shell.run('gambling'); }} data-testid="town-place-games"><Icon id="icon.crystal-currency.v1" size={42} /><span><strong>Games</strong><small>Blackjack and more, in chat</small></span></button></li></ul>
    <section className="play-section"><header><h2>People here</h2></header><ul className="play-list">{people.map((npc) => <li key={npc.id} data-testid={`town-person-${npc.id}`}><Figure entity={npc} size={64} base={false} /><div><strong>{npc.name}</strong><small>{serviceCopy(npc.service)}</small></div><Button disabled={shell.busy} onClick={() => talk(npc)} aria-label={`Talk to ${npc.name}`}>Talk</Button></li>)}</ul></section>
    <Sheet open={Boolean(speech)} title={speech?.npc.name || ''} onClose={() => setSpeech(null)} testId="town-speech">{speech ? <div className="town-speech"><Figure entity={speech.npc} size={128} move="idle" /><blockquote>{speech.line}</blockquote></div> : null}</Sheet>
  </>;
}
