import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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

const px = (value) => Math.round(value * 10) / 10;
const sc = (value) => Math.round(value * 1000) / 1000;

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
const Standee = memo(function Standee({ unit, asset, mortal, over, registerNode }) {
  const tall = Boolean(asset && asset.width >= 200);
  const size = (tall ? ART : ART * 0.72) * (unit.isBoss ? 1.32 : 1);
  const style = useMemo(() => ({ width: size, height: size, left: -size / 2, top: -size * (tall ? 0.845 : 0.97) }), [size, tall]);
  const sheet = useMoves(asset?.moves, !over);
  const id = unit.id;
  const setRoot = useCallback((node) => registerNode(id, 'root', node), [id, registerNode]);
  const setBase = useCallback((node) => registerNode(id, 'base', node), [id, registerNode]);
  const setBody = useCallback((node) => registerNode(id, 'body', node), [id, registerNode]);
  const setArt = useCallback((node) => registerNode(id, 'art', node), [id, registerNode]);
  const setSheet = useCallback((node) => registerNode(id, 'sheet', node), [id, registerNode]);
  const setFlash = useCallback((node) => registerNode(id, 'flash', node), [id, registerNode]);
  const setHalves = useCallback((node) => registerNode(id, 'halves', node), [id, registerNode]);
  const setGrave = useCallback((node) => registerNode(id, 'grave', node), [id, registerNode]);
  const image = asset
    ? <img src={asset.src} alt="" data-visual-asset-id={asset.id} draggable="false" />
    : <span className="theater-standee__blank" />;
  return <div className={`theater-standee is-${unit.team}${isRare(unit) ? ' is-rare' : ''}`} ref={setRoot} data-testid={`arena-replay-unit-${unit.id}`} data-combatant-id={unit.id} data-combat-profile={unit.combatProfileCode || ''}>
    <span className="theater-standee__base" ref={setBase} />
    <div className="theater-standee__body" ref={setBody}>
      <div className={`theater-standee__art${tall ? '' : ' is-pixel'}${sheet ? ' is-moving' : ''}`} style={style} ref={setArt}>
        {image}
        {sheet ? <span className="theater-standee__sheet"><span style={{ backgroundImage: `url("${sheet}")` }} ref={setSheet} /></span> : null}
        {asset ? <img className="theater-standee__flash" src={asset.src} alt="" draggable="false" ref={setFlash} /> : null}
      </div>
      {mortal && asset ? <div className="theater-standee__halves" style={style} ref={setHalves}><img src={asset.src} alt="" draggable="false" /><img src={asset.src} alt="" draggable="false" /></div> : null}
    </div>
    {mortal ? <span className="theater-standee__grave" ref={setGrave} dangerouslySetInnerHTML={{ __html: GRAVE_MARKUP }} /> : null}
  </div>;
});

const Plate = memo(function Plate({ unit, assetById, registerNode }) {
  const statuses = statusTypes(unit);
  const setPlate = useCallback((node) => registerNode(unit.id, 'plate', node), [unit.id, registerNode]);
  return <div className={`theater-plate is-${unit.team}${unit.hp <= 0 ? ' is-out' : ''}`} data-plate-for={unit.id} ref={setPlate}>
    {statuses.length || unit.shield > 0 ? <span className="theater-plate__statuses">{unit.shield > 0 ? <img src={assetById.get('icon.defense-shield.v1')?.src} alt="" /> : null}{statuses.slice(0, 3).map((type) => { const icon = assetById.get(STATUS_ICONS[type]); return icon ? <img key={type} src={icon.src} alt="" /> : null; })}</span> : null}
    <span className="theater-plate__hp"><i className="ghost" style={{ width: `${percent(unit.hp, unit.maxHp) * 100}%` }} /><i style={{ width: `${percent(unit.hp, unit.maxHp) * 100}%` }} /></span>
    {unit.maxMana > 0 ? <span className="theater-plate__mana"><i style={{ width: `${percent(unit.mana, unit.maxMana) * 100}%` }} /></span> : null}
  </div>;
});

