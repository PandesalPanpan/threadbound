import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { resolveShellAsset } from '../shell/presentation.js';
import { RareBanner, isRare } from '../components/chat/RareMonster.jsx';
import { Glyph } from '../components/common/Glyph.jsx';
import { TEAR_MS, describeMoment, planBattle, projectCamera, sampleBattle, skillLabel, stateIndexAt, unitsAt } from './arenaChoreography.js';
import { GRAVE_MARKUP, GROUND, effectMarkup, groundMarkup, sceneColor, toneColor } from './battleArt.js';
import { MOVE_ROWS, useMoves } from '../screens/moves.jsx';
import { REPLAY_SPEEDS, setReplaySpeed, useReplaySpeed } from './replaySpeed.js';
import './battle-theater.css';

const ART = 200;
const RESULT_ROOM = 112;
const FINISHED_AFTER_MS = 45 * 1000;
const GEAR_SLOTS = Object.freeze([['weapon', 'Weapon'], ['helmet', 'Helmet'], ['armor', 'Armor'], ['boots', 'Boots'], ['accessory', 'Accessory']]);
const OUTCOME_TITLES = Object.freeze({ victory: 'Victory', room_clear: 'Room clear', defeat: 'Defeat', draw: 'Draw' });
const STATUS_ICONS = Object.freeze({
  poison: 'icon.poison.v1', fire: 'icon.burn.v1', burn: 'icon.burn.v1', ice: 'icon.freeze.v1', bleed: 'icon.bleed.v1', stun: 'icon.stun.v1',
  'defense-up': 'icon.defense-shield.v1', 'attack-up': 'icon.level-up.v1', 'defense-down': 'icon.level-down.v1', 'attack-down': 'icon.level-down.v1',
});

/** Where each fight was left, so opening it full screen carries on from the same beat. */
const playheads = new Map();

function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    const update = () => setReduced(media.matches);
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  return reduced;
}

const percent = (value, max) => Math.max(0, Math.min(1, Number(value || 0) / Math.max(1, Number(max || 1))));
const unitName = (unit) => unit.displayName || unit.name || 'Fighter';

function unitAsset(unit, assets) {
  if (unit.team === 'enemies') return resolveShellAsset(unit, assets, unit.isBoss ? ['boss', 'mob'] : ['mob', 'boss', 'character']);
  return resolveShellAsset(unit, assets, ['character']);
}

function statusTypes(unit) {
  return [...new Set((unit.effects || []).filter((effect) => Number(effect.remainingTurns ?? 1) > 0).map((effect) => String(effect.type || effect.name || effect.id || '')))].filter(Boolean);
}

/** One figure on the board. React draws it once; the clock moves it. */
function Standee({ unit, asset, mortal, over, registerNode }) {
  const tall = asset && asset.width >= 200;
  const size = (tall ? ART : ART * 0.72) * (unit.isBoss ? 1.32 : 1);
  const style = { width: size, height: size, left: -size / 2, top: -size * (tall ? 0.845 : 0.97) };
  const sheet = useMoves(asset?.moves, !over);
  const image = asset
    ? <img src={asset.src} alt="" data-visual-asset-id={asset.id} draggable="false" />
    : <span className="theater-standee__blank" />;
  return <div className={`theater-standee is-${unit.team}${isRare(unit) ? ' is-rare' : ''}`} ref={(node) => registerNode(unit.id, 'root', node)} data-testid={`arena-replay-unit-${unit.id}`} data-combatant-id={unit.id} data-combat-profile={unit.combatProfileCode || ''}>
    <span className="theater-standee__base" ref={(node) => registerNode(unit.id, 'base', node)} />
    <div className="theater-standee__body" ref={(node) => registerNode(unit.id, 'body', node)}>
      <div className={`theater-standee__art${tall ? '' : ' is-pixel'}${sheet ? ' is-moving' : ''}`} style={style} ref={(node) => registerNode(unit.id, 'art', node)}>
        {image}
        {sheet ? <span className="theater-standee__sheet"><span style={{ backgroundImage: `url("${sheet}")` }} ref={(node) => registerNode(unit.id, 'sheet', node)} /></span> : null}
        {asset ? <img className="theater-standee__flash" src={asset.src} alt="" draggable="false" ref={(node) => registerNode(unit.id, 'flash', node)} /> : null}
      </div>
      {mortal && asset ? <div className="theater-standee__halves" style={style} ref={(node) => registerNode(unit.id, 'halves', node)}><img src={asset.src} alt="" draggable="false" /><img src={asset.src} alt="" draggable="false" /></div> : null}
    </div>
    {mortal ? <span className="theater-standee__grave" ref={(node) => registerNode(unit.id, 'grave', node)} dangerouslySetInnerHTML={{ __html: GRAVE_MARKUP }} /> : null}
  </div>;
}

