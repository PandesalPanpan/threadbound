import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { BattleTheater } from '../battle/BattleTheater.jsx';
import { standingReplay } from '../battle/standingReplay.js';
import { getActiveRun, getRun, getRunPreview, runCommand, runFrom, startRun } from '../api/play.js';
import { BestLevel, LevelPicker, RunEvent } from './DungeonDepth.jsx';
import { FormationBoard } from './FormationBoard.jsx';
import { fetchArt } from '../shell/getReady.js';
import { guessRunCommand } from '../shell/optimistic.js';
import { usePlay } from './playContext.js';
import { NODE_KINDS, battleCost, canFight, itemStats, itemSummary, joinNames, layoutMap, nextRooms, placeFighter, placementsFor, riskLines, roomKind, runEnding, runStage, sameRoom, groupThreat } from './presentation.js';
import { AreaStrip } from '../world/World.jsx';
import { Traits } from './Traits.jsx';
import { Button, Candle, Confirm, Failure, Figure, Gold, Icon, ItemArt, Loading, Meter, Notice, ScreenHead, Sheet } from './ui.jsx';
import { prepareView, rememberedView, useRemoteView } from './useRemoteView.js';

const SEEN_KEY = 'threadbound:last-run-battle';
const OPEN_KEY = 'threadbound:open-run';
const readRun = (payload) => runFrom(payload);

/** The run being played, and the Gold carried into it, until its ending has been read. */
function openRun() {
  try { return JSON.parse(window.localStorage.getItem(OPEN_KEY)); } catch { return null; }
}
function setOpenRun(open) {
  try { if (open) window.localStorage.setItem(OPEN_KEY, JSON.stringify(open)); else window.localStorage.removeItem(OPEN_KEY); } catch { /* A reload will not find the ending. */ }
}

/** The server lists only active runs, so the last fight and the ending are asked for by id. */
async function loadRun() {
  const active = await getActiveRun();
  const open = openRun();
  if (runFrom(active) || !open?.id) return active;
  try {
    return await getRun(open.id);
  } catch (error) {
    if (error.status !== 404) throw error;
    setOpenRun(null);
    return { run: null };
  }
}

function storedSeen() {
  try { return window.localStorage.getItem(SEEN_KEY); } catch { return null; }
}

/** Replies can overtake each other, so an older one never replaces a newer one. Only a fight brings its replay. */
function newerRun(next, last) {
  if (!next || next.id !== last?.id) return next;
  if (next.version < last.version) return last;
  const fought = last.lastBattle;
  return next.lastBattle && !next.lastBattle.arenaReplay && next.lastBattle.id === fought?.id ? { ...next, lastBattle: { ...next.lastBattle, arenaReplay: fought.arenaReplay } } : next;
}

/**
 * Partners often tap at the same moment. The later tap still counts if it means
 * the same thing now: the same stop, and nothing it depends on has changed.
 */
function stillMeant(run, latest, action, body = {}) {
  if (latest?.id !== run.id || latest.phase !== run.phase || latest.currentNodeId !== run.currentNodeId) return false;
  if (action === 'ready') return sameRoom(run, latest);
  if (action === 'fight') return sameRoom(run, latest) && canFight(latest, latest.players.find((player) => player.leader)?.playerId).ok;
  if (action === 'potion') return latest.team.some((fighter) => fighter.id === body.fighterId && fighter.hp < fighter.maxHp);
  // Never more potions than the button said.
  if (action === 'heal') return latest.healPlan?.length > 0 && latest.healPlan.length <= run.healPlan.length;
  if (action === 'buy') return latest.shop?.offers.some((offer) => offer.sku === body.sku && !offer.sold);
  return true;
}

async function sendCommand(shown, latest, action, body) {
  // The tap before this one was refused, so what the player was looking at never happened.
  if (!stillMeant(shown, latest, action, body)) throw Object.assign(new Error('The run changed.'), { code: 'stale_run', unsent: true });
  for (let run = latest, tries = 1; ; tries += 1) {
    try {
      return await runCommand(run, action, body);
    } catch (error) {
      if (error.code !== 'stale_run' || tries > 2) throw error;
      run = runFrom(await getActiveRun());
      if (!stillMeant(shown, run, action, body)) throw error;
    }
  }
}

/** Commands that change the Hero's HP, potions or Gold, or start or end a run, for the rest of the game to pick up. */
const CHANGES_HERO = Object.freeze({ potion: {}, heal: {}, rest: {}, event: {}, buy: {}, fight: { resume: true }, leave: { resume: true } });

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

const usablePotions = (run) => (run.potions || []).filter((potion) => potion.quantity > 0);
const potionCount = (run) => Math.min(run.potionsLeft ?? Infinity, usablePotions(run).reduce((sum, potion) => sum + potion.quantity, 0));
const hurtFighters = (run) => run.team.filter((fighter) => fighter.hp > 0 && fighter.hp < fighter.maxHp);
const nameFor = (fighter, viewerId) => (fighter.kind === 'hero' && fighter.ownerPlayerId === viewerId ? 'You' : fighter.name);

/** Heals everyone worth a potion in one tap, and says first how many it takes. */
function HealTeam({ run, busy, act, onDone }) {
  const count = run.healPlan?.length || 0;
  if (count < 2) return null;
  return <Button tone="primary" wide disabled={busy} onClick={() => { act('heal'); onDone?.(); }} testId="run-heal-team">Heal the team with {count} potions</Button>;
}

