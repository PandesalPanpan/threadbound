import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { BattleTheater } from '../battle/BattleTheater.jsx';
import { getActiveRun, getRunPreview, runCommand, runFrom, startRun } from '../api/play.js';
import { FormationBoard } from './FormationBoard.jsx';
import { usePlay } from './playContext.js';
import { NODE_KINDS, canFight, itemStats, joinNames, layoutMap, placeFighter, placementsFor, riskLines, runEnding, runStage, groupThreat } from './presentation.js';
import { Traits } from './TeamScreen.jsx';
import { Button, Candle, Confirm, Failure, Figure, Gold, Icon, ItemArt, Loading, Meter, Notice, ScreenHead, Sheet } from './ui.jsx';
import { useRemoteView } from './useRemoteView.js';

const NEW_RUN_DUNGEONS = new Set(['frayed-hollow']);
const SEEN_KEY = 'threadbound:last-run-battle';
const readRun = (payload) => runFrom(payload);

function storedSeen() {
  try { return window.localStorage.getItem(SEEN_KEY); } catch { return null; }
}

/** The team as candles. The room gets darker as they go out. */
export function CandleRow({ team = [], fallen = [], viewerId }) {
  const everyone = [...team.filter((fighter) => fighter.hp > 0 || fighter.kind === 'hero'), ...fallen];
  const dead = new Set(fallen.map((fighter) => fighter.id));
  return <ul className="run-candles" aria-label="Your team">{everyone.map((fighter) => {
    const out = dead.has(fighter.id);
    const ratio = fighter.hp / Math.max(1, fighter.maxHp);
    return <li key={fighter.id} className={out ? 'is-out' : ''} data-testid={`candle-${fighter.id}`}><Candle lit={!out} low={ratio < 0.35} /><span><b>{fighter.kind === 'hero' && fighter.ownerPlayerId === viewerId ? 'You' : fighter.name}</b><small>{out ? 'Dead' : `${fighter.hp}/${fighter.maxHp}`}</small></span></li>;
  })}</ul>;
}

function RiskList({ risk, team, title = 'If everyone falls' }) {
  const lines = riskLines(risk, team);
  return <section className="run-risk" data-testid="run-risk"><h2>{title}</h2><ul>{lines.map((line) => <li key={line.id}><Icon id={line.icon} size={30} /><span>{line.text}</span></li>)}{lines.length ? null : <li><span>You carry nothing to lose. You would still lose the run.</span></li>}</ul><p>Your Hero lives, keeps their Equipment, and your Gold in the Bank is safe.</p></section>;
}

function Chooser({ shell, navigate }) {
  const dungeons = shell.dashboard?.dungeons || [];
  const ready = new Map((shell.dashboard?.simpleLoop?.dungeonReadiness || []).map((entry) => [entry.dungeonId, entry]));
  const oldRun = shell.dashboard?.activeRun;
  return <>
    <ScreenHead title="Dungeons" copy="Teammates who fall in here stay dead." />
    {oldRun ? <Notice testId="old-run">You are already in {dungeons.find((dungeon) => dungeon.id === oldRun.dungeonId)?.name || 'a Dungeon'}. <button type="button" className="play-link" onClick={() => navigate('home')}>Carry on in chat</button></Notice> : null}
    <ul className="run-doors">{dungeons.map((dungeon) => {
      const deep = NEW_RUN_DUNGEONS.has(dungeon.id);
      const state = ready.get(dungeon.id);
      const pair = Number(state?.requiredHumanPlayers || dungeon.minPlayers || 1) > 1;
      return <li key={dungeon.id}><button type="button" disabled={Boolean(oldRun)} data-testid={`dungeon-door-${dungeon.id}`} className={deep ? 'is-deep' : ''} onClick={() => { if (deep) navigate({ view: 'dungeon', place: dungeon.id }); else { navigate('home'); shell.run('dungeon'); } }}>
        <Icon id="icon.dungeon.v1" size={64} /><span><strong>{dungeon.name}</strong><small>{deep ? 'A branching path to a boss. Death is permanent.' : pair ? 'Needs two players. Opens in chat.' : 'A short set of rooms. Opens in chat.'}</small></span></button></li>;
    })}</ul>
    {dungeons.length ? null : <p className="play-muted">No Dungeon is open in this Area.</p>}
  </>;
}