const Chip = memo(function Chip({ unit, asset, assets, showGear }) {
  const enemy = unit.team === 'enemies';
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
});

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
  const assetById = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  const unitAssets = useMemo(() => new Map(plan.trackList.map((track) => [track.id, unitAsset(track.base, assets)])), [plan, assets]);
  const rises = useMemo(() => new Map(plan.trackList.map((track) => [track.id, (unitAssets.get(track.id)?.width >= 200 ? 0.78 : 0.68) * (track.base.isBoss ? 1.32 : 1)])), [plan, unitAssets]);
  const groundHtml = useMemo(() => ({ __html: groundMarkup(plan.environment) }), [plan.environment]);
  const [playing, setPlaying] = useState(true);
  const speed = useReplaySpeed();
  const [cursor, setCursor] = useState(0);
  const [complete, setComplete] = useState(false);

  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const groundRef = useRef(null);
  const groundFxRef = useRef(null);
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
  const frameStampRef = useRef(0);
  const lastDrawRef = useRef({ time: -1, width: 0, height: 0, reduced: false, ground: '', progress: '', bannerOpacity: -1, dreadOpacity: -1, bannerTransform: '' });
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const registerNode = useCallback((unitId, part, node) => {
    const entry = nodes.current.get(unitId) || {};
    if (entry[part] !== node) {
      entry[part] = node;
      lastDrawRef.current.time = -1;
      if (part === 'sheet') entry.drawing = null;
      if (part === 'plate') { entry.plateWidth = null; entry.plateTransform = null; }
      if (part === 'root') { entry.rootTransform = null; entry.depth = null; }
      if (part === 'body') { entry.bodyTransform = null; entry.bodyOpacity = null; }
      if (part === 'base') { entry.baseTransform = null; entry.baseOpacity = null; }
      if (part === 'flash') entry.flashOpacity = null;
      if (part === 'halves') entry.torn = null;
      if (part === 'grave') entry.graveScale = null;
    }
    nodes.current.set(unitId, entry);
  }, []);

  const pool = useCallback((parent, key, stamp, create) => {
    let entry = pooled.current.get(key);
    if (!entry) {
      const node = create();
      parent.appendChild(node);
      entry = { node, stamp, transform: '', opacity: -1 };
      pooled.current.set(key, entry);
    } else {
      entry.stamp = stamp;
    }
    return entry;
  }, []);

  const draw = useCallback((force = false) => {
    const root = rootRef.current;
    if (!root) return;
    const time = clockRef.current;
    const { width, height } = sizeRef.current;
    const last = lastDrawRef.current;
    const progressRatio = Math.min(1, time / plan.durationMs);
    const progressText = progressRatio.toFixed(4);
    if (last.progress !== progressText) {
      root.dataset.replayProgress = progressText;
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${sc(progressRatio)})`;
      last.progress = progressText;
    }
    if (!visibleRef.current || !width || !height) return;
    if (!force && last.time === time && last.width === width && last.height === height && last.reduced === reduced) return;
    last.time = time; last.width = width; last.height = height; last.reduced = reduced;

    const frame = sampleBattle(plan, time, { reduced });
    // Once the last blow has landed, the scene slides up to stand clear of the result banner.
    const cleared = reduced ? Number(time >= plan.durationMs) : Math.min(1, Math.max(0, (time - plan.durationMs) / 500));
    const view = projectCamera(frame.camera, { width, height: height - RESULT_ROOM * cleared * cleared * (3 - 2 * cleared) });
    const left = view.left + frame.shakeX; const top = view.top + frame.shakeY;
    const figure = Math.min(view.tile * 1.5, height * 0.42) / ART;
    const at = (x, y) => [left + (x + 0.5) * view.tile, top + (y + 0.66) * view.row];

    const groundTransform = `translate3d(${px(left - GROUND.left * view.tile)}px,${px(top - GROUND.above * view.row)}px,0) scale(${sc(view.tile / GROUND.tile)},${sc(view.row / GROUND.tile)})`;
    if (last.ground !== groundTransform) {
      groundRef.current.style.transform = groundTransform;
      last.ground = groundTransform;
    }

    const plateW = `${px(Math.min(92, view.tile * 0.86))}px`;
    const figScale = sc(figure);
    for (const [id, pose] of frame.poses) {
      const node = nodes.current.get(id);
      if (!node?.root) continue;
      const [x, y] = at(pose.x, pose.y);
      const dying = pose.torn > 0 || (pose.dead && frame.fallen?.id === id);
      const depth = String(dying ? 950 : pose.dead ? 5 : 20 + Math.round(pose.y * 10));
      if (node.depth !== depth) { node.root.style.zIndex = depth; node.depth = depth; }
      const rootTransform = `translate3d(${px(x)}px,${px(y)}px,0) scale(${figScale})`;
      if (node.rootTransform !== rootTransform) { node.root.style.transform = rootTransform; node.rootTransform = rootTransform; }

      const shiftX = (pose.dx * view.tile) / figure; const shiftY = (pose.dy * view.row) / figure;
      const bodyTransform = `translate3d(${px(shiftX)}px,${px(shiftY - (pose.lift * view.tile) / figure)}px,0) rotate(${px(pose.turn)}deg) scale(${sc(pose.facing * pose.scaleX)},${sc(pose.scaleY)})`;
      if (node.bodyTransform !== bodyTransform) { node.body.style.transform = bodyTransform; node.bodyTransform = bodyTransform; }
      const bodyOpacity = sc(pose.opacity);
      if (node.bodyOpacity !== bodyOpacity) { node.body.style.opacity = bodyOpacity; node.bodyOpacity = bodyOpacity; }

      const baseFade = sc(pose.dead ? Math.max(0, pose.opacity * (pose.torn ? 1 - pose.torn : 1)) : pose.opacity);
      const baseTransform = `translate3d(${px(shiftX)}px,${px(shiftY)}px,0) scale(${sc(1 + pose.glow * 0.16)})`;
      if (node.baseTransform !== baseTransform) { node.base.style.transform = baseTransform; node.baseTransform = baseTransform; }
      if (node.baseOpacity !== baseFade) { node.base.style.opacity = baseFade; node.baseOpacity = baseFade; }

      if (node.sheet) {
        const drawing = `translate3d(${pose.frame * -12.5}%,${MOVE_ROWS[pose.move] * -25}%,0)`;
        if (node.drawing !== drawing) { node.sheet.style.transform = drawing; node.drawing = drawing; }
      }
      if (node.flash) {
        const flashOpacity = sc(pose.flash);
        if (node.flashOpacity !== flashOpacity) { node.flash.style.opacity = flashOpacity; node.flashOpacity = flashOpacity; }
      }
      if (node.halves) {
        const torn = pose.torn > 0.02;
        if (node.torn !== torn) {
          node.halves.style.opacity = torn ? 1 : 0;
          node.art.style.opacity = torn ? 0 : 1;
          node.torn = torn;
        }
        if (torn) {
          node.halves.children[0].style.transform = `translate3d(${px(-34 * pose.torn)}px,${px(16 * pose.torn)}px,0) rotate(${px(-24 * pose.torn)}deg)`;
          node.halves.children[1].style.transform = `translate3d(${px(34 * pose.torn)}px,${px(30 * pose.torn)}px,0) rotate(${px(30 * pose.torn)}deg)`;
        }
      }
      if (node.grave) {
        const graveScale = sc(pose.graveIn || 0);
        if (node.graveScale !== graveScale) { node.grave.style.transform = `translate(-50%,-88%) scale(${graveScale})`; node.graveScale = graveScale; }
      }
      if (node.plate) {
        const rise = figure * ART * (rises.get(id) || 0.78);
        const plateTransform = `translate3d(${px(x)}px,${px(y - rise)}px,0) translate(-50%,-100%)`;
        if (node.plateTransform !== plateTransform) { node.plate.style.transform = plateTransform; node.plateTransform = plateTransform; }
        if (node.plateWidth !== plateW) { node.plate.style.width = plateW; node.plateWidth = plateW; }
      }
    }

    const stamp = frameStampRef.current + 1;
    frameStampRef.current = stamp;
    for (const effect of frame.effects) {
      const host = effect.layer === 'ground' && groundFxRef.current ? groundFxRef.current : fxRef.current;
      const pooledEntry = pool(host, effect.id, stamp, () => {
        const element = document.createElement('span');
        element.className = `theater-fx is-${effect.type}`;
        element.dataset.fxType = effect.type;
        if (effect.skill) element.dataset.skill = effect.skill;
        element.innerHTML = effectMarkup(effect);
        return element;
      });
      const node = pooledEntry.node;
      const pose = effect.unitId ? frame.poses.get(effect.unitId) : null;
      const [x, y] = at(pose ? pose.x + pose.dx * 0.5 : effect.x, pose ? pose.y + pose.dy * 0.5 : effect.y);
      const chest = figure * ART * 0.42;
      const p = effect.progress;
      const fade = 1 - Math.max(0, (p - 0.55) / 0.45);
      const lateFade = 1 - Math.max(0, (p - 0.72) / 0.28);
      if (effect.type === 'shot') {
        const [x1, y1] = at(effect.fromX, effect.fromY); const [x2, y2] = at(effect.toX, effect.toY);
        const angle = Math.atan2(y2 - y1 - effect.slope * view.tile * 0.5, x2 - x1 || 0.001);
        node.style.transform = `translate3d(${x}px,${y - (effect.rise - 0.1) * view.tile}px,0) rotate(${angle}rad) scale(${view.tile * 0.0062}) translate(-50%,-50%)`;
        node.style.opacity = 1;
      } else if (effect.type === 'impact') {
        const grow = (effect.critical ? 1.35 : 1) * (0.62 + 0.5 * Math.min(1, p * 3));
        node.style.transform = `translate3d(${x}px,${y - chest}px,0) rotate(${effect.look === 'smash' || effect.look === 'burst' ? 0 : effect.angle}rad) scale(${grow * view.tile * 0.0098}) translate(-50%,-50%)`;
        node.style.opacity = fade;
      } else if (effect.type === 'ring') {
        node.style.transform = `translate3d(${x}px,${y}px,0) scale(${view.tile * 0.0125 * (1.25 - 0.3 * p)}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 4) * fade;
      } else if (effect.type === 'ember-drop') {
        const s = view.tile * 0.0085 * (0.82 + 0.28 * p);
        node.style.transform = `translate3d(${x}px,${y - effect.rise * view.tile}px,0) rotate(-12deg) scale(${s}) translate(-50%,-70%)`;
        node.style.opacity = Math.min(1, p * 6);
      } else if (effect.type === 'ember-blast') {
        const burst = reduced ? 1.15 : 0.48 + 1.05 * (1 - (1 - Math.min(1, p * 2.2)) ** 3);
        node.style.transform = `translate3d(${x}px,${y - chest}px,0) scale(${burst * view.tile * 0.0105}) translate(-50%,-50%)`;
        node.style.opacity = fade;
      } else if (effect.type === 'ember-ring') {
        const spread = reduced ? 1.05 : 0.52 + 0.85 * (1 - (1 - p) ** 2);
        node.style.transform = `translate3d(${x}px,${y}px,0) scale(${spread * view.tile * 0.0115}) translate(-50%,-50%)`;
        node.style.opacity = fade;
      } else if (effect.type === 'thorn-ground') {
        const open = Math.min(1, p * 4.5);
        node.style.transform = `translate3d(${x}px,${y}px,0) scale(${view.tile * 0.011 * (0.45 + 0.65 * open)}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 6) * lateFade;
      } else if (effect.type === 'thorn-burst') {
        const snap = reduced ? 1 : p < 0.22 ? 0.15 + 1.08 * (1 - (1 - p / 0.22) ** 3) : p < 0.36 ? 1.23 - 0.18 * ((p - 0.22) / 0.14) : 1.05;
        const s = view.tile * 0.0105;
        node.style.transform = `translate3d(${x}px,${y + view.row * 0.06}px,0) scale(${s * (0.85 + 0.2 * Math.min(1, p * 4))},${s * snap}) translate(-50%,-92%)`;
        node.style.opacity = lateFade;
      } else if (effect.type === 'ground-crack') {
        const pop = reduced ? 1.08 : 0.48 + 0.72 * Math.min(1, p * 6);
        node.style.transform = `translate3d(${x}px,${y + view.row * 0.04}px,0) scale(${pop * view.tile * 0.012}) translate(-50%,-50%)`;
        node.style.opacity = lateFade;
      } else if (effect.type === 'slam-wave') {
        const spread = 0.38 + 1.28 * (1 - (1 - p) ** 2);
        node.style.transform = `translate3d(${x}px,${y}px,0) scale(${spread * view.tile * 0.012}) translate(-50%,-50%)`;
        node.style.opacity = 1 - p;
      } else if (effect.type === 'shield-half') {
        const split = reduced ? 0.22 : Math.max(0, (p - 0.16) / 0.84);
        const ox = effect.side * split * view.tile * 0.42;
        const oy = split * split * view.tile * 0.22;
        const rot = effect.side * split * 30;
        const s = view.tile * 0.0092 * (0.85 + 0.2 * Math.min(1, p * 7));
        node.style.transform = `translate3d(${x + ox}px,${y - chest * 0.72 + oy}px,0) rotate(${rot}deg) scale(${s}) translate(-50%,-50%)`;
        node.style.opacity = lateFade;
      } else if (effect.type === 'shield-crack') {
        const pop = 0.72 + 0.45 * Math.min(1, p * 3.5);
        node.style.transform = `translate3d(${x}px,${y - chest * 0.72}px,0) scale(${pop * view.tile * 0.0098}) translate(-50%,-50%)`;
        node.style.opacity = 1 - Math.max(0, (p - 0.45) / 0.55);
      } else if (effect.type === 'thread-whip') {
        const [x1, y1] = at(effect.fromX, effect.fromY); const [x2, y2] = at(effect.toX, effect.toY);
        const dist = Math.max(24, Math.hypot(x2 - x1, y2 - y1));
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const reach = p < 0.3 ? Math.min(1, p / 0.3) : 1;
        const wave = 1 + 0.15 * Math.sin(p * Math.PI * 5);
        node.style.transform = `translate3d(${x1}px,${y1 - chest}px,0) rotate(${angle}rad) scale(${(dist / 200) * reach},${view.tile * 0.0085 * wave}) translate(0,-50%)`;
        node.style.opacity = fade;
      } else if (effect.type === 'thread-knot') {
        const s = view.tile * 0.0098 * (0.62 + 0.52 * Math.min(1, p * 3.5));
        node.style.transform = `translate3d(${x}px,${y - chest}px,0) rotate(${reduced ? 0 : p * 75}deg) scale(${s}) translate(-50%,-50%)`;
        node.style.opacity = fade;
      } else if (effect.type === 'mana-spark') {
        const s = view.tile * 0.0072 * (0.75 + 0.4 * Math.sin(p * Math.PI));
        node.style.transform = `translate3d(${x}px,${y - effect.rise * view.tile}px,0) rotate(${p * 180}deg) scale(${s}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 6) * (1 - Math.max(0, (p - 0.78) / 0.22));
      } else if (effect.type === 'mana-burst') {
        const s = view.tile * 0.0095 * (0.68 + 0.48 * Math.min(1, p * 3));
        node.style.transform = `translate3d(${x}px,${y - chest * 0.92}px,0) scale(${s}) translate(-50%,-50%)`;
        node.style.opacity = fade;
      } else if (effect.type === 'mire-puddle') {
        const open = reduced ? 1 : Math.min(1, p * 4.5);
        const wobble = reduced ? 0 : Math.sin(p * 15) * 0.045;
        const s = view.tile * 0.0118 * (0.3 + 0.8 * open);
        node.style.transform = `translate3d(${x}px,${y + view.row * 0.04}px,0) scale(${s * (1 + wobble)},${s * (1 - wobble)}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 6) * lateFade;
      } else if (effect.type === 'mire-bubble') {
        const ox = [-0.34, 0.32, 0.02][effect.slot || 0] * view.tile;
        const rise = p * chest * 0.82;
        const pop = p < 0.75 ? 0.45 + 0.75 * (p / 0.75) : 1.2 + 0.35 * ((p - 0.75) / 0.25);
        node.style.transform = `translate3d(${x + ox}px,${y - rise}px,0) scale(${pop * view.tile * 0.0064}) translate(-50%,-50%)`;
        node.style.opacity = p < 0.78 ? Math.min(1, p * 6) : 1 - (p - 0.78) / 0.22;
      } else if (effect.type === 'mire-note') {
        const slot = effect.slot || 0;
        const ox = ([-0.42, 0.04, 0.42][slot] + (reduced ? 0 : Math.sin(p * 9 + slot * 2) * 0.09)) * view.tile;
        const rise = chest * (reduced ? 0.95 : 0.42 + p * 0.92);
        const tilt = (slot % 2 === 0 ? -16 : 14) + (reduced ? 0 : Math.sin(p * 8 + slot) * 7);
        node.style.transform = `translate3d(${x + ox}px,${y - rise}px,0) rotate(${tilt}deg) scale(${view.tile * 0.0076 * (0.8 + 0.22 * Math.min(1, p * 4))}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 5) * lateFade;
      } else if (effect.type === 'shadow-smoke') {
        const grow = 0.56 + 0.85 * (1 - (1 - p) ** 2);
        node.style.transform = `translate3d(${x}px,${y - chest * (0.75 + 0.38 * p)}px,0) scale(${grow * view.tile * 0.011}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 5) * (1 - Math.max(0, (p - 0.45) / 0.55));
      } else if (effect.type === 'shadow-slash' || effect.type === 'blood-slash') {
        const grow = 0.58 + 0.74 * Math.min(1, p * 3.5);
        node.style.transform = `translate3d(${x}px,${y - chest}px,0) rotate(${effect.angle || 0}rad) scale(${grow * view.tile * 0.0108}) translate(-50%,-50%)`;
        node.style.opacity = fade;
      } else if (effect.type === 'blood-drop') {
        const [x1, y1] = at(effect.fromX, effect.fromY); const [x2, y2] = at(effect.toX, effect.toY);
        const angle = Math.atan2(y2 - y1, x2 - x1 || 0.001);
        node.style.transform = `translate3d(${x}px,${y - effect.rise * view.tile}px,0) rotate(${angle}rad) scale(${view.tile * 0.0094}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 6) * (1 - Math.max(0, (p - 0.8) / 0.2));
      } else if (effect.type === 'blood-siphon') {
        const shrink = reduced ? 1 : 1.18 - 0.34 * p;
        node.style.transform = `translate3d(${x}px,${y}px,0) scale(${shrink * view.tile * 0.011}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 5) * fade;
      } else if (effect.type === 'mend-ring') {
        const expand = reduced ? 1.05 : 0.65 + 0.52 * Math.min(1, p * 2.8);
        node.style.transform = `translate3d(${x}px,${y}px,0) scale(${expand * view.tile * 0.0118}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 5) * lateFade;
      } else if (effect.type === 'mend-note') {
        const slot = effect.slot || 0;
        const ox = ([-0.32, 0.02, 0.34][slot] + (reduced ? 0 : Math.sin(p * 6 + slot * 2) * 0.07)) * view.tile;
        const rise = chest * (reduced ? 1.25 : 0.55 + p * 1.45);
        const sway = reduced ? 0 : Math.sin(p * 7 + slot) * 7;
        node.style.transform = `translate3d(${x + ox}px,${y - rise}px,0) rotate(${sway}deg) scale(${view.tile * 0.0074 * (0.78 + 0.28 * Math.min(1, p * 4))}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 5) * lateFade;
      } else if (effect.type === 'iron-base') {
        const expand = reduced ? 1.05 : 0.62 + 0.48 * Math.min(1, p * 3.5);
        node.style.transform = `translate3d(${x}px,${y}px,0) scale(${expand * view.tile * 0.0112}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 5) * lateFade;
      } else if (effect.type === 'iron-petal') {
        const slot = effect.slot || 0;
        const theta = (slot / 6) * Math.PI * 2 - Math.PI / 2;
        const close = reduced ? 1 : Math.min(1, p / 0.38);
        const easeClose = 1 - (1 - close) ** 3;
        const rx = view.tile * (0.66 - 0.3 * easeClose);
        const ry = chest * (1.04 - 0.44 * easeClose);
        const px = x + Math.cos(theta) * rx;
        const py = (y - chest * 0.96) + Math.sin(theta) * ry;
        const deg = (theta * 180) / Math.PI + 90;
        const s = view.tile * 0.0074 * (0.74 + 0.26 * easeClose);
        node.style.transform = `translate3d(${px}px,${py}px,0) rotate(${deg}deg) scale(${s}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 6) * lateFade * 0.92;
      } else if (effect.type === 'iron-glint') {
        const twinkle = Math.sin(p * Math.PI);
        node.style.transform = `translate3d(${x + view.tile * 0.14}px,${y - chest * 1.18}px,0) rotate(${p * 45}deg) scale(${view.tile * 0.009 * (0.35 + 0.85 * twinkle)}) translate(-50%,-50%)`;
        node.style.opacity = twinkle;
      } else if (effect.type === 'frost-ground') {
        const pop = reduced ? 1.05 : 0.25 + 0.88 * Math.min(1, p * 5.2);
        node.style.transform = `translate3d(${x}px,${y + view.row * 0.04}px,0) scale(${pop * view.tile * 0.0118}) translate(-50%,-50%)`;
        node.style.opacity = Math.min(1, p * 6) * lateFade;
      } else if (effect.type === 'frost-crystals-back' || effect.type === 'frost-crystals-front') {
        const snap = reduced ? 1 : p < 0.18 ? 0.14 + 0.98 * (1 - (1 - p / 0.18) ** 3) : p < 0.28 ? 1.12 - 0.12 * ((p - 0.18) / 0.1) : 1;
        const s = view.tile * 0.0108;
        const yOff = effect.type === 'frost-crystals-back' ? -view.row * 0.02 : view.row * 0.1;
        node.style.transform = `translate3d(${x}px,${y + yOff}px,0) scale(${s},${s * snap}) translate(-50%,-86%)`;
        node.style.opacity = Math.min(1, p * 8) * lateFade;
      } else if (effect.type === 'frost-spark') {
        const slot = effect.slot || 0;
        const ox = [-0.34, 0.34][slot] * view.tile;
        const rise = chest * (0.28 + p * 0.82);
        node.style.transform = `translate3d(${x + ox}px,${y - rise}px,0) rotate(${p * 90}deg) scale(${view.tile * 0.006 * Math.sin(p * Math.PI)}) translate(-50%,-50%)`;
        node.style.opacity = Math.sin(p * Math.PI);
      } else {
        const rise = effect.type === 'heal' ? chest * (0.7 + p) : chest;
        node.style.transform = `translate3d(${x}px,${y - rise}px,0) scale(${view.tile * 0.0095 * (0.8 + 0.3 * Math.min(1, p * 4))}) translate(-50%,-50%)`;
        node.style.opacity = fade;
      }
    }
    for (const entry of frame.numbers) {
      const pooledEntry = pool(numbersRef.current, entry.id, stamp, () => {
        const element = document.createElement('b');
        element.className = `theater-number is-${entry.type}${entry.critical ? ' is-critical' : ''}${entry.tick ? ' is-tick' : ''}`;
        element.dataset.targetId = entry.targetId;
        element.textContent = `${entry.type === 'heal' ? '+' : '−'}${entry.amount}${entry.critical ? '!' : ''}`;
        return element;
      });
      const node = pooledEntry.node;
      const pose = frame.poses.get(entry.targetId);
      if (!pose) continue;
      const [x, y] = at(pose.x, pose.y);
      const scale = Math.max(0.72, Math.min(1, view.tile / 92));
      const pop = reduced ? 1 : entry.progress < 0.1 ? 0.5 + entry.progress * 9 : Math.max(1, 1.4 - (entry.progress - 0.1) * 3);
      const lane = [0, -0.52, 0.52][entry.lane];
      // Numbers rise over the body and stop short of the plate, so they never hide the health bar.
      const ceiling = figure * ART * (rises.get(entry.targetId) || 0.78) - 20;
      node.style.transform = `translate3d(${px(x + lane * view.tile)}px,${px(y - ceiling * (reduced ? 0.8 : 0.5 + 0.5 * entry.progress))}px,0) translate(-50%,-50%) scale(${sc(pop * scale)})`;
      node.style.opacity = sc(1 - Math.max(0, (entry.progress - 0.7) / 0.3));
    }
    for (const [key, entry] of pooled.current) {
      if (entry.stamp !== stamp) { entry.node.remove(); pooled.current.delete(key); }
    }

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
      const bannerOpacity = sc(Math.min(enter, 1 - leave));
      const bannerTransform = reduced ? 'none' : `translate3d(${px((1 - enter) * -28 + leave * 20)}px,0,0)`;
      if (last.bannerOpacity !== bannerOpacity) { banner.style.opacity = bannerOpacity; last.bannerOpacity = bannerOpacity; }
      if (last.bannerTransform !== bannerTransform) { banner.style.transform = bannerTransform; last.bannerTransform = bannerTransform; }
    } else if (last.bannerOpacity !== 0) {
      banner.style.opacity = 0;
      last.bannerOpacity = 0;
    }

    const dread = dreadRef.current;
    if (frame.fallen) {
      const { progress } = frame.fallen;
      if (dread.dataset.unit !== frame.fallen.id) {
        dread.dataset.unit = frame.fallen.id;
        dread.children[0].textContent = `${frame.fallen.name} is dead`;
      }
      // The words keep clear of the one they are about.
      const lowest = at(0, frame.poses.get(frame.fallen.id).y)[1];
      const place = lowest > height * 0.62 ? 'high' : 'low';
      if (dread.dataset.place !== place) dread.dataset.place = place;
      const strength = sc(Math.min(1, progress / 0.1) * (1 - Math.max(0, (progress - 0.82) / 0.18)));
      if (last.dreadOpacity !== strength) { dread.style.opacity = strength; last.dreadOpacity = strength; }
      dread.children[0].style.transform = reduced ? 'none' : `scale(${sc(1 + 0.08 * progress)})`;
    } else if (last.dreadOpacity !== 0) {
      dread.style.opacity = 0;
      last.dreadOpacity = 0;
    }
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
    for (const entry of pooled.current.values()) entry.node.remove();
    pooled.current.clear();
    lastDrawRef.current = { time: -1, width: 0, height: 0, reduced: false, ground: '', progress: '', bannerOpacity: -1, dreadOpacity: -1, bannerTransform: '' };
    completedRef.current = false;
    const head = { time: 0 };
    const timeline = gsap.timeline({
      paused: true,
      onUpdate: () => { clockRef.current = head.time; draw(false); readClock(); },
      onComplete: () => setPlaying(false),
    });
    timeline.to(head, { time: plan.totalMs, duration: plan.totalMs / 1000, ease: 'none' });
    timelineRef.current = timeline;
    const age = createdAt ? Date.now() - new Date(createdAt).valueOf() : 0;
    const resumeAt = playheads.get(headKey) ?? (variant === 'inline' && age > FINISHED_AFTER_MS ? plan.totalMs : 0);
    clockRef.current = resumeAt;
    timeline.time(resumeAt / 1000, false);
    draw(true);
    readClock();
    setPlaying(resumeAt < plan.totalMs);
    return () => {
      playheads.set(headKey, clockRef.current);
      timeline.kill();
      if (timelineRef.current === timeline) timelineRef.current = null;
    };
  }, [plan, headKey]);

  useEffect(() => { draw(false); }, [draw, complete, cursor]);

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
    const measure = () => { sizeRef.current = { width: stage.clientWidth, height: stage.clientHeight }; draw(true); };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(stage);
    const sight = new IntersectionObserver(([entry]) => { visibleRef.current = entry.isIntersecting; if (entry.isIntersecting) draw(true); }, { rootMargin: '120px' });
    sight.observe(stage);
    return () => { resize.disconnect(); sight.disconnect(); };
  }, [draw]);

  const units = useMemo(() => unitsAt(plan, complete ? plan.durationMs : plan.states[cursor - 1]?.at ?? 0), [plan, cursor, complete]);
  const players = useMemo(() => units.filter((unit) => unit.team !== 'enemies'), [units]);
  const enemies = useMemo(() => units.filter((unit) => unit.team === 'enemies'), [units]);
  const now = complete ? plan.durationMs : plan.states[cursor - 1]?.at ?? 0;
  const latestBeat = plan.beats.filter((beat) => beat.at <= now && beat.kind !== 'tick').reduce((latest, beat) => (!latest || beat.at >= latest.at ? beat : latest), null);
  const manaUpdates = (plan.replay.events || []).filter((event) => event.manaEvents?.length && Number(event.atMs) === now).flatMap((event) => event.manaEvents).map((event) => {
    const delta = Number(event.delta ?? Number(event.manaAfter) - Number(event.manaBefore));
    const owner = units.find((unit) => unit.id === String(event.combatantId || event.targetId || ''));
    return delta ? `${owner ? unitName(owner) : 'Fighter'} ${delta > 0 ? '+' : '−'}${Math.abs(delta)} Mana` : null;
  }).filter(Boolean);
  const status = legacyReplay?.status && OUTCOME_TITLES[legacyReplay.status] ? legacyReplay.status : replay.outcome || 'draw';
  const good = status === 'victory' || status === 'room_clear';
  const lastDeath = useMemo(() => Math.max(0, ...plan.mortalTracks.filter((track) => track.deathAt !== null).map((track) => track.deathAt + TEAR_MS - plan.durationMs)), [plan]);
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
    draw(true); readClock(); setPlaying(false);
  };

  return <section ref={rootRef} className={`theater arena-replay-surface is-${variant} is-${plan.environment} ${waiting ? 'is-waiting' : complete ? 'is-complete' : 'is-playing'} ${className}`.trim()} style={{ '--replay-speed': speed, '--scene': sceneColor(plan.environment) }} data-testid="shared-battle-surface" data-arena-replay-surface="true" data-replay-state={waiting ? 'waiting' : complete ? 'complete' : 'playing'} data-replay-battle-id={replayId} data-replay-duration-ms={plan.durationMs} data-replay-speed={speed} data-running={playing && !complete && !waiting ? 'true' : undefined}>
    <ul className="theater-strip is-enemies" data-count={enemies.length} aria-label="Enemies">{enemies.map((unit) => <Chip key={unit.id} unit={unit} asset={unitAssets.get(unit.id)} assets={assets} showGear={showGear} />)}</ul>
    <div className="theater-stage" ref={stageRef}>
      <div className="theater-board arena-replay-board" role="img" aria-label={`8 by 8 battle arena. ${players.length} on your side and ${enemies.length} against.`}>
      <div className="theater-ground" ref={groundRef} dangerouslySetInnerHTML={groundHtml} />
      <div className="theater-ground-effects" ref={groundFxRef} />
      {plan.trackList.map((track) => <Standee key={track.id} unit={track.base} mortal={track.mortal} over={complete} asset={unitAssets.get(track.id)} registerNode={registerNode} />)}
      <div className="theater-plates">{units.map((unit) => <Plate key={unit.id} unit={unit} assetById={assetById} registerNode={registerNode} />)}</div>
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
    <ul className="theater-strip is-players" data-count={players.length} aria-label="Your side">{players.map((unit) => <Chip key={unit.id} unit={unit} asset={unitAssets.get(unit.id)} assets={assets} showGear={showGear} />)}</ul>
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