function PotionSheet({ run, open, busy, act, onClose }) {
  return <Sheet open={open} title="Use a potion" onClose={onClose} testId="potion-sheet"><p className="play-muted">Each player can use 3 potions in one run.{run.potionsLeft === undefined ? '' : ` You have ${run.potionsLeft} left.`}</p><HealTeam run={run} busy={busy} act={act} onDone={onClose} />{usablePotions(run).map((potion) => <section key={potion.id} className="run-potion"><h3>{potion.name} <small>+{potion.heal} HP, {potion.quantity} to use</small></h3><ul className="play-list">{hurtFighters(run).map((fighter) => <li key={fighter.id}><Figure entity={fighter} size={52} base={false} /><div><strong>{fighter.name}</strong><Meter value={fighter.hp} max={fighter.maxHp} /><small>{fighter.hp}/{fighter.maxHp} HP</small></div><Button tone="primary" disabled={busy} onClick={() => { act('potion', { fighterId: fighter.id, potionId: potion.id }); onClose(); }} aria-label={`Give ${potion.name} to ${fighter.name}`}>Heal</Button></li>)}</ul></section>)}</Sheet>;
}

/** Who is left, how hurt they are, and what the last fight took from each of them. */
function TeamHealth({ run, viewerId, busy, act, cost }) {
  const [choosing, setChoosing] = useState(false);
  const potions = usablePotions(run);
  const left = potionCount(run);
  const only = potions.length === 1 ? potions[0] : null;
  return <section className="run-team" data-testid="run-team"><header><h3>Your team</h3><span>{left ? `${left} potion${left === 1 ? '' : 's'} left` : run.potionsLeft === 0 ? 'All 3 potions used' : 'No potions'}</span></header>
    <ul>{run.team.filter((fighter) => fighter.hp > 0).map((fighter) => { const lost = cost.get(fighter.id) || 0; const hurt = fighter.hp < fighter.maxHp; return <li key={fighter.id} data-testid={`run-team-${fighter.id}`}><Figure entity={fighter} size={58} base={false} />
      <div><p><b>{nameFor(fighter, viewerId)}</b><span>{fighter.hp}/{fighter.maxHp}</span></p><Meter value={fighter.hp} max={fighter.maxHp} lost={lost} label={`${fighter.hp} of ${fighter.maxHp} HP`} />{lost ? <small className="run-team__lost">−{lost} in that fight</small> : <small>Not a scratch</small>}</div>
      {hurt && left ? <Button tone="primary" disabled={busy} onClick={() => { if (only) act('potion', { fighterId: fighter.id, potionId: only.id }); else setChoosing(true); }} aria-label={only ? `Give ${only.name} to ${fighter.name}` : `Choose a potion for ${fighter.name}`}>{only ? `+${Math.min(only.heal, fighter.maxHp - fighter.hp)} HP` : 'Heal'}</Button> : null}</li>; })}</ul>
    <HealTeam run={run} busy={busy} act={act} />
    <PotionSheet run={run} open={choosing} busy={busy} act={act} onClose={() => setChoosing(false)} />
  </section>;
}

/** The rooms ahead, each one tap away. Walking in is safe: the fight only starts in there. */
function NextRooms({ run, busy, onGo }) {
  const rooms = nextRooms(run);
  if (!rooms.length) return null;
  return <section className="run-ahead" data-testid="run-ahead"><h3>{rooms.length === 1 ? 'Next room' : 'Next rooms'}</h3><ul>{rooms.map((room) => { const kind = roomKind(room); const enemies = groupThreat(room.threat); return <li key={room.id} className={`is-${room.type}`}><Icon id={kind.icon} size={34} /><div><b>{kind.name}</b>{enemies.length ? enemies.map((enemy) => <small key={enemy.name}><strong>{enemy.count > 1 ? `${enemy.count} × ` : ''}{enemy.name}</strong> {enemy.maxHp} HP, {enemy.attack} Attack</small>) : <small>{kind.note}</small>}</div>{onGo ? <Button disabled={busy} onClick={() => onGo(room)} testId={`run-ahead-${room.id}`} aria-label={`Go in: ${[kind.name, ...enemies.map((enemy) => enemy.name)].join(', ')}`}>Go in</Button> : null}</li>; })}</ul></section>;
}

function RiskList({ risk, team, title = 'If everyone falls' }) {
  const lines = riskLines(risk, team);
  return <section className="run-risk" data-testid="run-risk"><h2>{title}</h2><ul>{lines.map((line) => <li key={line.id}><Icon id={line.icon} size={30} /><span>{line.text}</span></li>)}{lines.length ? null : <li><span>You carry nothing to lose. You would still lose the run.</span></li>}</ul><p>Your Hero lives, keeps their Equipment, and your Gold in the Bank is safe. A fight that reaches 60 seconds counts as lost.</p></section>;
}

const doorCopy = (door) => [door.recommendedLevel ? `From level ${door.recommendedLevel}` : null, door.players > 1 ? 'two players' : null].filter(Boolean).join(', ');

const asIs = (payload) => payload;