function Threshold({ dungeonId, navigate, onEnter, busy }) {
  const load = useCallback(() => getRunPreview(dungeonId), [dungeonId]);
  const read = useCallback((payload) => payload, []);
  const view = useRemoteView({ load, read });
  const back = () => navigate('dungeon', { replace: true });
  if (view.status === 'loading') return <><ScreenHead title="Dungeon" onBack={back} /><Loading label="Listening at the door" /></>;
  if (view.status === 'failed') return <><ScreenHead title="Dungeon" onBack={back} /><Failure error={view.error} subject="This Dungeon" onRetry={() => view.reload()} /></>;
  const { dungeon, risk, canEnter, reason } = view.data;
  return <div className="run-threshold">
    <ScreenHead title={dungeon?.name || 'Dungeon'} onBack={back} />
    <div className="run-door" aria-hidden="true"><Icon id="icon.dungeon.v1" size={168} /></div>
    <RiskList risk={risk} team={risk?.fighters || []} title="If your team falls in here" />
    <p className="run-aside">A teammate who drops to 0 HP is dead for good, even if you win that fight. You can leave with your loot between rooms.</p>
    <div className="play-dock">{canEnter ? null : <p className="play-dock__note" data-testid="enter-blocked">{reason || 'You cannot enter yet.'}</p>}<Button tone="danger" wide disabled={!canEnter || busy} onClick={onEnter} testId="enter-dungeon">Enter {dungeon?.name || 'the Dungeon'}</Button></div>
  </div>;
}

function RunMap({ run, leader, busy, act, onLeave, hero }) {
  const { rows, nodes, paths } = layoutMap(run.map);
  const open = nodes.filter((node) => node.state === 'open');
  const [picked, setPicked] = useState(null);
  const chosen = nodes.find((node) => node.id === picked) || open[0] || null;
  const scroller = useRef(null);
  const height = rows * 104 + 40;
  const top = (step) => height - 72 - step * 104;
  const here = nodes.find((node) => node.id === run.currentNodeId);
  useLayoutEffect(() => {
    const box = scroller.current;
    const focus = top((open[0] || here || nodes[0])?.step ?? 0);
    box.scrollTop = Math.max(0, focus - box.clientHeight * 0.55);
  }, [run.currentNodeId, run.id]);
  const kind = chosen ? NODE_KINDS[chosen.type] || NODE_KINDS.fight : null;
  return <div className="run-map-screen">
    <div className="run-map" ref={scroller} tabIndex={0} aria-label="Dungeon map, boss at the top">
      <div className="run-map__field" style={{ height }}>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">{paths.map((path) => <path key={path.id} className={`is-${path.state}`} vectorEffect="non-scaling-stroke" d={`M${path.from.x} ${top(path.from.step)}C${path.from.x} ${top(path.from.step) - 46} ${path.to.x} ${top(path.to.step) + 46} ${path.to.x} ${top(path.to.step)}`} />)}</svg>
        {nodes.map((node) => { const info = NODE_KINDS[node.type] || NODE_KINDS.fight; const current = node.id === run.currentNodeId; return <button type="button" key={node.id} className={`run-node is-${node.type} is-${node.state}${chosen?.id === node.id ? ' is-picked' : ''}`} style={{ left: `${node.x}%`, top: top(node.step) }} data-testid={`run-node-${node.id}`} data-state={node.state} aria-label={`${info.name}, room ${node.step + 1} of ${rows}${current ? ', you are here' : node.state === 'open' ? ', open' : node.state === 'done' ? ', cleared' : ', not reachable yet'}`} aria-pressed={chosen?.id === node.id} onClick={() => setPicked(node.id)}>{current && hero ? <Figure entity={hero} size={86} /> : <Icon id={info.icon} size={node.type === 'boss' ? 58 : 40} />}</button>; })}
      </div>
    </div>
    <div className="play-dock run-choice" data-testid="run-choice">
      {chosen ? <>
        <div className="run-choice__head"><h2>{kind.name}</h2><p>{chosen.state === 'done' ? 'Cleared.' : kind.note}</p></div>
        {chosen.threat?.length ? <ul className="run-threat" aria-label="Enemies here">{chosen.threat.map((enemy) => <li key={enemy.id}><Figure entity={{ ...enemy, isBoss: chosen.type === 'boss' && enemy.role === 'boss' }} side="foe" size={62} /><span><b>{enemy.count > 1 ? `${enemy.count} × ` : ''}{enemy.name}</b><small>{enemy.maxHp} HP, {enemy.attack} Attack</small></span></li>)}</ul> : null}
        {!leader ? <p className="play-dock__note">The leader picks the way.</p> : null}
      </> : <p>There is nowhere left to go.</p>}
      <div className="play-actions"><Button onClick={onLeave} disabled={busy || !leader} testId="run-leave">Leave with loot</Button><Button tone="danger" disabled={busy || !leader || chosen?.state !== 'open'} onClick={() => act('move', { nodeId: chosen.id })} testId="run-go">{chosen && chosen.state !== 'open' ? "Can't reach this yet" : 'Go in'}</Button></div>
    </div>
  </div>;
}