function Plate({ unit, assets, registerNode }) {
  const statuses = statusTypes(unit);
  return <div className={`theater-plate is-${unit.team}${unit.hp <= 0 ? ' is-out' : ''}`} data-plate-for={unit.id} ref={(node) => registerNode(unit.id, 'plate', node)}>
    {statuses.length || unit.shield > 0 ? <span className="theater-plate__statuses">{unit.shield > 0 ? <img src={assets.find((asset) => asset.id === 'icon.defense-shield.v1')?.src} alt="" /> : null}{statuses.slice(0, 3).map((type) => { const icon = assets.find((asset) => asset.id === STATUS_ICONS[type]); return icon ? <img key={type} src={icon.src} alt="" /> : null; })}</span> : null}
    <span className="theater-plate__hp"><i className="ghost" style={{ width: `${percent(unit.hp, unit.maxHp) * 100}%` }} /><i style={{ width: `${percent(unit.hp, unit.maxHp) * 100}%` }} /></span>
    {unit.maxMana > 0 ? <span className="theater-plate__mana"><i style={{ width: `${percent(unit.mana, unit.maxMana) * 100}%` }} /></span> : null}
  </div>;
}

function Chip({ unit, assets, showGear }) {
  const enemy = unit.team === 'enemies';
  const asset = unitAsset(unit, assets);
  const gear = showGear ? GEAR_SLOTS.map(([slot, label]) => [slot, label, unit.equipment?.[slot]]).filter(([, , item]) => item && (item.name || item.visualAssetId)) : [];
  const skill = unit.signatureSkill?.name || (unit.skills?.[0] ? skillLabel(unit.skills[0]) : '');
  const statuses = statusTypes(unit);
  return <li className={`theater-chip is-${unit.team}${unit.hp <= 0 ? ' is-out' : ''}${isRare(unit) ? ' is-rare' : ''}`} data-testid={enemy ? 'shared-battle-enemy' : 'shared-battle-player'} data-combatant-id={unit.id}>
    <span className="theater-chip__face">{asset ? <img src={asset.src} alt="" data-visual-asset-id={asset.id} /> : null}</span>
    <div className="theater-chip__copy" data-testid={`arena-replay-roster-${unit.id}`}>
      <strong>{unitName(unit)}</strong>
      <span className="theater-chip__hp" data-testid={`shared-battle-hp-${unit.id}`}><span className="theater-meter"><i style={{ width: `${percent(unit.hp, unit.maxHp) * 100}%` }} /></span><b>{Number(unit.hp || 0)}/{unit.maxHp}<span className="sr-only"> HP</span></b></span>
      <span className="theater-chip__mana" data-testid={`shared-battle-mana-${unit.id}`} data-mana={Number(unit.mana || 0)} aria-label={`${unitName(unit)} Mana ${Number(unit.mana || 0)}/${unit.maxMana}`}><span className="theater-meter is-mana"><i style={{ width: `${percent(unit.mana, unit.maxMana) * 100}%` }} /></span></span>
      <small className="shared-battle-signature">{skill || 'Basic attacks'}</small>
      <span className="sr-only" data-testid={`shared-battle-effects-${unit.id}`}>{statuses.map((type) => type.replace('-', ' ')).join(', ')}</span>
      {gear.length ? <span className="theater-chip__gear" data-testid={`duel-loadout-${unit.id}`} aria-label={`${unitName(unit)} equipment`}>{gear.map(([slot, label, item]) => {
        const gearAsset = resolveShellAsset(item, assets, ['item', 'icon']);
        return <span key={slot} title={`${label}: ${item.name || label}`} data-testid={`duel-loadout-${unit.id}-${slot}`}>{gearAsset ? <img src={gearAsset.src} alt="" data-visual-asset-id={gearAsset.id} /> : null}<span className="sr-only">{item.name || label}</span></span>;
      })}</span> : null}
    </div>
  </li>;
}