function Chooser({ shell, navigate }) {
  const here = Number(shell.areas?.currentAreaNumber || 1);
  const reached = Number(shell.areas?.highestUnlockedAreaNumber || 1);
  const known = shell.dashboard?.dungeons || [];
  const oldRun = shell.dashboard?.activeRun;
  // The Dungeons of the Area you are in come first, then the ones you can travel to.
  const dungeons = known.filter((dungeon) => dungeon.door).sort((left, right) => Number(right.door.areaNumber === here) - Number(left.door.areaNumber === here) || left.door.areaNumber - right.door.areaNumber || left.door.recommendedLevel - right.door.recommendedLevel);
  // One of these is almost certainly the next tap.
  const open = oldRun ? '' : dungeons.filter(({ door }) => !(door.mustBeInArea && door.areaNumber > reached)).map(({ id }) => id).join('|');
  useEffect(() => { for (const id of open.split('|').filter(Boolean)) prepareView(`door:${id}`, () => getRunPreview(id), asIs); }, [open]);
  return <>
    <ScreenHead title="Dungeons" copy="Teammates who fall in here stay dead." />
    {oldRun ? <Notice testId="old-run">You are already in {known.find((dungeon) => dungeon.id === oldRun.dungeonId)?.name || 'a Dungeon'}. <button type="button" className="play-link" onClick={() => navigate('home')}>Carry on in chat</button></Notice> : null}
    <ul className="run-doors">{dungeons.map(({ id, name, door }) => {
      const closed = door.mustBeInArea && door.areaNumber > reached;
      return <li key={id}><button type="button" disabled={Boolean(oldRun) || closed} data-area={door.areaNumber} data-testid={`dungeon-door-${id}`} onClick={() => navigate({ view: 'dungeon', place: id })}>
        <Figure entity={{ ...door.boss, isBoss: true }} side="foe" size={96} base={false} /><span><strong>{name}</strong><small>{doorCopy(door)}</small>{closed ? <small>Reach {door.areaName} first</small> : door.opensArea && door.opensArea.number > reached ? <small className="run-doors__prize">Opens {door.opensArea.name}</small> : door.mustBeInArea && door.areaNumber !== here ? <small>In {door.areaName}</small> : null}<BestLevel best={door.bestLevel} /></span>{closed ? <Icon id="icon.locked.v1" size={32} /> : null}</button></li>;
    })}</ul>
    {dungeons.length ? null : <p className="play-muted">No Dungeon is open right now.</p>}
  </>;
}

/** The team walks into the dark while the server draws the map. */
function GoingIn({ name, area, shell }) {
  const team = rememberedView('team')?.fighters || [{ ...shell.dashboard?.character, kind: 'hero' }];
  return <div className="run-going-in" data-area={area} data-testid="run-going-in" role="status">
    <Icon id="icon.dungeon.v1" size={230} />
    <div className="run-survivors" aria-hidden="true">{team.map((fighter) => <Figure key={fighter.id} entity={fighter} size={112} base={false} move="idle" />)}</div>
    <p>Into {name || 'the dark'}…</p>
  </div>;
}