function Prepare({ run, viewerId, busy, act }) {
  const [draft, setDraft] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [healing, setHealing] = useState(false);
  const team = draft || run.team;
  const party = run.players.length > 1;
  const me = run.players.find((player) => player.playerId === viewerId);
  const ownHero = run.team.find((fighter) => fighter.kind === 'hero' && fighter.ownerPlayerId === viewerId);
  const start = canFight(run, viewerId);
  const enemies = run.enemies.flatMap((enemy) => enemy.position ? [enemy] : []);
  const potions = (run.potions || []).filter((potion) => potion.quantity > 0);
  const hurt = run.team.filter((fighter) => fighter.hp > 0 && fighter.hp < fighter.maxHp);
  const place = async (fighterId, x, y) => {
    const next = placeFighter(team, fighterId, x, y);
    if (!next) return;
    setDraft(next);
    await act('formation', { placements: placementsFor(next, viewerId) });
    setDraft(null);
  };
  return <div className="run-prepare">
        <FormationBoard fighters={team} enemies={enemies} ownerPlayerId={viewerId} selectedId={selectedId} onSelect={setSelectedId} onPlace={place} disabled={busy || (party && me?.ready)} label="The room. Enemies at the top, your team at the bottom." />
    <ul className="run-threat" aria-label="Enemies here">{groupThreat(run.enemies).map((enemy) => <li key={enemy.name}><Figure entity={enemy} side="foe" size={56} base={false} /><span><b>{enemy.count > 1 ? `${enemy.count} × ` : ''}{enemy.name}</b><small>{enemy.maxHp} HP, {enemy.attack} Attack</small></span></li>)}</ul>
    <Traits traits={run.traits} />
    <ul className="run-hp">{run.team.filter((fighter) => fighter.hp > 0).map((fighter) => <li key={fighter.id}><b>{fighter.id === ownHero?.id ? 'You' : fighter.name}</b><Meter value={fighter.hp} max={fighter.maxHp} label={`${fighter.hp} of ${fighter.maxHp} HP`} /><span>{fighter.hp}/{fighter.maxHp}</span></li>)}</ul>
    {potions.length ? <Button wide disabled={busy || !hurt.length} onClick={() => setHealing(true)} testId="run-potions">{hurt.length ? `Use a potion (${potions.reduce((sum, potion) => sum + potion.quantity, 0)} left)` : 'Everyone is at full HP'}</Button> : <p className="play-muted">No potions left.</p>}
    <RiskList risk={run.risk} team={run.team} />
    <div className="play-dock">
      {party ? <ul className="run-ready" aria-label="Ready check">{run.players.map((player) => <li key={player.playerId} className={player.ready ? 'is-ready' : ''} data-testid={`ready-${player.playerId}`}><b>{player.playerId === viewerId ? 'You' : player.name}</b> {player.ready ? 'ready' : 'not ready'}</li>)}</ul> : null}
      {party && !start.ok ? <p className="play-dock__note">{start.reason}</p> : null}
      <div className="play-actions">{party ? <Button tone={me?.ready ? 'plain' : 'primary'} disabled={busy} onClick={() => act('ready', { ready: !me?.ready })} testId="run-ready">{me?.ready ? 'Not ready' : "I'm ready"}</Button> : null}{!party || me?.leader ? <Button tone="danger" disabled={busy || !start.ok} onClick={() => act('fight')} testId="run-fight">Fight</Button> : null}</div>
    </div>
    <Sheet open={healing} title="Use a potion" onClose={() => setHealing(false)} testId="potion-sheet">{potions.map((potion) => <section key={potion.id} className="run-potion"><h3>{potion.name} <small>+{potion.heal} HP, {potion.quantity} left</small></h3><ul className="play-list">{hurt.map((fighter) => <li key={fighter.id}><Figure entity={fighter} size={52} base={false} /><div><strong>{fighter.name}</strong><Meter value={fighter.hp} max={fighter.maxHp} /><small>{fighter.hp}/{fighter.maxHp} HP</small></div><Button tone="primary" disabled={busy} onClick={async () => { await act('potion', { fighterId: fighter.id, potionId: potion.id }); setHealing(false); }} aria-label={`Give ${potion.name} to ${fighter.name}`}>Heal</Button></li>)}</ul></section>)}</Sheet>
  </div>;
}