/**
 * The battlefield. `variant="inline"` sits inside a chat card and
 * `variant="full"` fills the screen; both are driven by one GSAP clock that
 * runs over the committed replay.
 *
 * `resultTitle` replaces Victory or Defeat where neither says what mattered.
 * `waiting` stands both sides in their places before the server has answered.
 * No clock runs and nothing about the fight is known yet.
 */
export function BattleTheater({ replay, legacyReplay = null, createdAt, assets = [], className = '', finalTitle = '', finalDetail = '', resultTitle = '', battleLabel = null, onComplete = null, onExpand = null, variant = 'inline', active = true, mortalIds = [], playheadKey = null, waiting = false, children = null }) {
  const reduced = useReducedMotion();
  const mortalKey = mortalIds.join('|');
  const plan = useMemo(() => planBattle(replay, { mortalIds }), [replay, mortalKey]);
  const replayId = replay.context?.battleId || legacyReplay?.battleId || legacyReplay?.runId || createdAt || 'arena-replay';
  const headKey = playheadKey || String(replayId);
  const rises = useMemo(() => new Map([...plan.tracks.values()].map((track) => [track.id, (unitAsset(track.base, assets)?.width >= 200 ? 0.78 : 0.68) * (track.base.isBoss ? 1.32 : 1)])), [plan, assets]);
  const [playing, setPlaying] = useState(true);
  const speed = useReplaySpeed();
  const [cursor, setCursor] = useState(0);
  const [complete, setComplete] = useState(false);

  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const groundRef = useRef(null);
  const fxRef = useRef(null);
  const numbersRef = useRef(null);
  const announceRef = useRef(null);
  const dreadRef = useRef(null);
  const progressRef = useRef(null);
  const nodes = useRef(new Map());
  const timelineRef = useRef(null);
  const clockRef = useRef(0);
  const sizeRef = useRef({ width: 0, height: 0 });
  const visibleRef = useRef(true);
  const pooled = useRef(new Map());
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const registerNode = useCallback((unitId, part, node) => {
    const entry = nodes.current.get(unitId) || {};
    entry[part] = node;
    nodes.current.set(unitId, entry);
  }, []);

  const pool = useCallback((parent, key, create) => {
    let node = pooled.current.get(key);
    if (!node) {
      node = create();
      parent.appendChild(node);
      pooled.current.set(key, node);
    }
    node.dataset.live = '1';
    return node;
  }, []);

  const draw = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const time = clockRef.current;
    root.dataset.replayProgress = Math.min(1, time / plan.durationMs).toFixed(4);
    if (progressRef.current) progressRef.current.style.transform = `scaleX(${Math.min(1, time / plan.durationMs)})`;
    const { width, height } = sizeRef.current;
    if (!visibleRef.current || !width || !height) return;

    const frame = sampleBattle(plan, time, { reduced });
    // Once the last blow has landed, the scene slides up to stand clear of the result banner.
    const cleared = reduced ? Number(time >= plan.durationMs) : Math.min(1, Math.max(0, (time - plan.durationMs) / 500));
    const view = projectCamera(frame.camera, { width, height: height - RESULT_ROOM * cleared * cleared * (3 - 2 * cleared) });
    const left = view.left + frame.shakeX; const top = view.top + frame.shakeY;
    const figure = Math.min(view.tile * 1.5, height * 0.42) / ART;
    const at = (x, y) => [left + (x + 0.5) * view.tile, top + (y + 0.66) * view.row];

    groundRef.current.style.transform = `translate3d(${left - GROUND.left * view.tile}px,${top - GROUND.above * view.row}px,0) scale(${view.tile / GROUND.tile},${view.row / GROUND.tile})`;

    for (const [id, pose] of frame.poses) {
      const node = nodes.current.get(id);
      if (!node?.root) continue;
      const [x, y] = at(pose.x, pose.y);
      const dying = pose.torn > 0 || (pose.dead && frame.fallen?.id === id);
      const depth = String(dying ? 950 : pose.dead ? 5 : 20 + Math.round(pose.y * 10));
      if (node.depth !== depth) { node.root.style.zIndex = depth; node.depth = depth; }
      node.root.style.transform = `translate3d(${x}px,${y}px,0) scale(${figure})`;
      const shiftX = (pose.dx * view.tile) / figure; const shiftY = (pose.dy * view.row) / figure;
      node.body.style.transform = `translate3d(${shiftX}px,${shiftY - (pose.lift * view.tile) / figure}px,0) rotate(${pose.turn}deg) scale(${pose.facing * pose.scaleX},${pose.scaleY})`;
      node.body.style.opacity = pose.opacity;
      const baseFade = pose.dead ? Math.max(0, pose.opacity * (pose.torn ? 1 - pose.torn : 1)) : 1;
      node.base.style.transform = `translate3d(${shiftX}px,${shiftY}px,0) scale(${1 + pose.glow * 0.16})`;
      node.base.style.opacity = baseFade;
      if (node.sheet) {
        const drawing = `translate3d(${pose.frame * -12.5}%,${MOVE_ROWS[pose.move] * (-100 / 3)}%,0)`;
        if (node.drawing !== drawing) { node.sheet.style.transform = drawing; node.drawing = drawing; }
      }
      if (node.flash) node.flash.style.opacity = pose.flash;
      if (node.halves) {
        const torn = pose.torn > 0.02;
        node.halves.style.opacity = torn ? 1 : 0;
        node.art.style.opacity = torn ? 0 : 1;
        if (torn) {
          node.halves.children[0].style.transform = `translate3d(${-34 * pose.torn}px,${16 * pose.torn}px,0) rotate(${-24 * pose.torn}deg)`;
          node.halves.children[1].style.transform = `translate3d(${34 * pose.torn}px,${30 * pose.torn}px,0) rotate(${30 * pose.torn}deg)`;
        }
      }
      if (node.grave) node.grave.style.transform = `translate(-50%,-88%) scale(${pose.graveIn || 0})`;
      if (node.plate) {
        const rise = figure * ART * (rises.get(id) || 0.78);
        node.plate.style.transform = `translate3d(${x}px,${y - rise}px,0) translate(-50%,-100%)`;
        node.plate.style.width = `${Math.min(92, view.tile * 0.86)}px`;
      }
    }

    for (const node of pooled.current.values()) node.dataset.live = '';
    for (const effect of frame.effects) {
      const node = pool(fxRef.current, effect.id, () => {
        const element = document.createElement('span');
        element.className = `theater-fx is-${effect.type}`;
        element.innerHTML = effectMarkup(effect);
        return element;
      });
      const pose = effect.unitId ? frame.poses.get(effect.unitId) : null;
      const [x, y] = at(pose ? pose.x + pose.dx * 0.5 : effect.x, pose ? pose.y + pose.dy * 0.5 : effect.y);
      const chest = figure * ART * 0.4;
      const fade = 1 - Math.max(0, (effect.progress - 0.55) / 0.45);
      if (effect.type === 'shot') {
        const [x1, y1] = at(effect.fromX, effect.fromY); const [x2, y2] = at(effect.toX, effect.toY);
        const angle = Math.atan2(y2 - y1 - effect.slope * view.tile * 0.5, x2 - x1 || 0.001);
        node.style.transform = `translate3d(${x}px,${y - (effect.rise - 0.1) * view.tile}px,0) translate(-50%,-50%) rotate(${angle}rad) scale(${view.tile * 0.0062})`;
        node.style.opacity = 1;
      } else if (effect.type === 'impact') {
        const grow = (effect.critical ? 1.35 : 1) * (0.62 + 0.5 * Math.min(1, effect.progress * 3));
        node.style.transform = `translate3d(${x}px,${y - chest}px,0) translate(-50%,-50%) rotate(${effect.look === 'smash' || effect.look === 'burst' ? 0 : effect.angle}rad) scale(${grow * view.tile * 0.0098})`;
        node.style.opacity = fade;
      } else if (effect.type === 'ring') {
        node.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${view.tile * 0.0125 * (1.25 - 0.3 * effect.progress)}) `;
        node.style.opacity = Math.min(1, effect.progress * 4) * fade;
      } else {
        const rise = effect.type === 'heal' ? chest * (0.7 + effect.progress) : chest;
        node.style.transform = `translate3d(${x}px,${y - rise}px,0) translate(-50%,-50%) scale(${view.tile * 0.0095 * (0.8 + 0.3 * Math.min(1, effect.progress * 4))})`;
        node.style.opacity = fade;
      }
    }
    for (const entry of frame.numbers) {
      const node = pool(numbersRef.current, entry.id, () => {
        const element = document.createElement('b');
        element.className = `theater-number is-${entry.type}${entry.critical ? ' is-critical' : ''}${entry.tick ? ' is-tick' : ''}`;
        element.dataset.targetId = entry.targetId;
        element.textContent = `${entry.type === 'heal' ? '+' : '−'}${entry.amount}${entry.critical ? '!' : ''}`;
        return element;
      });
      const pose = frame.poses.get(entry.targetId);
      if (!pose) continue;
      const [x, y] = at(pose.x, pose.y);
      const scale = Math.max(0.72, Math.min(1, view.tile / 92));
      const pop = reduced ? 1 : entry.progress < 0.1 ? 0.5 + entry.progress * 9 : Math.max(1, 1.4 - (entry.progress - 0.1) * 3);
      const lane = [0, -0.52, 0.52][entry.lane];
      // Numbers rise over the body and stop short of the plate, so they never hide the health bar.
      const ceiling = figure * ART * (rises.get(entry.targetId) || 0.78) - 20;
      node.style.transform = `translate3d(${x + lane * view.tile}px,${y - ceiling * (reduced ? 0.8 : 0.5 + 0.5 * entry.progress)}px,0) translate(-50%,-50%) scale(${pop * scale})`;
      node.style.opacity = 1 - Math.max(0, (entry.progress - 0.7) / 0.3);
    }
    for (const [key, node] of pooled.current) if (!node.dataset.live) { node.remove(); pooled.current.delete(key); }

    const banner = announceRef.current;
    if (frame.announce) {
      if (banner.dataset.beat !== frame.announce.id) {
        banner.dataset.beat = frame.announce.id;
        const caster = plan.tracks.get(frame.announce.actorId);
        banner.children[0].textContent = frame.announce.name;
        banner.children[1].textContent = caster ? unitName(caster.base) : '';
        banner.style.setProperty('--tone', toneColor(frame.announce.tone));
      }
      const enter = Math.min(1, frame.announce.progress / 0.12); const leave = Math.max(0, (frame.announce.progress - 0.82) / 0.18);
      banner.style.opacity = Math.min(enter, 1 - leave);
      banner.style.transform = reduced ? 'none' : `translate3d(${(1 - enter) * -28 + leave * 20}px,0,0)`;
    } else banner.style.opacity = 0;

    const dread = dreadRef.current;
    if (frame.fallen) {
      const { progress } = frame.fallen;
      if (dread.dataset.unit !== frame.fallen.id) {
        dread.dataset.unit = frame.fallen.id;
        dread.children[0].textContent = `${frame.fallen.name} is dead`;
      }
      // The words keep clear of the one they are about.
      const lowest = at(0, frame.poses.get(frame.fallen.id).y)[1];
      dread.dataset.place = lowest > height * 0.62 ? 'high' : 'low';
      const strength = Math.min(1, progress / 0.1) * (1 - Math.max(0, (progress - 0.82) / 0.18));
      dread.style.opacity = strength;
      dread.children[0].style.transform = reduced ? 'none' : `scale(${1 + 0.08 * progress})`;
    } else dread.style.opacity = 0;
  }, [plan, pool, reduced, rises]);

  const readClock = useCallback(() => {
    const time = clockRef.current;
    setCursor((current) => { const next = stateIndexAt(plan, time); return next === current ? current : next; });
    const done = time >= plan.durationMs;
    setComplete(done);
    if (done && !completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current?.();
    }
  }, [plan]);

  // The clock covers the committed replay, then a short tail for the last blow and the result.
  useLayoutEffect(() => {
    for (const node of pooled.current.values()) node.remove();
    pooled.current.clear();
    completedRef.current = false;
    const head = { time: 0 };
    const timeline = gsap.timeline({
      paused: true,
      onUpdate: () => { clockRef.current = head.time; draw(); readClock(); },
      onComplete: () => setPlaying(false),
    });
    timeline.to(head, { time: plan.totalMs, duration: plan.totalMs / 1000, ease: 'none' });
    timelineRef.current = timeline;
    const age = createdAt ? Date.now() - new Date(createdAt).valueOf() : 0;
    const resumeAt = playheads.get(headKey) ?? (variant === 'inline' && age > FINISHED_AFTER_MS ? plan.totalMs : 0);
    clockRef.current = resumeAt;
    timeline.time(resumeAt / 1000, false);
    draw();
    readClock();
    setPlaying(resumeAt < plan.totalMs);
    return () => {
      playheads.set(headKey, clockRef.current);
      timeline.kill();
      if (timelineRef.current === timeline) timelineRef.current = null;
    };
  }, [plan, headKey]);

  useEffect(() => { draw(); }, [draw, complete, cursor]);

  useEffect(() => {
    const timeline = timelineRef.current;
    if (!timeline) return;
    if (!active || waiting) { timeline.pause(); return; }
    // The other view of this fight may have moved the playhead on.
    const shared = playheads.get(headKey);
    if (shared !== undefined && shared > clockRef.current) timeline.time(shared / 1000, false);
    playheads.delete(headKey);
    if (playing && timeline.progress() < 1) timeline.play();
    else timeline.pause();
  }, [active, waiting, playing, plan, headKey]);

  useEffect(() => {
    timelineRef.current?.timeScale(speed);
  }, [speed, plan, headKey]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const measure = () => { sizeRef.current = { width: stage.clientWidth, height: stage.clientHeight }; draw(); };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(stage);
    const sight = new IntersectionObserver(([entry]) => { visibleRef.current = entry.isIntersecting; if (entry.isIntersecting) draw(); }, { rootMargin: '120px' });
    sight.observe(stage);
    return () => { resize.disconnect(); sight.disconnect(); };
  }, [draw]);

  const units = useMemo(() => unitsAt(plan, complete ? plan.durationMs : plan.states[cursor - 1]?.at ?? 0), [plan, cursor, complete]);
  const players = units.filter((unit) => unit.team !== 'enemies');
  const enemies = units.filter((unit) => unit.team === 'enemies');
  const now = complete ? plan.durationMs : plan.states[cursor - 1]?.at ?? 0;
  const latestBeat = plan.beats.filter((beat) => beat.at <= now && beat.kind !== 'tick').reduce((latest, beat) => (!latest || beat.at >= latest.at ? beat : latest), null);
  const manaUpdates = (plan.replay.events || []).filter((event) => event.manaEvents?.length && Number(event.atMs) === now).flatMap((event) => event.manaEvents).map((event) => {
    const delta = Number(event.delta ?? Number(event.manaAfter) - Number(event.manaBefore));
    const owner = units.find((unit) => unit.id === String(event.combatantId || event.targetId || ''));
    return delta ? `${owner ? unitName(owner) : 'Fighter'} ${delta > 0 ? '+' : '−'}${Math.abs(delta)} Mana` : null;
  }).filter(Boolean);
  const status = legacyReplay?.status && OUTCOME_TITLES[legacyReplay.status] ? legacyReplay.status : replay.outcome || 'draw';
  const good = status === 'victory' || status === 'room_clear';
  const lastDeath = Math.max(0, ...[...plan.tracks.values()].filter((track) => track.mortal && track.deathAt !== null).map((track) => track.deathAt + TEAR_MS - plan.durationMs));
  const showGear = replay.context?.activity === 'duel';
  const golden = enemies.find(isRare);

  const toggle = () => {
    const timeline = timelineRef.current;
    if (playing && timeline.progress() < 1) { timeline.pause(); setPlaying(false); return; }
    if (timeline.progress() >= 1) { completedRef.current = true; timeline.restart(); }
    else timeline.play();
    setPlaying(true);
  };
  const restart = () => { timelineRef.current.restart(); setPlaying(true); };
  const skip = () => {
    timelineRef.current.progress(1).pause();
    clockRef.current = plan.totalMs;
    draw(); readClock(); setPlaying(false);
  };

  return <section ref={rootRef} className={`theater arena-replay-surface is-${variant} is-${plan.environment} ${waiting ? 'is-waiting' : complete ? 'is-complete' : 'is-playing'} ${className}`.trim()} style={{ '--replay-speed': speed, '--scene': sceneColor(plan.environment) }} data-testid="shared-battle-surface" data-arena-replay-surface="true" data-replay-state={waiting ? 'waiting' : complete ? 'complete' : 'playing'} data-replay-battle-id={replayId} data-replay-duration-ms={plan.durationMs} data-replay-speed={speed} data-running={playing && !complete && !waiting ? 'true' : undefined}>
    <ul className="theater-strip is-enemies" data-count={enemies.length} aria-label="Enemies">{enemies.map((unit) => <Chip key={unit.id} unit={unit} assets={assets} showGear={showGear} />)}</ul>
    <div className="theater-stage" ref={stageRef}>
      <div className="theater-board arena-replay-board" role="img" aria-label={`8 by 8 battle arena. ${players.length} on your side and ${enemies.length} against.`}>
      <div className="theater-ground" ref={groundRef} dangerouslySetInnerHTML={{ __html: groundMarkup(plan.environment) }} />
      {[...plan.tracks.values()].map((track) => <Standee key={track.id} unit={track.base} mortal={track.mortal} over={complete} asset={unitAsset(track.base, assets)} registerNode={registerNode} />)}
      <div className="theater-plates">{units.map((unit) => <Plate key={unit.id} unit={unit} assets={assets} registerNode={registerNode} />)}</div>
      <div className="theater-dread" ref={dreadRef}><strong /></div>
      <div className="theater-effects" ref={fxRef} />
      <div className="theater-numbers" ref={numbersRef} />
      <div className="theater-announce" ref={announceRef}><strong /><span /></div>
      {golden && !complete ? <RareBanner name={unitName(golden)} /> : null}
      </div>
      <span className="theater-progress"><i ref={progressRef} /></span>
      {onExpand ? <button type="button" className="theater-expand" onClick={() => { playheads.set(headKey, clockRef.current); onExpand(headKey); }} aria-label="Watch full screen"><Glyph name="expand" /></button> : null}
      {complete ? <div className={`theater-result is-${good || resultTitle ? 'good' : status === 'draw' ? 'draw' : 'bad'}`} style={{ animationDelay: `${(500 + Math.max(0, lastDeath)) / speed}ms` }} role="status" data-testid="shared-battle-result"><strong>{resultTitle || OUTCOME_TITLES[status] || 'Draw'}</strong>{finalTitle ? <b>{finalTitle}</b> : null}<span>{finalDetail || (battleLabel ?? '')}</span></div> : null}
    </div>
    <ul className="theater-strip is-players" data-count={players.length} aria-label="Your side">{players.map((unit) => <Chip key={unit.id} unit={unit} assets={assets} showGear={showGear} />)}</ul>
    {children}
    <div className="theater-caption" aria-live={complete || variant === 'full' ? 'polite' : 'off'}>
      {latestBeat?.skill && !complete ? <span className="shared-battle-action-label sr-only">{latestBeat.skill.name}</span> : null}
      <p>{complete ? 'The fight is over' : describeMoment(plan, now)}</p>
      {manaUpdates.length ? <span className="sr-only" data-testid="shared-battle-status-updates">{manaUpdates.join('. ')}</span> : null}
    </div>
    <div className="theater-controls" aria-label="Battle replay controls" role="group" inert={waiting}>
      <button type="button" onClick={toggle} aria-label={playing ? 'Pause battle replay' : 'Play battle replay'}><Glyph name={playing ? 'pause' : 'play'} /></button>
      <button type="button" onClick={restart} aria-label="Restart battle replay"><Glyph name="replay" /></button>
      <div role="group" aria-label="Replay speed">{REPLAY_SPEEDS.map((value) => <button type="button" key={value} onClick={() => setReplaySpeed(value)} aria-pressed={speed === value}>{value}×</button>)}</div>
      <button type="button" onClick={skip} disabled={complete} aria-label="Skip to battle result"><Glyph name="skip" /></button>
    </div>
  </section>;
}