function Threshold({ dungeonId, area, shell, navigate, onEnter, busy }) {
  const load = useCallback(() => getRunPreview(dungeonId), [dungeonId]);
  const view = useRemoteView({ name: `door:${dungeonId}`, load, read: asIs });
  const [picked, setPicked] = useState(null);
  const back = () => navigate('dungeon', { replace: true });
  const assets = shell.assets;
  // The map is the next thing to see.
  useEffect(() => { fetchArt([...Object.values(NODE_KINDS).map((kind) => ({ visualAssetId: kind.icon })), { visualAssetId: 'icon.chest.v1' }], assets, ['icon']); }, [assets]);
  if (busy) return <GoingIn name={view.data?.dungeon?.name} area={area} shell={shell} />;
  if (view.status === 'loading') return <><ScreenHead title="Dungeon" onBack={back} /><Loading label="Listening at the door" /></>;
  if (view.status === 'failed') return <><ScreenHead title="Dungeon" onBack={back} /><Failure error={view.error} subject="This Dungeon" onRetry={() => view.reload()} /></>;
  const { dungeon, risk, canEnter, reason, problem, players = [] } = view.data;
  const levels = dungeon?.levels || [];
  // The hardest one they know they can beat. The next is one tap away, and says what it adds.
  const level = picked || Math.max(1, levels.filter((entry) => entry.beaten).length);
  const locked = levels[level - 1]?.open === false;
  const fix = problem === 'wrong_area' ? { label: 'Open the map', go: () => navigate({ view: 'town', place: 'travel' }) } : ['party_required', 'not_ready', 'party_too_big'].includes(problem) ? { label: 'Open your party', go: () => { navigate('home'); shell.run('party'); } } : null;
  return <div className="run-threshold">
    <ScreenHead title={dungeon?.name || 'Dungeon'} onBack={back} />
    <div className="run-door" data-area={area} aria-hidden="true"><Icon id="icon.dungeon.v1" size={168} />{dungeon?.boss ? <Figure entity={{ ...dungeon.boss, isBoss: true }} side="foe" size={120} base={false} move="idle" /> : null}</div>
    {dungeon?.boss || dungeon?.recommendedLevel ? <p className="run-lead">{dungeon.boss ? `${dungeon.boss.name} waits at the end.` : ''}{dungeon.recommendedLevel && level === 1 ? ` Best from level ${dungeon.recommendedLevel}.` : ''}</p> : null}
    {dungeon?.opensArea ? <p className="run-prize" data-testid="enter-opens">Win to open <b>{dungeon.opensArea.name}</b></p> : null}
    {levels.length ? <LevelPicker levels={levels} level={level} onPick={setPicked} leading={players.length < 2 || players[0].playerId === shell.dashboard?.character?.id} /> : null}
    {dungeon?.bossRage && level === 1 ? <Notice tone="bad" testId="enter-rage">{dungeon.boss.name} keeps winning. It now has +{dungeon.bossRage}% HP and Attack until someone beats it.</Notice> : null}
    {players.length < 2 && !Number(risk?.teammates || 0) ? <Notice tone="bad" testId="enter-alone">You have no teammates. Almost nobody comes back alone. <button type="button" className="play-link" onClick={() => navigate('team')}>Hire someone first</button></Notice> : null}
    <RiskList risk={risk} team={risk?.fighters || []} title="If your team falls in here" />
    <p className="run-aside">A teammate who drops to 0 HP is dead for good, even if you win that fight. You can leave with your loot any time you are not in a fight.</p>
    {players.length > 1 ? <p className="run-aside" data-testid="enter-party">{joinNames(players.map((player) => player.name))} go in together, each with one teammate. If either of you leaves, the run ends for both.</p> : null}
    <p className="run-aside">Until you are out, you can't Shop, sell, upgrade, cook, put Gold in the Bank, or change your party. <button type="button" className="play-link" onClick={() => navigate({ view: 'town', place: 'bank' })}>Put Gold in the Bank first</button></p>
    <div className="play-dock">{canEnter && !locked ? null : <p className="play-dock__note" data-testid="enter-blocked">{canEnter ? `Beat level ${level - 1} first.` : reason || 'You cannot enter yet.'}</p>}{fix ? <Button tone="primary" wide onClick={fix.go} testId="enter-fix">{fix.label}</Button> : null}<Button tone="danger" wide disabled={!canEnter || locked || busy} onClick={() => onEnter(level)} testId="enter-dungeon">Enter {dungeon?.name || 'the Dungeon'}{level > 1 ? `, level ${level}` : ''}</Button></div>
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
  const kind = chosen ? roomKind(chosen) : null;
  return <div className="run-map-screen">
    <div className="run-map" ref={scroller} tabIndex={0} aria-label="Dungeon map, boss at the top">
      <div className="run-map__field" style={{ height }}>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">{paths.map((path) => <path key={path.id} className={`is-${path.state}`} vectorEffect="non-scaling-stroke" d={`M${path.from.x} ${top(path.from.step)}C${path.from.x} ${top(path.from.step) - 46} ${path.to.x} ${top(path.to.step) + 46} ${path.to.x} ${top(path.to.step)}`} />)}</svg>
        {nodes.map((node) => { const info = roomKind(node); const current = node.id === run.currentNodeId; return <button type="button" key={node.id} className={`run-node is-${node.type} is-${node.state}${chosen?.id === node.id ? ' is-picked' : ''}`} style={{ left: `${node.x}%`, top: top(node.step) }} data-testid={`run-node-${node.id}`} data-state={node.state} aria-label={`${info.name}, room ${node.step + 1} of ${rows}${current ? ', you are here' : node.state === 'open' ? ', open' : node.state === 'done' ? ', cleared' : ', not reachable yet'}`} aria-pressed={chosen?.id === node.id} onClick={() => setPicked(node.id)}>{current && hero ? <Figure entity={hero} size={86} /> : node.event ? <span className="run-node__what" aria-hidden="true">?</span> : <Icon id={info.icon} size={node.type === 'boss' ? 58 : 40} />}</button>; })}
      </div>
    </div>
    <div className="play-dock run-choice" data-testid="run-choice">
      {run.lastEvent?.text && run.lastEvent.nodeId === run.currentNodeId ? <p className="depth-note" role="status" data-testid="event-result">{run.lastEvent.text}</p> : null}
      {chosen ? <>
        <div className="run-choice__head"><h2>{kind.name}</h2><p>{chosen.state === 'done' ? 'Cleared.' : kind.note}</p></div>
        {chosen.threat?.length ? <ul className="run-threat" aria-label="Enemies here">{chosen.threat.map((enemy) => <li key={enemy.id}><Figure entity={enemy} side="foe" size={62} /><span><b>{enemy.count > 1 ? `${enemy.count} × ` : ''}{enemy.name}</b><small>{enemy.maxHp} HP, {enemy.attack} Attack</small>{enemy.behavior ? <small>{enemy.behavior}</small> : null}</span></li>)}</ul> : null}
        {!leader ? <p className="play-dock__note">The leader picks the way.</p> : null}
      </> : <p>There is nowhere left to go.</p>}
      <div className="play-actions"><Button onClick={onLeave} disabled={busy} testId="run-leave">Leave with loot</Button><Button tone="danger" disabled={busy || !leader || chosen?.state !== 'open'} onClick={() => act('move', { nodeId: chosen.id })} testId="run-go">{chosen && chosen.state !== 'open' ? "Can't reach this yet" : 'Go in'}</Button></div>
    </div>
  </div>;
}