const CARD_ICONS = Object.freeze([[/heal|hp|health|blood/i, 'icon.health.v1'], [/shield|defen|guard|iron/i, 'icon.defense-shield.v1'], [/mana|skill|song/i, 'icon.mana.v1'], [/speed|swift|quick|fast/i, 'icon.boots.v1'], [/crit|aim|sharp/i, 'icon.target.v1'], [/poison|rot|thorn/i, 'icon.poison.v1'], [/fire|ember|burn/i, 'icon.burn.v1'], [/gold|loot/i, 'icon.chest.v1'], [/attack|damage|strike|blade/i, 'icon.attack-sword.v1']]);
export const cardIcon = (card) => (CARD_ICONS.find(([pattern]) => pattern.test(`${card.description} ${card.name}`)) || [null, 'icon.arcane-flame.v1'])[1];

function Cards({ run, leader, busy, act }) {
  const [picked, setPicked] = useState(null);
  const list = useRef(null);
  useLayoutEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const context = gsap.context(() => { gsap.from('.run-card', { y: 90, rotation: (index) => (index - 1) * 5, opacity: 0, duration: 0.45, stagger: 0.09, ease: 'back.out(1.5)', clearProps: 'all' }); }, list);
    return () => context.revert();
  }, [run.version]);
  const choice = run.cardChoices.find((card) => card.id === picked);
  return <div className="run-cards-screen">
    <h2 className="run-title">Take one card</h2><p className="play-muted">It works until you leave the Dungeon.</p>
    <ul className="run-cards" ref={list} role="radiogroup" aria-label="Cards">{run.cardChoices.map((card) => <li key={card.id}><button type="button" role="radio" aria-checked={picked === card.id} className={`run-card is-${card.rarity}`} disabled={busy || !leader} onClick={() => setPicked(card.id)} data-testid={`run-card-${card.id}`}><Icon id={cardIcon(card)} size={54} /><span><strong>{card.name}</strong><span>{card.description}</span><small>{card.rarity}</small></span></button></li>)}</ul>
    <div className="play-dock">{leader ? null : <p className="play-dock__note">The leader picks the card.</p>}<div className="play-actions"><Button disabled={busy || !leader} onClick={() => act('card', { cardId: null })} testId="run-card-skip">Take nothing</Button><Button tone="primary" disabled={busy || !leader || !choice} onClick={() => act('card', { cardId: choice.id })} testId="run-card-take">{choice ? `Take ${choice.name}` : 'Pick a card'}</Button></div></div>
  </div>;
}

function RunShop({ run, leader, busy, act }) {
  const offers = run.shop?.offers || [];
  const carried = Number(run.risk?.carriedGold || 0);
  return <div className="run-shop"><h2 className="run-title">Someone is still selling down here</h2><p className="run-purse"><Gold amount={carried} /> <span>carried</span></p>
    <ul className="play-list is-paper">{offers.map((offer) => <li key={offer.sku} className={offer.sold ? 'is-sold' : ''} data-testid={`run-offer-${offer.sku}`}><ItemArt item={offer} size={56} /><div><strong>{offer.name}</strong>{offer.description ? <small>{offer.description}</small> : <small>{({ potion: 'Potion', heal: 'Healing', card: 'Card', equipment: 'Equipment', item: 'Equipment' })[offer.kind] || ''}</small>}</div><Button tone="primary" disabled={busy || !leader || offer.sold} onClick={() => act('buy', { sku: offer.sku })} aria-label={offer.sold ? `${offer.name} sold` : `Buy ${offer.name} for ${offer.price} Gold`}>{offer.sold ? 'Sold' : `${offer.price} Gold`}</Button></li>)}</ul>
    <div className="play-dock">{leader ? null : <p className="play-dock__note">The leader does the buying.</p>}<Button tone="danger" wide disabled={busy || !leader} onClick={() => act('continue')} testId="run-continue">Move on</Button></div></div>;
}