function Prepare({ run, viewerId, busy, act }) {
  const [selectedId, setSelectedId] = useState(null);
  const [healing, setHealing] = useState(false);
  const { team } = run;
  const party = run.players.length > 1;
  const me = run.players.find((player) => player.playerId === viewerId);
  const ownHero = run.team.find((fighter) => fighter.kind === 'hero' && fighter.ownerPlayerId === viewerId);
  const start = canFight(run, viewerId);
  const enemies = run.enemies.flatMap((enemy) => enemy.position ? [enemy] : []);
  const potions = usablePotions(run);
  const hurt = hurtFighters(run);
  const place = (fighterId, x, y) => {
    const next = placeFighter(team, fighterId, x, y);
    if (next) act('formation', { placements: placementsFor(next, viewerId) });
  };
  return <div className="run-prepare">
        <FormationBoard fighters={team} enemies={enemies} ownerPlayerId={viewerId} selectedId={selectedId} onSelect={setSelectedId} onPlace={place} disabled={busy || (party && me?.ready)} label="The room. Enemies at the top, your team at the bottom." />
    <ul className="run-threat" aria-label="Enemies here">{groupThreat(run.enemies).map((enemy) => <li key={enemy.name}><Figure entity={enemy} side="foe" size={56} base={false} /><span><b>{enemy.count > 1 ? `${enemy.count} × ` : ''}{enemy.name}</b><small>{enemy.maxHp} HP, {enemy.attack} Attack</small>{enemy.behavior ? <small>{enemy.behavior}</small> : null}</span></li>)}</ul>
    <Traits traits={run.traits} fighters={run.team} />
    <ul className="run-hp">{run.team.filter((fighter) => fighter.hp > 0).map((fighter) => <li key={fighter.id}><b>{fighter.id === ownHero?.id ? 'You' : fighter.name}</b><Meter value={fighter.hp} max={fighter.maxHp} label={`${fighter.hp} of ${fighter.maxHp} HP`} /><span>{fighter.hp}/{fighter.maxHp}</span></li>)}</ul>
    {potions.length ? null : <p className="play-muted">{run.potionsLeft === 0 ? 'You used all 3 potions for this run.' : 'No potions with you. Each player can use 3 in one run.'}</p>}
    <RiskList risk={run.risk} team={run.team} />
    <div className="play-dock">
      {party ? <ul className="run-ready" aria-label="Ready check">{run.players.map((player) => <li key={player.playerId} className={player.ready ? 'is-ready' : ''} data-testid={`ready-${player.playerId}`}><b>{player.playerId === viewerId ? 'You' : player.name}</b> {player.ready ? 'ready' : 'not ready'}</li>)}</ul> : null}
      {party && !start.ok ? <p className="play-dock__note">{start.reason}</p> : null}
      <div className="play-actions">{potions.length && hurt.length ? <Button disabled={busy} onClick={() => setHealing(true)} testId="run-potions">Use a potion</Button> : null}{party ? <Button tone={me?.ready ? 'plain' : 'primary'} disabled={busy} onClick={() => act('ready', { ready: !me?.ready })} testId="run-ready">{me?.ready ? 'Not ready' : "I'm ready"}</Button> : null}{!party || me?.leader ? <Button tone="danger" disabled={busy || !start.ok} onClick={() => act('fight')} testId="run-fight">Fight</Button> : null}</div>
    </div>
    <PotionSheet run={run} open={healing} busy={busy} act={act} onClose={() => setHealing(false)} />
  </div>;
}

/** The team steps up to the enemies this room already showed, for as long as the server takes to decide the fight. */
function SteppingUp({ run, assets }) {
  const replay = useMemo(() => standingReplay(run), [run]);
  return <div className="fight-screen" data-testid="fight-waiting"><header className="fight-head"><h1>{run.name}</h1></header>
    <BattleTheater replay={replay} assets={assets} variant="full" waiting><div className="fight-next" /></BattleTheater></div>;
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
  const purse = Number(run.loot?.gold || 0);
  const healthy = run.team.every((fighter) => fighter.hp >= fighter.maxHp);
  const blocked = (offer) => (offer.sold ? 'Sold' : offer.price > purse ? `${offer.price - purse} Gold short` : offer.kind === 'heal' && healthy ? 'All at full HP' : null);
  // The room is known before its goods are: only the server knows what is on the shelf.
  if (!run.shop) return <div className="run-shop"><h2 className="run-title">Someone is still selling down here</h2><Loading label="Laying out the goods" /></div>;
  return <div className="run-shop"><h2 className="run-title">Someone is still selling down here</h2><p className="run-purse"><Gold amount={purse} /> <span>found in this run. Only that Gold is good here.</span></p>
    <ul className="play-list is-paper">{offers.map((offer) => <li key={offer.sku} className={offer.sold ? 'is-sold' : ''} data-testid={`run-offer-${offer.sku}`}><ItemArt item={offer} size={56} /><div><strong>{offer.name}</strong><small>{offer.item ? itemSummary(offer.item) : offer.description || ({ heal: 'Heals everyone still alive', card: 'Card' })[offer.kind] || ''}</small>{blocked(offer) && !offer.sold ? <small className="run-short">{blocked(offer)}</small> : null}</div><Button tone={blocked(offer) ? 'plain' : 'primary'} disabled={busy || !leader || Boolean(blocked(offer))} onClick={() => act('buy', { sku: offer.sku })} aria-label={blocked(offer) ? `${offer.name}, ${offer.price} Gold: ${blocked(offer)}` : `Buy ${offer.name} for ${offer.price} Gold`}>{offer.sold ? 'Sold' : `${offer.price} Gold`}</Button></li>)}</ul>
    <div className="play-dock">{leader ? null : <p className="play-dock__note">The leader does the buying.</p>}<Button tone="danger" wide disabled={busy || !leader} onClick={() => act('continue')} testId="run-continue">Move on</Button></div></div>;
}

function Rest({ run, leader, busy, act }) {
  return <div className="run-rest"><div className="run-fire"><Icon id="icon.campfire.v1" size={150} /><div>{run.team.filter((fighter) => fighter.hp > 0).map((fighter, index) => <Figure key={fighter.id} entity={fighter} size={92} flip={index % 2 === 1} />)}</div></div>
    <h2 className="run-title">A moment by the fire</h2><p className="play-muted">There is time for one thing.</p>
    <ul className="run-options"><li><button type="button" disabled={busy || !leader} onClick={() => act('rest', { choice: 'heal' })} data-testid="run-rest-heal"><Icon id="icon.healing.v1" size={48} /><span><strong>Heal</strong><small>Everyone alive gets back {run.restHealPercent === undefined || run.restHealPercent === 50 ? 'half' : `${run.restHealPercent}% of`} their HP.</small></span></button></li><li><button type="button" disabled={busy || !leader} onClick={() => act('rest', { choice: 'train' })} data-testid="run-rest-train"><Icon id="icon.level-up.v1" size={48} /><span><strong>Train</strong><small>Stay hurt. The team gains +2 Attack for the rest of this run.</small></span></button></li></ul>
    <div className="play-dock">{leader ? null : <p className="play-dock__note">The leader decides how to spend the rest.</p>}<Button wide disabled={busy || !leader} onClick={() => act('continue')} testId="run-continue">Move on without resting</Button></div></div>;
}

function Loot({ gold, items = [] }) {
  return <ul className="run-loot">{gold ? <li><Icon id="icon.gold.v1" size={40} /><span><strong>{gold} Gold</strong></span></li> : null}{items.map((item, index) => <li key={item.id || index}><ItemArt item={item} size={44} /><span><strong>{item.name}</strong><small>{itemStats(item).map((stat) => `${stat.text} ${stat.label}`).join(', ')}</small></span></li>)}{!gold && !items.length ? <li><span>Nothing yet.</span></li> : null}</ul>;
}

/** The decision the whole run turns on: who is still standing, what waits, and what is at stake. */
function Aftermath({ run, leader, busy, act, viewerId, onContinue, onLeave }) {
  const battle = run.lastBattle;
  const dead = (run.fallen || []).filter((fighter) => (battle.deaths || []).includes(fighter.id));
  const rewards = battle.rewards || {};
  const gold = Number(rewards.gold || 0); const items = rewards.items || (rewards.item ? [rewards.item] : []);
  const xp = Number(rewards.xp ?? rewards.experience ?? 0);
  const cost = useMemo(() => battleCost(battle), [battle.id]);
  const standing = run.team.filter((fighter) => fighter.hp > 0);
  const hp = standing.reduce((sum, fighter) => sum + fighter.hp, 0);
  const maxHp = standing.reduce((sum, fighter) => sum + fighter.maxHp, 0);
  const found = run.loot?.items?.length || 0;
  return <div className="run-aftermath">
    <h2 className="run-title">{dead.length ? `You won. ${joinNames(dead.map((fighter) => fighter.name))} did not make it.` : 'You won, and everyone is still standing'}</h2>
    {dead.length ? <ul className="run-dead">{dead.map((fighter) => <li key={fighter.id}><Figure entity={fighter} size={84} base={false} /><Candle lit={false} size={44} /><span><b>{fighter.name}</b><small>Level {fighter.level} {fighter.roleLabel || fighter.role}.{Object.values(fighter.equipment || {}).some(Boolean) ? ' What they wore is in the loot.' : ''}</small></span></li>)}</ul> : null}
    <TeamHealth run={run} viewerId={viewerId} busy={busy} act={act} cost={cost} />
    {['map', 'card'].includes(run.phase) ? <NextRooms run={run} busy={busy} onGo={leader && run.phase === 'map' ? (room) => { onContinue(); return act('move', { nodeId: room.id }); } : null} /> : <p className="run-aside">Your partner has already walked on.</p>}
    <section><h3>From this fight</h3><Loot gold={gold} items={items} />{xp ? <p className="play-muted">+{xp} XP, paid when the run ends</p> : null}</section>
    <div className="play-dock"><p className="run-stakes" data-testid="run-stakes"><span className={hp / Math.max(1, maxHp) < 0.35 ? 'is-low' : ''}><Icon id="icon.health.v1" size={22} /><b>{hp}/{maxHp}</b> team HP</span><span><Icon id="icon.chest.v1" size={22} /><b>{run.loot?.gold || 0} Gold</b>{found ? ` and ${found} item${found === 1 ? '' : 's'}` : ''} to lose</span></p><div className="play-actions"><Button disabled={busy} onClick={onLeave} testId="run-leave">Leave with loot</Button><Button tone="danger" disabled={busy} onClick={onContinue} testId="run-deeper">{run.phase === 'card' ? 'Pick your card' : run.phase === 'map' ? 'Go deeper' : 'Catch up'}</Button></div></div>
  </div>;
}