function Rest({ run, leader, busy, act }) {
  return <div className="run-rest"><div className="run-fire"><Icon id="icon.campfire.v1" size={150} /><div>{run.team.filter((fighter) => fighter.hp > 0).map((fighter, index) => <Figure key={fighter.id} entity={fighter} size={92} flip={index % 2 === 1} />)}</div></div>
    <h2 className="run-title">A moment by the fire</h2><p className="play-muted">There is time for one thing.</p>
    <ul className="run-options"><li><button type="button" disabled={busy || !leader} onClick={() => act('rest', { choice: 'heal' })} data-testid="run-rest-heal"><Icon id="icon.healing.v1" size={48} /><span><strong>Heal</strong><small>Everyone alive gets HP back.</small></span></button></li><li><button type="button" disabled={busy || !leader} onClick={() => act('rest', { choice: 'train' })} data-testid="run-rest-train"><Icon id="icon.level-up.v1" size={48} /><span><strong>Train</strong><small>Stay hurt, and hit harder for the rest of this run.</small></span></button></li></ul>
    <div className="play-dock">{leader ? null : <p className="play-dock__note">The leader decides how to spend the rest.</p>}<Button wide disabled={busy || !leader} onClick={() => act('continue')} testId="run-continue">Move on without resting</Button></div></div>;
}

function Loot({ gold, items = [] }) {
  return <ul className="run-loot">{gold ? <li><Icon id="icon.gold.v1" size={40} /><span><strong>{gold} Gold</strong></span></li> : null}{items.map((item, index) => <li key={item.id || index}><ItemArt item={item} size={44} /><span><strong>{item.name}</strong><small>{itemStats(item).map((stat) => `${stat.text} ${stat.label}`).join(', ')}</small></span></li>)}{!gold && !items.length ? <li><span>Nothing yet.</span></li> : null}</ul>;
}

function Aftermath({ run, leader, busy, onContinue, onLeave }) {
  const battle = run.lastBattle;
  const dead = (run.fallen || []).filter((fighter) => (battle.deaths || []).includes(fighter.id));
  const rewards = battle.rewards || {};
  const gold = Number(rewards.gold || 0); const items = rewards.items || (rewards.item ? [rewards.item] : []);
  const xp = Number(rewards.xp ?? rewards.experience ?? 0);
  return <div className="run-aftermath">
    <h2 className="run-title">{dead.length ? `You won. ${joinNames(dead.map((fighter) => fighter.name))} ${dead.length === 1 ? 'did' : 'did'} not make it.` : 'You won, and everyone is still standing'}</h2>
    <div className="run-survivors" aria-hidden="true">{run.team.filter((fighter) => fighter.hp > 0).map((fighter, index) => <Figure key={fighter.id} entity={fighter} size={dead.length ? 84 : 116} flip={index % 2 === 1} />)}</div>
    {dead.length ? <ul className="run-dead">{dead.map((fighter) => <li key={fighter.id}><Figure entity={fighter} size={104} base={false} /><Candle lit={false} size={52} /><span><b>{fighter.name}</b><small>Level {fighter.level} {fighter.roleLabel || fighter.role}. Their Equipment is in your loot.</small></span></li>)}</ul> : null}
    <section><h3>From this fight</h3><Loot gold={gold} items={items} />{xp ? <p className="play-muted">+{xp} XP</p> : null}</section>
    <section><h3>All your loot so far</h3><p className="run-purse"><Gold amount={run.loot?.gold} /> <span>and {run.loot?.items?.length || 0} item{run.loot?.items?.length === 1 ? '' : 's'}. It is yours only if you get out.</span></p></section>
    <div className="play-dock"><div className="play-actions"><Button disabled={busy || !leader || run.phase === 'card'} onClick={onLeave} testId="run-leave">Leave with loot</Button><Button tone="danger" disabled={busy} onClick={onContinue} testId="run-deeper">{run.phase === 'card' ? 'Pick your card' : 'Go deeper'}</Button></div>{run.phase === 'card' ? <p className="play-dock__note">You can leave after picking a card.</p> : null}</div>
  </div>;
}