function RunEnd({ run, viewerId, carriedGold, busy, confirming, onDone, onTravel }) {
  const ending = runEnding(run, { viewerId, carriedGold });
  return <div className={`run-end is-${run.status}`} data-testid="run-end">
    <h1>{ending.title}</h1><p>{ending.copy}</p>
    {run.openedArea ? <section className="run-opened" data-testid="run-opened"><AreaStrip area={run.openedArea.number} /><p>New Area<strong>{run.openedArea.name}</strong></p></section> : null}
    {run.openedLevel ? <section className="depth-opened" data-testid="run-opened-level"><strong>Level {run.openedLevel} is open</strong>{run.name} pays more now, and bites harder.</section> : null}
    {ending.fallen.length ? <section data-testid="run-fallen"><h2>{ending.fallen.length === 1 ? 'Dead' : `${ending.fallen.length} dead`}</h2><ul className="run-dead">{ending.fallen.map((fighter) => <li key={fighter.id}><Figure entity={fighter} size={104} base={false} /><Candle lit={false} size={52} /><span><b>{fighter.name}</b><small>Level {fighter.level} {fighter.roleLabel || fighter.role}</small></span></li>)}</ul></section> : <section data-testid="run-fallen"><h2>Nobody died</h2></section>}
    {ending.kept ? <section data-testid="run-kept"><h2>You keep</h2><Loot gold={ending.gold} items={ending.items} />{ending.shared ? <p className="play-muted">This is your share of what the two of you found.</p> : null}</section> : <><section data-testid="run-lost"><h2>Lost</h2><Loot gold={ending.lostGold} items={ending.lostItems} />{ending.carriedUnknown ? <p className="play-muted">And all the Gold you carried.</p> : null}</section><section data-testid="run-kept"><h2>You still have</h2><p>Your Hero, everything your Hero wears, and your Gold in the Bank.</p>{ending.savedItems.length ? <Loot items={ending.savedItems} /> : null}</section></>}
    <div className="play-dock">{run.openedArea ? <Button tone="primary" wide disabled={busy} onClick={onTravel} testId="run-travel">Go to {run.openedArea.name}</Button> : null}<Button tone={run.openedArea ? 'plain' : 'primary'} wide disabled={confirming} onClick={onDone} testId="run-done">{ending.kept ? 'Back to Town' : 'Hire a new team'}</Button></div>
  </div>;
}

const SETTLE_MS = 350;

/**
 * A new room is drawn on the tap, with its own button where the last one was.
 * For a moment it takes no taps, so a double tap never walks on or starts a fight.
 */
function useSettled(moment) {
  const ref = useRef(null);
  const first = useRef(moment);
  useLayoutEffect(() => {
    if (first.current === moment) return undefined;
    first.current = moment;
    const node = ref.current;
    if (!node) return undefined;
    node.setAttribute('aria-disabled', 'true');
    const wait = window.setTimeout(() => node.removeAttribute('aria-disabled'), SETTLE_MS);
    return () => { window.clearTimeout(wait); node.removeAttribute('aria-disabled'); };
  }, [moment]);
  const onClickCapture = (event) => { if (ref.current?.hasAttribute('aria-disabled')) { event.preventDefault(); event.stopPropagation(); } };
  return { ref, onClickCapture };
}