function RunEnd({ run, onDone }) {
  const ending = runEnding(run);
  return <div className={`run-end is-${run.status}`} data-testid="run-end">
    <h1>{ending.title}</h1><p>{ending.copy}</p>
    {ending.fallen.length ? <section data-testid="run-fallen"><h2>{ending.fallen.length === 1 ? 'Dead' : `${ending.fallen.length} dead`}</h2><ul className="run-dead">{ending.fallen.map((fighter) => <li key={fighter.id}><Figure entity={fighter} size={104} base={false} /><Candle lit={false} size={52} /><span><b>{fighter.name}</b><small>Level {fighter.level} {fighter.roleLabel || fighter.role}</small></span></li>)}</ul></section> : <section data-testid="run-fallen"><h2>Nobody died</h2></section>}
    {ending.kept ? <section data-testid="run-kept"><h2>You keep</h2><Loot gold={ending.gold} items={ending.items} /></section> : <><section data-testid="run-lost"><h2>Lost</h2><Loot gold={ending.lostGold} items={ending.items} /></section><section data-testid="run-kept"><h2>You still have</h2><p>Your Hero, everything your Hero wears, and your Gold in the Bank.</p></section></>}
    <div className="play-dock"><Button tone="primary" wide onClick={onDone} testId="run-done">{ending.kept ? 'Back to Town' : 'Hire a new team'}</Button></div>
  </div>;
}