export function DungeonScreen() {
  const { shell, route, navigate } = usePlay();
  const view = useRemoteView({ name: 'run', load: loadRun, read: readRun, pulse: shell.dashboard, live: 'DungeonRunChanged', merge: newerRun, reuse: true });
  const [seen, setSeen] = useState(storedSeen);
  const [aftermath, setAftermath] = useState(storedSeen);
  const [watched, setWatched] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [steppingUp, setSteppingUp] = useState(false);
  const viewerId = shell.dashboard?.character?.id;
  const areaOf = (id) => shell.dashboard?.dungeons?.find((dungeon) => dungeon.id === id)?.door?.areaNumber;

  const run = view.data;
  useEffect(() => {
    if (run?.status === 'active') setOpenRun({ id: run.id, carriedGold: Number(run.risk?.carriedGold || 0) });
  }, [run]);

  useEffect(() => { setWatched(false); }, [run?.lastBattle?.id]);
  // Every refresh brings an equal but new replay object, which would restart the player's paused fight.
  const battleReplay = useMemo(() => run?.lastBattle?.arenaReplay, [run?.lastBattle?.id]);

  const stage = runStage(run, { seenBattleId: seen, aftermathId: aftermath });
  const settled = useSettled(`${stage}:${run?.currentNodeId}`);
  useEffect(() => {
    const nodes = run?.map?.nodes;
    if (!nodes || run.status !== 'active') return;
    // The enemies behind the next two doors.
    const near = nodes.filter((node) => node.state === 'open' || node.id === run.currentNodeId);
    const ahead = new Set(near.flatMap((node) => [node.id, ...node.next]));
    fetchArt(nodes.filter((node) => ahead.has(node.id)).flatMap((node) => node.threat), shell.assets, ['mob', 'boss']);
  }, [run?.currentNodeId, run?.phase, shell.assets]);

  if (view.status === 'loading') return <><ScreenHead title="Dungeons" /><Loading label="Holding a light up" /></>;
  if (view.status === 'failed') return <><ScreenHead title="Dungeons" /><Failure error={view.error} subject="The Dungeon" onRetry={() => view.reload()}><Button onClick={() => { navigate('home'); shell.run('dungeon'); }}>Dungeons in chat</Button></Failure></>;

  if (!run) {
    if (route.place) return <><Threshold key={route.place} dungeonId={route.place} area={areaOf(route.place)} shell={shell} navigate={navigate} busy={view.busy} onEnter={async (level) => { if (await view.act(() => startRun(route.place, level))) { shell.check({ resume: true }); navigate('dungeon', { replace: true }); } }} />{view.notice ? <Notice tone="bad" onClose={view.clearNotice} testId="run-error">{view.notice}</Notice> : null}</>;
    return <Chooser shell={shell} navigate={navigate} />;
  }

  const leave = () => { setOpenRun(null); view.set(null); if (run.status === 'won') shell.refreshWorld(); };
  const leader = run.players.length < 2 || run.players.some((player) => player.playerId === viewerId && player.leader);
  const act = async (action, body) => {
    if (action === 'fight') setSteppingUp(true);
    const result = await view.act((latest) => sendCommand(run, latest, action, body), { guess: guessRunCommand(run, action, body, viewerId) });
    if (action === 'fight') setSteppingUp(false);
    if (result && CHANGES_HERO[action]) shell.check(CHANGES_HERO[action]);
    return result;
  };
  const battle = run.lastBattle;

  if (stage === 'fight') {
    // Only those the server lists as dead: a card can pull a fallen teammate back.
    const mortalIds = battle.deaths || [];
    const finish = () => { try { window.localStorage.setItem(SEEN_KEY, battle.id); } catch { /* It will just play again next time. */ } setSeen(battle.id); };
    return <div className="fight-screen" data-testid="run-battle"><header className="fight-head"><h1>{run.name}</h1></header>
      <BattleTheater key={battle.id} replay={battleReplay} assets={shell.assets} variant="full" mortalIds={mortalIds} playheadKey={battle.id} onComplete={() => setWatched(true)} finalTitle={battle.outcome === 'victory' ? '' : battle.outcome === 'draw' ? 'Time ran out. The run is lost.' : 'Your team has fallen'}>
        <div className="fight-next">{watched ? <Button tone="primary" wide onClick={finish} testId="run-after-fight">{battle.outcome === 'victory' ? 'See what it cost' : 'See what is left'}</Button> : null}</div>
      </BattleTheater></div>;
  }
  if (steppingUp && stage === 'prepare') return <SteppingUp run={run} assets={shell.assets} />;
  if (stage === 'finished') return <RunEnd run={run} confirming={view.confirming} viewerId={viewerId} carriedGold={openRun()?.id === run.id ? openRun().carriedGold : null} busy={shell.busy} onDone={() => { leave(); navigate(run.status === 'lost' ? 'team' : 'town'); }} onTravel={async () => { if (await shell.request(`travel to ${run.openedArea.name}`, `/api/areas/${run.openedArea.number}/travel`, { method: 'POST' })) { leave(); navigate('town'); } }} />;

  const rooms = layoutMap(run.map);
  const here = rooms.nodes.find((node) => node.id === run.currentNodeId);
  const hero = run.team.find((fighter) => fighter.kind === 'hero' && fighter.ownerPlayerId === viewerId) || run.team.find((fighter) => fighter.kind === 'hero');
  const props = { run, leader, busy: view.busy, act, viewerId };
  return <div className={`run is-${stage}`} ref={settled.ref} onClickCapture={settled.onClickCapture} data-area={areaOf(run.dungeonId)} data-testid={`run-${stage}`}>
    <header className="run-head"><div><h1>{run.name}</h1><p>{run.level > 1 ? `Level ${run.level} · ` : ''}{here ? `Room ${here.step + 1} of ${rooms.rows}` : 'At the entrance'}</p></div><div className="run-head__loot"><Gold amount={run.loot?.gold} label="Gold found" /><span><Icon id="icon.chest.v1" size={24} /><b>{run.loot?.items?.length || 0}</b><span className="sr-only"> items found</span></span>{['map', 'aftermath'].includes(stage) ? null : <Button disabled={view.busy} onClick={() => setLeaving(true)} testId="run-leave">Leave</Button>}</div></header>
    {stage === 'aftermath' ? null : <CandleRow team={run.team} fallen={run.fallen} viewerId={viewerId} />}
    {view.notice ? <Notice tone="bad" onClose={view.clearNotice} testId="run-error">{view.notice}</Notice> : null}
    {run.cards?.length && stage !== 'card' ? <details className="run-held"><summary>{run.cards.length} card{run.cards.length === 1 ? '' : 's'} in play</summary><ul>{run.cards.map((card) => <li key={card.id}><Icon id={cardIcon(card)} size={26} /><span><b>{card.name}</b> {card.description}</span></li>)}</ul></details> : null}
    {stage === 'map' ? <RunMap {...props} hero={hero} onLeave={() => setLeaving(true)} /> : null}
    {stage === 'prepare' ? <Prepare {...props} /> : null}
    {stage === 'card' ? <Cards {...props} /> : null}
    {stage === 'shop' ? <RunShop {...props} /> : null}
    {stage === 'rest' ? <Rest {...props} /> : null}
    {stage === 'event' ? <RunEvent {...props} /> : null}
    {stage === 'aftermath' ? <Aftermath {...props} onContinue={() => setAftermath(battle.id)} onLeave={() => setLeaving(true)} /> : null}
    <Confirm open={leaving} title={`Leave ${run.name}?`} tone="primary" confirmLabel="Leave with loot" cancelLabel="Stay in here" busy={view.busy} onClose={() => setLeaving(false)} testId="leave-confirm" onConfirm={() => { setLeaving(false); act('leave'); }}>
      <p>{run.players.length > 1 ? 'Together you keep' : 'You keep'} {run.loot?.gold || 0} Gold and {run.loot?.items?.length || 0} item{run.loot?.items?.length === 1 ? '' : 's'}. {joinNames(run.team.filter((fighter) => fighter.kind === 'teammate' && fighter.hp > 0).map((fighter) => fighter.name)) || 'You'} {run.team.filter((fighter) => fighter.kind === 'teammate' && fighter.hp > 0).length === 1 ? 'comes' : 'come'} home alive. The run ends here{run.players.length > 1 ? ` for ${joinNames(run.players.map((player) => (player.playerId === viewerId ? 'you' : player.name)))}, and you split the Gold evenly` : ''}.</p>
    </Confirm>
  </div>;
}