export function DungeonScreen() {
  const { shell, route, navigate } = usePlay();
  const view = useRemoteView({ load: getActiveRun, read: readRun, pulse: shell.dashboard });
  const [seen, setSeen] = useState(storedSeen);
  const [aftermath, setAftermath] = useState(storedSeen);
  const [watched, setWatched] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [ended, setEnded] = useState(null);
  const [doneId, setDoneId] = useState(null);
  const last = useRef(null);
  const viewerId = shell.dashboard?.character?.id;

  // The server forgets a finished run. Keep the ending on screen until it is read.
  const live = view.data?.id === doneId ? null : view.data;
  useEffect(() => {
    if (live) last.current = live;
    if (live?.phase === 'finished') setEnded(live);
    if (view.status === 'ready' && !live && last.current && last.current.phase !== 'finished' && last.current.id !== doneId) setEnded({ ...last.current, gone: true });
  }, [live, view.status, doneId]);
  const run = live || (ended && !ended.gone ? ended : null);

  useEffect(() => { setWatched(false); }, [run?.lastBattle?.id]);

  if (view.status === 'loading') return <><ScreenHead title="Dungeons" /><Loading label="Holding a light up" /></>;
  if (view.status === 'failed') return <><ScreenHead title="Dungeons" /><Failure error={view.error} subject="The Dungeon" onRetry={() => view.reload()}><Button onClick={() => { navigate('home'); shell.run('dungeon'); }}>Dungeons in chat</Button></Failure></>;
  if (!run && ended?.gone) return <><ScreenHead title={ended.name} /><section className="play-failure"><h2>This run is over</h2><p>Your partner ended it, or it finished while you were away. The result is in chat.</p><div className="play-actions"><Button tone="primary" onClick={() => { setEnded(null); last.current = null; navigate('home'); }}>Read it in chat</Button></div></section></>;

  if (!run) {
    if (route.place) return <><Threshold dungeonId={route.place} navigate={navigate} busy={view.busy} onEnter={async () => { if (await view.act(() => startRun(route.place))) navigate('dungeon', { replace: true }); }} />{view.notice ? <Notice tone="bad" onClose={view.clearNotice} testId="run-error">{view.notice}</Notice> : null}</>;
    return <Chooser shell={shell} navigate={navigate} />;
  }

  const stage = runStage(run, { seenBattleId: seen, aftermathId: aftermath });
  const leader = run.players.length < 2 || run.players.some((player) => player.playerId === viewerId && player.leader);
  const act = async (action, body) => { const result = await view.act(() => runCommand(run, action, body)); if (result) shell.refresh(); return result; };
  const battle = run.lastBattle;

  if (stage === 'fight') {
    const mortalIds = [...run.team, ...(run.fallen || [])].filter((fighter) => fighter.kind === 'teammate').map((fighter) => fighter.id);
    const finish = () => { try { window.localStorage.setItem(SEEN_KEY, battle.id); } catch { /* It will just play again next time. */ } setSeen(battle.id); };
    return <div className="fight-screen" data-testid="run-battle"><header className="fight-head"><h1>{run.name}</h1></header>
      <BattleTheater key={battle.id} replay={battle.arenaReplay} assets={shell.assets} variant="full" mortalIds={mortalIds} playheadKey={battle.id} onComplete={() => setWatched(true)} finalTitle={battle.outcome === 'victory' ? '' : 'Your team has fallen'}>
        <div className="fight-next">{watched ? <Button tone="primary" wide onClick={finish} testId="run-after-fight">{battle.outcome === 'victory' ? 'See what it cost' : 'See what is left'}</Button> : null}</div>
      </BattleTheater></div>;
  }
  if (stage === 'finished') return <RunEnd run={run} onDone={() => { setDoneId(run.id); setEnded(null); last.current = null; view.set(null); shell.refresh(); navigate(run.status === 'lost' ? 'team' : 'town'); }} />;

  const rooms = layoutMap(run.map);
  const here = rooms.nodes.find((node) => node.id === run.currentNodeId);
  const hero = run.team.find((fighter) => fighter.kind === 'hero' && fighter.ownerPlayerId === viewerId) || run.team.find((fighter) => fighter.kind === 'hero');
  const props = { run, leader, busy: view.busy, act, viewerId };
  return <div className={`run is-${stage}`} data-testid={`run-${stage}`}>
    <header className="run-head"><div><h1>{run.name}</h1><p>{here ? `Room ${here.step + 1} of ${rooms.rows}` : 'At the entrance'}</p></div><div className="run-head__loot"><Gold amount={run.loot?.gold} label="Gold found" /><span><Icon id="icon.chest.v1" size={24} /><b>{run.loot?.items?.length || 0}</b><span className="sr-only"> items found</span></span></div></header>
    <CandleRow team={run.team} fallen={run.fallen} viewerId={viewerId} />
    {view.notice ? <Notice tone="bad" onClose={view.clearNotice} testId="run-error">{view.notice}</Notice> : null}
    {run.cards?.length && stage !== 'card' ? <details className="run-held"><summary>{run.cards.length} card{run.cards.length === 1 ? '' : 's'} in play</summary><ul>{run.cards.map((card) => <li key={card.id}><Icon id={cardIcon(card)} size={26} /><span><b>{card.name}</b> {card.description}</span></li>)}</ul></details> : null}
    {stage === 'map' ? <RunMap {...props} hero={hero} onLeave={() => setLeaving(true)} /> : null}
    {stage === 'prepare' ? <Prepare {...props} /> : null}
    {stage === 'card' ? <Cards {...props} /> : null}
    {stage === 'shop' ? <RunShop {...props} /> : null}
    {stage === 'rest' ? <Rest {...props} /> : null}
    {stage === 'aftermath' ? <Aftermath {...props} onContinue={() => setAftermath(battle.id)} onLeave={() => setLeaving(true)} /> : null}
    <Confirm open={leaving} title={`Leave ${run.name}?`} tone="primary" confirmLabel="Leave with loot" cancelLabel="Stay in here" busy={view.busy} onClose={() => setLeaving(false)} testId="leave-confirm" onConfirm={async () => { await act('leave'); setLeaving(false); }}>
      <p>You keep {run.loot?.gold || 0} Gold and {run.loot?.items?.length || 0} item{run.loot?.items?.length === 1 ? '' : 's'}. {joinNames(run.team.filter((fighter) => fighter.kind === 'teammate' && fighter.hp > 0).map((fighter) => fighter.name)) || 'You'} {run.team.filter((fighter) => fighter.kind === 'teammate' && fighter.hp > 0).length === 1 ? 'comes' : 'come'} home alive. The run ends here.</p>
    </Confirm>
  </div>;
}
