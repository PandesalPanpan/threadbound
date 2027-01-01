/**
 * Turns a committed `arena-combat-replay` into something to watch.
 *
 * Everything here is a pure function of the replay and the replay clock, so
 * pause, speed, restart, skip, and opening the same fight full screen always
 * show the same picture. A wind-up may start before an action's `atMs`, but
 * HP, numbers, deaths, and the outcome only ever appear at or after it.
 */

export const TAIL_MS = 2200;
export const TEAR_MS = 1900;
const FALL_MS = 720;
const NUMBER_MS = 950;
const IMPACT_MS = 340;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const lerp = (from, to, ratio) => from + (to - from) * ratio;
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeIn = (t) => t ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2);
const backOut = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const number = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

/** Progress through [from, to], clamped to 0–1. */
const span = (time, from, to) => (to <= from ? Number(time >= to) : clamp((time - from) / (to - from), 0, 1));

export const SKILL_TONES = Object.freeze({
  threadsong: 'arcane',
  thornwake: 'poison',
  'shield-break': 'heavy',
  'ember-burst': 'fire',
  'mire-song': 'poison',
  'shadow-lunge': 'shadow',
  'blood-pact': 'blood',
  'mending-chorus': 'heal',
  'iron-bloom': 'guard',
  'frost-bind': 'frost',
});

export const SKILL_IDS = Object.freeze(Object.keys(SKILL_TONES));
const CUSTOM_SKILLS = new Set(SKILL_IDS);

const SKILL_NAMES = Object.freeze({
  threadsong: 'Threadsong', thornwake: 'Thornwake', 'shield-break': 'Shield Break', 'ember-burst': 'Ember Burst',
  'mire-song': 'Mire Song', 'shadow-lunge': 'Shadow Lunge', 'blood-pact': 'Blood Pact', 'mending-chorus': 'Mending Chorus',
  'iron-bloom': 'Iron Bloom', 'frost-bind': 'Frost Bind',
});

export function skillLabel(skill) {
  const id = typeof skill === 'string' ? skill : skill?.id || skill?.skillId || '';
  const name = typeof skill === 'object' ? skill?.name : null;
  return name || SKILL_NAMES[id] || String(id).split('-').filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(' ');
}

/** The way a fighter attacks, read from its weapon first and its look second. */
export function attackStyle(unit = {}) {
  const family = String(unit.weaponFamily || '').toLowerCase();
  const look = `${unit.visualAssetId || ''} ${unit.id || ''} ${unit.displayName || unit.name || ''}`.toLowerCase();
  const reachesFar = unit.basicActionCode === 'ranged-strike' || unit.basicActionCode === 'heal-or-strike'
    || unit.role === 'ranged' || unit.role === 'support' || number(unit.attackRange) > 2.4;
  if (reachesFar) {
    if (family === 'bow' || /archer|hunter|ranger/.test(look)) return 'arrow';
    if (family === 'crossbow') return 'bolt';
    if (family === 'dagger') return 'knife';
    if (['staff', 'focus', 'wand', 'tome'].includes(family)) return 'orb';
    if (/slime|ooze|blob|toad|spider|pudding|jelly|newt|snake/.test(look)) return 'glob';
    if (/mushroom|plant|root|mandrake|stump|treant/.test(look)) return 'spore';
    return 'orb';
  }
  if (family === 'spear') return 'thrust';
  if (family === 'axe' || family === 'hammer' || family === 'mace') return 'smash';
  if (family === 'dagger') return 'stab';
  if (family) return 'slash';
  if (unit.isBoss || /brute|boar|golem|breaker|executioner|bruiser/.test(look)) return 'smash';
  if (/wolf|hound|raven|bat|cat|bear|harpy|mite|spider|beast|stalker|fox|jackal|coyote/.test(look)) return 'claw';
  if (/spear|pike|lancer/.test(look)) return 'thrust';
  return 'slash';
}

const RANGED = new Set(['arrow', 'bolt', 'knife', 'orb', 'glob', 'spore']);

export function isRangedStyle(style) {
  return RANGED.has(style);
}

function unitSeed(id) {
  let seed = 0;
  for (let i = 0; i < id.length; i += 1) seed = (seed * 31 + id.charCodeAt(i)) % 997;
  return seed;
}

function trackUnits(replay, mortalIds) {
  const mortal = new Set(mortalIds.map(String));
  const units = (replay.combatants || []).map((unit) => {
    const id = String(unit.id);
    const startHp = number(unit.hp);
    const maxHp = Math.max(1, number(unit.maxHp, startHp || 1));
    return {
      id, seed: unitSeed(id), base: unit, team: unit.team, style: attackStyle(unit), mortal: mortal.has(id),
      side: unit.team === 'enemies' ? SIDE_STEP : -SIDE_STEP, maxHp,
      hpTimeline: [{ at: -Infinity, hp: startHp }],
      moves: [], turns: [{ at: -Infinity, facing: unit.team === 'enemies' ? -1 : 1 }], deathAt: null, deathFrom: null, finalHp: null,
    };
  });
  return new Map(units.map((unit) => [unit.id, unit]));
}

/** Sides stand a little apart so two fighters in one column never hide each other. */
const SIDE_STEP = 0.27;

export function positionAt(track, time, { reduced = false } = {}) {
  let { x, y } = track.base;
  x = number(x); y = number(y);
  let walking = 0;
  const stop = track.deathAt ?? Infinity;
  const at = Math.min(time, stop);
  for (const move of track.moves) {
    if (move.at > at) break;
    const ratio = span(at, move.at, move.at + move.duration);
    // The engine drops an unfinished step when the fighter falls.
    const settled = ratio < 1 && time >= stop ? 0 : reduced ? Number(ratio >= 1) : ratio;
    x = lerp(move.fromX, move.toX, settled);
    y = lerp(move.fromY, move.toY, settled);
    walking = ratio > 0 && ratio < 1 && settled > 0 ? ratio : 0;
  }
  return { x: x + track.side, y, walking };
}

function facingAt(track, time) {
  let facing = 1;
  for (const turn of track.turns) {
    if (turn.at > time) break;
    facing = turn.facing;
  }
  return facing;
}

function hpRatioAt(track, time) {
  const timeline = track.hpTimeline;
  let hp = timeline[0].hp;
  for (let i = 1; i < timeline.length; i += 1) {
    if (timeline[i].at > time) break;
    hp = timeline[i].hp;
  }
  return clamp(hp / track.maxHp, 0, 1);
}

/** Builds every beat, death, and camera move once per replay. */
export function planBattle(replay, { mortalIds = [] } = {}) {
  const tracks = trackUnits(replay, mortalIds);
  const trackList = [...tracks.values()];
  const durationMs = Math.max(1, number(replay.durationMs, 1));
  const beats = [];
  const numbers = [];
  const states = [];
  const events = replay.events || [];

  for (const event of events) {
    if (event.kind !== 'move') continue;
    const track = tracks.get(String(event.unitId));
    if (!track) continue;
    track.moves.push({ at: number(event.atMs), duration: Math.max(1, number(event.durationMs, 1)), fromX: number(event.fromX), fromY: number(event.fromY), toX: number(event.toX), toY: number(event.toY) });
    const dx = number(event.toX) - number(event.fromX);
    if (dx) track.turns.push({ at: number(event.atMs), facing: Math.sign(dx) });
  }

  const hpById = new Map(trackList.map((track) => [track.id, number(track.base.hp)]));
  events.forEach((event, index) => {
    if (event.updates?.length) states.push({ at: number(event.atMs), updates: event.updates });
    if (event.kind === 'move') return;
    const at = number(event.atMs);
    const hits = (event.damageEvents || []).filter((hit) => number(hit.damage) > 0)
      .map((hit) => ({ targetId: String(hit.targetId), amount: number(hit.damage), critical: Boolean(hit.critical ?? event.critical) }));
    // Poison and burn damage is committed as an effect event, without a damage entry.
    if (!hits.length && event.kind === 'effect') {
      for (const update of event.updates || []) {
        const lost = number(hpById.get(String(update.id))) - number(update.hp);
        if (lost > 0) hits.push({ targetId: String(update.id), amount: lost, critical: false });
      }
    }
    // A poisoned fighter pays its poison on its own turn, inside that turn's update.
    const seeped = event.kind === 'effect' ? [] : (event.updates || []).flatMap((update) => {
      const id = String(update.id);
      const dealt = hits.filter((hit) => hit.targetId === id).reduce((sum, hit) => sum + hit.amount, 0);
      const healed = (event.healingEvents || []).filter((heal) => String(heal.targetId) === id).reduce((sum, heal) => sum + number(heal.healing), 0);
      const lost = number(hpById.get(id)) - number(update.hp) - dealt + healed;
      return lost > 0 ? [{ targetId: id, amount: lost }] : [];
    });
    const heals = (event.healingEvents || []).filter((heal) => number(heal.healing) > 0)
      .map((heal) => ({ targetId: String(heal.targetId), amount: number(heal.healing) }));
    const guards = (event.effectEvents || []).filter((effect) => /defense-up|shield|guard/.test(String(effect.effect?.type || effect.type || effect.effectType || '')))
      .map((effect) => String(effect.targetId || effect.combatantId || event.actorId));
    if (event.skillId === 'iron-bloom' && !guards.length) guards.push(String(event.actorId));

    const actor = tracks.get(String(event.actorId));
    const target = tracks.get(String(event.targetId));
    const isSkill = event.actionType === 'skill';
    const skillId = isSkill ? String(event.skillId || '') : '';
    const customSkill = isSkill && CUSTOM_SKILLS.has(skillId);
    const tick = event.kind === 'effect' || !actor;
    const hostile = hits.some((hit) => hit.targetId !== actor?.id);
    const style = actor?.style || 'slash';
    const ranged = isRangedStyle(style);
    const tone = isSkill ? SKILL_TONES[skillId] || 'arcane' : null;
    const livingAllies = actor ? trackList.filter((track) => track.team === actor.team && number(hpById.get(track.id)) > 0).map((track) => track.id) : [];
    const manaAllies = (event.manaEvents || []).filter((entry) => {
      const delta = number(entry.delta ?? (number(entry.manaAfter) - number(entry.manaBefore)));
      const id = String(entry.combatantId || entry.targetId || '');
      return delta > 0 && id && id !== actor?.id;
    }).map((entry) => String(entry.combatantId || entry.targetId));
    const allies = manaAllies.length ? [...new Set(manaAllies)] : livingAllies.filter((id) => id !== actor?.id);
    const teamIds = [...new Set([...heals.map((heal) => heal.targetId), ...livingAllies])];
    const beat = {
      id: `beat-${index}`, at, actorId: actor?.id || null, targetId: target?.id || null, style, tone,
      skill: isSkill ? { id: skillId, name: event.skillName || skillLabel(skillId) } : null,
      kind: tick ? 'tick' : !hostile ? (heals.length || isSkill ? 'support' : 'miss') : ranged ? 'shoot' : 'strike',
      hits, heals, guards, allies, teamIds, critical: Boolean(event.critical) || hits.some((hit) => hit.critical),
      effectType: tick ? String(event.effectEvents?.[0]?.effect?.type || event.effectEvents?.[0]?.type || event.effectEvents?.[0]?.effectType || '') : null,
    };
    beat.hostileTargets = hostileTargets(beat);
    if (actor && target && actor !== target) {
      const from = positionAt(actor, at);
      const to = positionAt(target, at);
      const dx = to.x - from.x; const dy = to.y - from.y;
      beat.distance = Math.max(0.001, Math.hypot(dx, dy));
      beat.dx = dx / beat.distance; beat.dy = dy / beat.distance;
      if (Math.abs(dx) > 0.2 && !tick) actor.turns.push({ at: at - 300, facing: Math.sign(dx) });
    }
    beat.windup = tick ? 0 : isSkill ? 560 : 280;
    beat.flight = customSkill ? 0
      : beat.kind === 'shoot' ? clamp(number(beat.distance) * 75, 150, 280)
      : beat.kind === 'support' && beat.targetId && beat.targetId !== beat.actorId ? 240 : 0;
    beat.start = at - beat.windup;
    beat.end = at + (isSkill ? 1100 : 480);
    beats.push(beat);

    [...hits.map((hit) => ({ ...hit, type: 'damage' })), ...heals.map((heal) => ({ ...heal, type: 'heal' })), ...seeped.map((hit) => ({ ...hit, type: 'damage', seeped: true }))].forEach((entry, part) => {
      const crowd = numbers.filter((other) => other.targetId === entry.targetId && at - other.at < 520).length;
      numbers.push({ id: `number-${index}-${part}`, at, targetId: entry.targetId, amount: entry.amount, type: entry.type, critical: Boolean(entry.critical), tick: tick || Boolean(entry.seeped), lane: crowd % 3 });
    });
    for (const update of event.updates || []) {
      const id = String(update.id);
      const nextHp = number(update.hp);
      const track = tracks.get(id);
      hpById.set(id, nextHp);
      if (track) {
        track.hpTimeline.push({ at, hp: nextHp });
        if (track.deathAt === null && nextHp <= 0) {
          track.deathAt = at;
          track.deathFrom = beat.dx || (track.team === 'enemies' ? 1 : -1);
          beat.fatal = true;
        }
      }
    }
  });
  for (const track of trackList) track.turns.sort((left, right) => left.at - right.at);
  beats.sort((left, right) => left.start - left.start);

  const plan = {
    replay, tracks, trackList, mortalTracks: trackList.filter((track) => track.mortal),
    beats, numbers, states, durationMs, totalMs: durationMs + TAIL_MS,
    outcome: replay.outcome, environment: environmentFor(replay.context),
    longestBeat: beats.reduce((longest, beat) => Math.max(longest, beat.end - beat.start), 0),
  };
  plan.camera = planCamera(plan);
  return plan;
}

export function environmentFor(context = {}) {
  const activity = String(context?.activity || context?.kind || '').toLowerCase();
  if (/duel/.test(activity)) return 'ring';
  if (/dungeon|run|trial/.test(activity) || context?.runId) return 'cellar';
  return 'field';
}

const MIN_COLUMNS = 3.5;

function framing(plan, time) {
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  for (const track of plan.tracks.values()) {
    if (track.deathAt !== null && time > track.deathAt + 900) continue;
    for (const moment of [time, time + 400, time + 800, time + 1200]) {
      const position = positionAt(track, moment);
      minX = Math.min(minX, position.x); maxX = Math.max(maxX, position.x);
      minY = Math.min(minY, position.y); maxY = Math.max(maxY, position.y);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, maxX, minY, maxY, x: (minX + maxX) / 2, y: (minY + maxY) / 2, columns: Math.max(MIN_COLUMNS, maxX - minX + 1.7), rows: Math.max(3.2, maxY - minY + 1) };
}

/** A few slow, deliberate reframings instead of a camera that chases feet. */
function planCamera(plan) {
  const keys = [{ at: -Infinity, ...(framing(plan, 0) || { x: 3.5, y: 3.5, columns: 8, rows: 8 }) }];
  for (let time = 200; time <= plan.durationMs; time += 200) {
    const next = framing(plan, time);
    const last = keys.at(-1);
    if (!next || time - (Number.isFinite(last.at) ? last.at : -1000) < 1000) continue;
    const leaving = next.minX < last.x - last.columns / 2 + 0.6 || next.maxX > last.x + last.columns / 2 - 0.6
      || next.minY < last.y - last.rows / 2 + 0.3 || next.maxY > last.y + last.rows / 2 - 0.3;
    if (leaving || last.columns - next.columns > 0.9 || last.rows - next.rows > 0.9
      || Math.abs(next.x - last.x) > 0.7 || Math.abs(next.y - last.y) > 0.7) keys.push({ at: time, ...next });
  }
  return keys;
}

export function cameraAt(plan, time, { reduced = false } = {}) {
  let index = 0;
  while (index + 1 < plan.camera.length && plan.camera[index + 1].at <= time) index += 1;
  const key = plan.camera[index];
  if (index === 0) return key;
  const previous = plan.camera[index - 1];
  const ratio = reduced ? 1 : easeInOut(span(time, key.at, key.at + 1000));
  return { x: lerp(previous.x, key.x, ratio), y: lerp(previous.y, key.y, ratio), columns: lerp(previous.columns, key.columns, ratio), rows: lerp(previous.rows, key.rows, ratio) };
}

/** Converts a camera framing to pixel sizes for a stage of any shape. */
export function projectCamera(camera, { width, height }) {
  const headroom = 1.55;
  const ratio = clamp((height / (camera.rows + headroom)) / (width / camera.columns), 0.6, 0.86);
  const tile = Math.min(width / camera.columns, height / ((camera.rows + headroom) * ratio), 168);
  const row = tile * ratio;
  return {
    tile, row,
    left: width / 2 - (camera.x + 0.5) * tile,
    top: (height + headroom * row * 0.62) / 2 - (camera.y + 0.5) * row,
  };
}

function activeBeats(plan, time) {
  const found = [];
  for (const beat of plan.beats) {
    if (beat.start > time) break;
    if (time <= beat.end) found.push(beat);
  }
  return found;
}

const REST = Object.freeze({ dx: 0, dy: 0, lift: 0, scaleX: 1, scaleY: 1, turn: 0, flash: 0, opacity: 1, glow: 0, torn: 0 });

function addStrike(pose, beat, time) {
  const reach = clamp(number(beat.distance, 1) - 0.55, 0.3, beat.skill ? 1.05 : 0.8);
  const back = beat.skill ? 0.34 : 0.22;
  const hold = beat.critical || beat.skill ? 120 : 75;
  const age = time - beat.at;
  let travel;
  if (age < -90) {
    const load = easeOut(span(age, -beat.windup, -90));
    travel = -back * load;
    pose.scaleY *= 1 - 0.09 * load; pose.scaleX *= 1 + 0.07 * load;
    pose.turn -= 9 * load * (beat.dx < 0 ? -1 : 1);
    if (beat.skill) pose.lift += 0.16 * Math.sin(load * Math.PI);
  } else if (age < 0) {
    const rush = easeIn(span(age, -90, 0));
    travel = lerp(-back, reach, rush);
    pose.scaleX *= 1 + 0.1 * rush; pose.scaleY *= 1 + 0.04 * rush;
    pose.turn += 12 * rush * (beat.dx < 0 ? -1 : 1);
    pose.lift += 0.08 * Math.sin(rush * Math.PI);
  } else if (age < hold) {
    travel = reach;
    pose.scaleX *= 1.08; pose.scaleY *= 0.95;
    pose.turn += 12 * (beat.dx < 0 ? -1 : 1);
  } else {
    const settle = backOut(span(age, hold, hold + 300));
    travel = reach * (1 - settle);
    pose.turn += 12 * (1 - settle) * (beat.dx < 0 ? -1 : 1);
  }
  pose.dx += number(beat.dx) * travel;
  pose.dy += number(beat.dy) * travel;
}

function addShot(pose, beat, time) {
  const release = -beat.flight;
  const age = time - beat.at;
  let pull = 0;
  if (age < release) pull = easeOut(span(age, -beat.windup - beat.flight * 0.2, release));
  else pull = -0.78 * (1 - easeOut(span(age, release, release + 240)));
  const dir = beat.dx < 0 ? -1 : 1;
  pose.dx -= number(beat.dx) * 0.14 * pull;
  pose.dy -= number(beat.dy) * 0.14 * pull;
  pose.scaleX *= 1 + 0.06 * pull; pose.scaleY *= 1 - 0.05 * pull;
  pose.turn -= 6 * pull * dir;
}

function addCast(pose, beat, time) {
  const age = time - beat.at;
  const raise = age < 0 ? easeOut(span(age, -beat.windup, -60)) : 1 - easeInOut(span(age, 60, 380));
  pose.lift += 0.2 * raise;
  pose.scaleY *= 1 + 0.06 * raise;
  pose.glow = Math.max(pose.glow, raise);
}

function addShieldBreakSlam(pose, beat, time) {
  const reach = clamp(number(beat.distance, 1) - 0.52, 0.32, 1.15);
  const back = 0.26;
  const hold = 150;
  const age = time - beat.at;
  const dir = beat.dx < 0 ? -1 : 1;
  let travel = 0;
  if (age < -110) {
    const load = easeOut(span(age, -beat.windup, -110));
    travel = -back * load;
    pose.lift += 0.58 * Math.sin(load * Math.PI * 0.65);
    pose.scaleY *= 1 + 0.1 * load; pose.scaleX *= 1 - 0.05 * load;
    pose.turn -= 14 * load * dir;
  } else if (age < 0) {
    const rush = easeIn(span(age, -110, 0));
    travel = lerp(-back, reach, rush);
    pose.lift += 0.52 * (1 - rush);
    pose.scaleX *= 1 + 0.12 * rush; pose.scaleY *= 1 + 0.04 * (1 - rush);
    pose.turn += 16 * rush * dir;
  } else if (age < hold) {
    travel = reach;
    pose.scaleX *= 1.16; pose.scaleY *= 0.86;
    pose.turn += 16 * dir;
  } else {
    const settle = backOut(span(age, hold, hold + 320));
    travel = reach * (1 - settle);
    pose.turn += 16 * (1 - settle) * dir;
  }
  pose.dx += number(beat.dx) * travel;
  pose.dy += number(beat.dy) * travel;
  pose.glow = Math.max(pose.glow, 1 - Math.abs(span(age, -beat.windup, 260) * 2 - 1));
}

function shadowBehindOffset(beat, actorPose, targetPose) {
  const toTargetX = targetPose.x - actorPose.x;
  const toTargetY = targetPose.y - actorPose.y;
  const stepX = Math.abs(number(beat.dx)) < 0.35 ? (actorPose.facing >= 0 ? 0.62 : -0.62) : number(beat.dx) * 0.72;
  const stepY = (number(beat.dy) || -1) * 0.34;
  return { toTargetX, toTargetY, stepX, stepY, behindDx: toTargetX + stepX, behindDy: toTargetY + stepY };
}

function addShadowLunge(pose, beat, targetPose, time) {
  const age = time - beat.at;
  if (!targetPose) return;
  const { toTargetX, toTargetY, stepX, stepY, behindDx, behindDy } = shadowBehindOffset(beat, pose, targetPose);
  const strikeFace = -Math.sign(stepX || number(beat.dx) || 1);
  if (age < -320) {
    const crouch = easeOut(span(age, -beat.windup, -380));
    pose.scaleY *= 1 - 0.1 * crouch;
    pose.scaleX *= 1 + 0.08 * crouch;
    pose.opacity *= 1 - span(age, -460, -320);
  } else if (age < -160) {
    pose.dx += behindDx;
    pose.dy += behindDy;
    pose.facing = strikeFace;
    pose.opacity = 0;
  } else if (age < -75) {
    const appear = easeOut(span(age, -160, -75));
    pose.dx += behindDx;
    pose.dy += behindDy;
    pose.facing = strikeFace;
    pose.opacity *= appear;
    pose.scaleY *= 0.92 + 0.08 * appear;
  } else if (age < 0) {
    const rush = easeIn(span(age, -75, 0));
    pose.dx += lerp(behindDx, toTargetX + stepX * 0.24, rush);
    pose.dy += lerp(behindDy, toTargetY + stepY * 0.24, rush);
    pose.facing = strikeFace;
    pose.scaleX *= 1 + 0.14 * rush;
    pose.turn += 14 * rush * strikeFace;
  } else if (age < 140) {
    pose.dx += toTargetX + stepX * 0.24;
    pose.dy += toTargetY + stepY * 0.24;
    pose.facing = strikeFace;
    pose.scaleX *= 1.1; pose.scaleY *= 0.94;
    pose.turn += 14 * strikeFace;
  } else if (age < 260) {
    pose.dx += toTargetX + stepX * 0.24;
    pose.dy += toTargetY + stepY * 0.24;
    pose.facing = strikeFace;
    pose.opacity *= 1 - span(age, 140, 260);
  } else if (age < 440) {
    pose.opacity *= easeOut(span(age, 260, 420));
  }
}

function addIronBloomBrace(pose, beat, time) {
  const age = time - beat.at;
  const brace = age < 0 ? easeOut(span(age, -beat.windup, -40)) : 1 - easeInOut(span(age, 260, 680));
  pose.scaleX *= 1 + 0.08 * brace;
  pose.scaleY *= 1 - 0.06 * brace;
  pose.glow = Math.max(pose.glow, brace);
}

function hostileTargets(beat) {
  const ids = [...new Set(beat.hits.filter((hit) => hit.targetId !== beat.actorId).map((hit) => hit.targetId))];
  if (ids.length) return ids;
  return beat.targetId && beat.targetId !== beat.actorId ? [beat.targetId] : [];
}

function addSkillEffects(effects, beat, poses, age, { reduced = false } = {}) {
  const skillId = beat.skill?.id;
  if (!skillId || !CUSTOM_SKILLS.has(skillId)) return false;
  const actor = beat.actorId ? poses.get(beat.actorId) : null;
  const targets = beat.hostileTargets || hostileTargets(beat);

  if (skillId === 'ember-burst') {
    targets.forEach((targetId, index) => {
      const target = poses.get(targetId);
      if (!target) return;
      const offset = Math.min(index * 24, 60);
      if (!reduced && age >= -360 - offset && age < 0) {
        const p = span(age, -360 - offset, 0);
        const fall = easeIn(p);
        effects.push({
          id: `${beat.id}-ember-drop-${index}`, type: 'ember-drop', skill: skillId, tone: beat.tone,
          x: target.x - 0.22 * (1 - fall), y: target.y, rise: lerp(2.45, 0.34, fall), progress: p,
        });
      }
      if (age >= 0 && age <= 560) {
        const p = span(age, 0, 560);
        effects.push({
          id: `${beat.id}-ember-ring-${index}`, type: 'ember-ring', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId: targetId, progress: p,
        });
        effects.push({
          id: `${beat.id}-ember-blast-${index}`, type: 'ember-blast', skill: skillId, tone: beat.tone,
          unitId: targetId, progress: p,
        });
      }
    });
    return true;
  }

  if (skillId === 'thornwake') {
    targets.forEach((targetId, index) => {
      if (!poses.get(targetId)) return;
      if (!reduced && age >= -220 && age <= 680) {
        effects.push({
          id: `${beat.id}-thorn-ground-${index}`, type: 'thorn-ground', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId: targetId, progress: span(age, -220, 680),
        });
      }
      if (age >= (reduced ? 0 : -40) && age <= 720) {
        effects.push({
          id: `${beat.id}-thorn-burst-${index}`, type: 'thorn-burst', skill: skillId, tone: beat.tone,
          unitId: targetId, progress: span(age, reduced ? 0 : -40, 720),
        });
      }
    });
    return true;
  }

  if (skillId === 'shield-break') {
    targets.forEach((targetId, index) => {
      if (!poses.get(targetId)) return;
      if (age >= 0 && age <= 860) {
        effects.push({
          id: `${beat.id}-ground-crack-${index}`, type: 'ground-crack', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId: targetId, progress: span(age, 0, 860),
        });
      }
      if (!reduced && age >= 0 && age <= 380) {
        effects.push({
          id: `${beat.id}-slam-wave-${index}`, type: 'slam-wave', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId: targetId, progress: span(age, 0, 380),
        });
      }
      if (age >= 0 && age <= 780) {
        const p = span(age, 0, 780);
        effects.push({
          id: `${beat.id}-shield-l-${index}`, type: 'shield-half', side: -1, skill: skillId, tone: beat.tone,
          unitId: targetId, progress: p,
        });
        effects.push({
          id: `${beat.id}-shield-r-${index}`, type: 'shield-half', side: 1, skill: skillId, tone: beat.tone,
          unitId: targetId, progress: p,
        });
      }
      if (age >= 0 && age <= 260) {
        effects.push({
          id: `${beat.id}-shield-crack-${index}`, type: 'shield-crack', skill: skillId, tone: beat.tone,
          unitId: targetId, progress: span(age, 0, 260),
        });
      }
    });
    return true;
  }

  if (skillId === 'threadsong') {
    targets.forEach((targetId, index) => {
      const target = poses.get(targetId);
      if (!target) return;
      if (!reduced && actor && age >= -180 && age <= 480) {
        effects.push({
          id: `${beat.id}-thread-whip-${index}`, type: 'thread-whip', skill: skillId, tone: beat.tone,
          fromX: actor.x, fromY: actor.y, toX: target.x, toY: target.y, progress: span(age, -180, 480),
        });
      }
      if (age >= 0 && age <= 420) {
        effects.push({
          id: `${beat.id}-thread-knot-${index}`, type: 'thread-knot', skill: skillId, tone: beat.tone,
          unitId: targetId, progress: span(age, 0, 420),
        });
      }
    });
    const sparkTargets = beat.allies?.length ? beat.allies : [];
    sparkTargets.forEach((allyId, index) => {
      const ally = poses.get(allyId);
      if (!ally) return;
      if (!reduced && actor) {
        for (const spark of [0, 1]) {
          const start = 30 + index * 35 + spark * 95;
          const end = start + 360;
          if (age >= start && age <= end) {
            const p = span(age, start, end);
            const curve = (spark === 0 ? 0.55 : 0.34) * Math.sin(p * Math.PI);
            effects.push({
              id: `${beat.id}-mana-spark-${index}-${spark}`, type: 'mana-spark', skill: skillId, tone: beat.tone,
              x: lerp(actor.x, ally.x, easeInOut(p)), y: lerp(actor.y, ally.y, easeInOut(p)),
              rise: 0.48 + curve, progress: p,
            });
          }
        }
      }
      if (age >= (reduced ? 0 : 340) && age <= 820) {
        effects.push({
          id: `${beat.id}-mana-burst-${index}`, type: 'mana-burst', skill: skillId, tone: beat.tone,
          unitId: allyId, progress: span(age, reduced ? 0 : 340, 820),
        });
      }
    });
    return true;
  }

  if (skillId === 'mire-song') {
    targets.forEach((targetId, index) => {
      if (!poses.get(targetId)) return;
      if (age >= (reduced ? 0 : -160) && age <= 900) {
        effects.push({
          id: `${beat.id}-mire-puddle-${index}`, type: 'mire-puddle', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId: targetId, progress: span(age, reduced ? 0 : -160, 900),
        });
      }
      if (!reduced) {
        for (const bubble of [0, 1, 2]) {
          const start = -20 + bubble * 150;
          const end = start + 440;
          if (age >= start && age <= end) {
            effects.push({
              id: `${beat.id}-mire-bubble-${index}-${bubble}`, type: 'mire-bubble', skill: skillId, tone: beat.tone,
              unitId: targetId, slot: bubble, progress: span(age, start, end),
            });
          }
        }
        for (const note of [0, 1, 2]) {
          const start = -40 + note * 140;
          const end = start + 580;
          if (age >= start && age <= end) {
            effects.push({
              id: `${beat.id}-mire-note-${index}-${note}`, type: 'mire-note', skill: skillId, tone: beat.tone,
              unitId: targetId, slot: note, progress: span(age, start, end),
            });
          }
        }
      } else if (age >= 0 && age <= 680) {
        effects.push({
          id: `${beat.id}-mire-note-${index}-0`, type: 'mire-note', skill: skillId, tone: beat.tone,
          unitId: targetId, slot: 1, progress: span(age, 0, 680),
        });
      }
    });
    return true;
  }

  if (skillId === 'shadow-lunge') {
    const primaryId = targets[0];
    const target = primaryId ? poses.get(primaryId) : null;
    if (!reduced && actor && target) {
      const { stepX, stepY } = shadowBehindOffset(beat, actor, target);
      if (age >= -500 && age <= -100) {
        effects.push({
          id: `${beat.id}-smoke-out`, type: 'shadow-smoke', skill: skillId, tone: beat.tone,
          x: actor.x, y: actor.y, progress: span(age, -500, -100),
        });
      }
      if (age >= -210 && age <= 180) {
        effects.push({
          id: `${beat.id}-smoke-behind`, type: 'shadow-smoke', skill: skillId, tone: beat.tone,
          x: target.x + stepX, y: target.y + stepY, progress: span(age, -210, 180),
        });
      }
      if (age >= 220 && age <= 520) {
        effects.push({
          id: `${beat.id}-smoke-return`, type: 'shadow-smoke', skill: skillId, tone: beat.tone,
          x: actor.x, y: actor.y, progress: span(age, 220, 520),
        });
      }
    }
    targets.forEach((targetId, index) => {
      if (!poses.get(targetId)) return;
      if (age >= 0 && age <= 420) {
        effects.push({
          id: `${beat.id}-shadow-slash-${index}`, type: 'shadow-slash', skill: skillId, tone: beat.tone,
          unitId: targetId, angle: Math.atan2(-number(beat.dy), -number(beat.dx) || 0.001), progress: span(age, 0, 420),
        });
      }
    });
    return true;
  }

  if (skillId === 'blood-pact') {
    targets.forEach((targetId, index) => {
      const target = poses.get(targetId);
      if (!target) return;
      if (age >= 0 && age <= 440) {
        effects.push({
          id: `${beat.id}-blood-slash-${index}`, type: 'blood-slash', skill: skillId, tone: beat.tone,
          unitId: targetId, angle: Math.atan2(number(beat.dy), number(beat.dx) || 0.001), progress: span(age, 0, 440),
        });
      }
      if (!reduced && actor) {
        for (const drop of [0, 1, 2, 3]) {
          const start = 100 + drop * 65;
          const end = start + 360;
          if (age >= start && age <= end) {
            const p = span(age, start, end);
            const t = easeInOut(p);
            const perpX = -(actor.y - target.y);
            const perpY = actor.x - target.x;
            const len = Math.max(0.001, Math.hypot(perpX, perpY));
            const bend = ((drop % 2 === 0 ? 1 : -1) * (0.28 + 0.14 * Math.floor(drop / 2))) * Math.sin(p * Math.PI);
            const x = lerp(target.x, actor.x, t) + (perpX / len) * bend;
            const y = lerp(target.y, actor.y, t) + (perpY / len) * bend * 0.6;
            effects.push({
              id: `${beat.id}-blood-drop-${index}-${drop}`, type: 'blood-drop', skill: skillId, tone: beat.tone,
              x, y, fromX: target.x, fromY: target.y, toX: actor.x, toY: actor.y,
              rise: 0.44 + 0.36 * Math.sin(p * Math.PI), progress: p,
            });
          }
        }
      }
    });
    if (actor && age >= (reduced ? 0 : 400) && age <= 840) {
      effects.push({
        id: `${beat.id}-blood-siphon`, type: 'blood-siphon', skill: skillId, layer: 'ground', tone: beat.tone,
        unitId: beat.actorId, progress: span(age, reduced ? 0 : 400, 840),
      });
    }
    return true;
  }

  if (skillId === 'mending-chorus') {
    const team = beat.teamIds?.length ? beat.teamIds : (beat.heals.length ? [...new Set(beat.heals.map((heal) => heal.targetId))] : (beat.actorId ? [beat.actorId] : []));
    team.forEach((allyId, index) => {
      if (!poses.get(allyId)) return;
      if (age >= (reduced ? 0 : -80) && age <= 880) {
        effects.push({
          id: `${beat.id}-mend-ring-${index}`, type: 'mend-ring', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId: allyId, progress: span(age, reduced ? 0 : -80, 880),
        });
      }
      if (!reduced) {
        for (const note of [0, 1, 2]) {
          const start = -20 + note * 130;
          const end = start + 620;
          if (age >= start && age <= end) {
            effects.push({
              id: `${beat.id}-mend-note-${index}-${note}`, type: 'mend-note', skill: skillId, tone: beat.tone,
              unitId: allyId, slot: note, progress: span(age, start, end),
            });
          }
        }
      } else if (age >= 0 && age <= 720) {
        effects.push({
          id: `${beat.id}-mend-note-${index}-0`, type: 'mend-note', skill: skillId, tone: beat.tone,
          unitId: allyId, slot: 1, progress: span(age, 0, 720),
        });
      }
    });
    return true;
  }

  if (skillId === 'iron-bloom') {
    const guarded = [...new Set(beat.guards.length ? beat.guards : (beat.actorId ? [beat.actorId] : []))];
    guarded.forEach((unitId, index) => {
      if (!poses.get(unitId)) return;
      if (age >= (reduced ? 0 : -180) && age <= 920) {
        effects.push({
          id: `${beat.id}-iron-base-${index}`, type: 'iron-base', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId, progress: span(age, reduced ? 0 : -180, 920),
        });
        const petals = reduced ? [0, 2, 4] : [0, 1, 2, 3, 4, 5];
        for (const petal of petals) {
          effects.push({
            id: `${beat.id}-iron-petal-${index}-${petal}`, type: 'iron-petal', skill: skillId, tone: beat.tone,
            unitId, slot: petal, progress: span(age, reduced ? 0 : -180, 920),
          });
        }
      }
      if (!reduced && age >= 180 && age <= 540) {
        effects.push({
          id: `${beat.id}-iron-glint-${index}`, type: 'iron-glint', skill: skillId, tone: beat.tone,
          unitId, progress: span(age, 180, 540),
        });
      }
    });
    return true;
  }

  if (skillId === 'frost-bind') {
    targets.forEach((targetId, index) => {
      if (!poses.get(targetId)) return;
      if (age >= (reduced ? 0 : -160) && age <= 920) {
        effects.push({
          id: `${beat.id}-frost-ground-${index}`, type: 'frost-ground', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId: targetId, progress: span(age, reduced ? 0 : -160, 920),
        });
      }
      if (age >= (reduced ? 0 : -40) && age <= 920) {
        effects.push({
          id: `${beat.id}-frost-back-${index}`, type: 'frost-crystals-back', skill: skillId, layer: 'ground', tone: beat.tone,
          unitId: targetId, progress: span(age, reduced ? 0 : -40, 920),
        });
        effects.push({
          id: `${beat.id}-frost-front-${index}`, type: 'frost-crystals-front', skill: skillId, tone: beat.tone,
          unitId: targetId, progress: span(age, reduced ? 0 : -40, 920),
        });
      }
      if (!reduced) {
        for (const flake of [0, 1]) {
          const start = 20 + flake * 160;
          const end = start + 540;
          if (age >= start && age <= end) {
            effects.push({
              id: `${beat.id}-frost-spark-${index}-${flake}`, type: 'frost-spark', skill: skillId, tone: beat.tone,
              unitId: targetId, slot: flake, progress: span(age, start, end),
            });
          }
        }
      }
    });
    return true;
  }

  return false;
}

function addHit(pose, beat, hit, time) {
  const age = time - beat.at;
  if (age < 0 || age > IMPACT_MS) return;
  if (beat.kind === 'tick') {
    pose.flash = Math.max(pose.flash, 0.45 * (1 - span(age, 0, 180)));
    pose.scaleX *= 1 - 0.05 * Math.sin(span(age, 0, 200) * Math.PI);
    return;
  }
  const hold = hit.critical || beat.skill ? 110 : 65;
  const push = age < hold ? 1 : 1 - backOut(span(age, hold, IMPACT_MS));
  const force = hit.critical || beat.tone === 'heavy' ? 0.3 : 0.17;
  const alongX = beat.targetId === hit.targetId ? number(beat.dx) : 0;
  const alongY = beat.targetId === hit.targetId ? number(beat.dy) : 0;
  pose.dx += alongX * force * push;
  pose.dy += alongY * force * push;
  pose.scaleX *= 1 + 0.12 * push; pose.scaleY *= 1 - 0.12 * push;
  pose.turn += (alongX < 0 ? -1 : 1) * 7 * push;
  pose.flash = Math.max(pose.flash, age < hold ? 1 : 1 - span(age, hold, hold + 90));
}

const FRAMES = 8;
/** The frame of the attack drawing that shows the blow landing or the shot leaving. */
const BLOW = 0.55;

/** Which drawing of the figure fits this moment: standing, walking, or mid-blow. */
function applyIdleOrWalk(pose, track, walking, time) {
  if (walking) {
    pose.move = 'walk';
    pose.frame = Math.floor((walking % 1) * FRAMES);
    return;
  }
  pose.move = 'idle';
  pose.frame = Math.floor(time / 170 + track.seed) % FRAMES;
}

function drawBlow(pose, beat, time) {
  const landing = beat.at - number(beat.flight);
  const start = landing - Math.max(200, number(beat.windup));
  const end = landing + (beat.skill ? 460 : 380);
  if (time < start || time >= end) return;
  let done;
  if (time < landing) {
    done = BLOW * span(time, start, landing);
  } else if (beat.skill && time < landing + 90) {
    // Brief impact hold on frame 4 so the skill pose and SVG effect peak together.
    done = BLOW;
  } else {
    const resume = beat.skill ? landing + 90 : landing;
    done = BLOW + (1 - BLOW) * span(time, resume, end);
  }
  pose.move = beat.skill ? 'skill' : 'attack';
  pose.frame = Math.min(FRAMES - 1, Math.floor(done * FRAMES));
}

/** Idle life: each figure breathes on its own phase, faster when hurt. */
function addBreath(pose, track, time, hpRatio) {
  const pace = hpRatio < 0.35 ? 620 : 1050;
  const amp = hpRatio < 0.35 ? 0.03 : 0.022;
  const wave = Math.sin((time / pace) * Math.PI + track.seed);
  pose.scaleY *= 1 + amp * wave;
  pose.scaleX *= 1 - amp * 0.55 * wave;
}

function addSkillReactions(beat, poses, age) {
  const skillId = beat.skill?.id;
  if (!skillId || age < 0) return;
  const targets = beat.hostileTargets || [];
  if (skillId === 'frost-bind' && age < 680) {
    const fade = 1 - span(age, 180, 680);
    const shiver = Math.sin(age * 0.09) * 0.028 * fade;
    for (let i = 0; i < targets.length; i += 1) {
      const target = poses.get(targets[i]);
      if (target && !target.dead) {
        target.dx += shiver;
        target.scaleY *= 1 - 0.04 * fade;
      }
    }
  } else if (skillId === 'mire-song' && age < 680) {
    const fade = 1 - span(age, 180, 680);
    const wobble = Math.sin(age * 0.028) * 5.5 * fade;
    for (let i = 0; i < targets.length; i += 1) {
      const target = poses.get(targets[i]);
      if (target && !target.dead) {
        target.turn += wobble;
        target.scaleY *= 1 - 0.035 * fade;
      }
    }
  } else if (skillId === 'mending-chorus' && age < 660) {
    const lift = Math.sin(span(age, 0, 660) * Math.PI);
    const healed = beat.teamIds?.length ? beat.teamIds : beat.heals.map((h) => h.targetId);
    for (let i = 0; i < healed.length; i += 1) {
      const ally = poses.get(healed[i]);
      if (ally && !ally.dead) {
        ally.lift += 0.1 * lift;
        ally.glow = Math.max(ally.glow, 0.85 * lift);
      }
    }
  } else if (skillId === 'threadsong' && age >= 180 && age < 660) {
    const pulse = Math.sin(span(age, 180, 660) * Math.PI);
    for (let i = 0; i < (beat.allies?.length || 0); i += 1) {
      const ally = poses.get(beat.allies[i]);
      if (ally && !ally.dead) {
        ally.lift += 0.07 * pulse;
        ally.glow = Math.max(ally.glow, 0.75 * pulse);
      }
    }
  } else if (skillId === 'blood-pact' && age >= 240 && age < 640) {
    const actor = beat.actorId ? poses.get(beat.actorId) : null;
    if (actor && !actor.dead) {
      const pulse = Math.sin(span(age, 240, 640) * Math.PI);
      actor.scaleY *= 1 + 0.06 * pulse;
      actor.glow = Math.max(actor.glow, 0.85 * pulse);
    }
  }
}

function addDeath(pose, track, time) {
  const age = time - track.deathAt;
  if (track.mortal) {
    pose.flash = Math.max(pose.flash, 1 - span(age, 60, 260));
    pose.torn = easeInOut(span(age, 380, 1500));
    pose.opacity = 1 - span(age, 1350, TEAR_MS);
    pose.turn += 5 * Math.sin(span(age, 0, 380) * Math.PI * 3) * (1 - span(age, 0, 380));
    return;
  }
  const fall = easeIn(span(age, 90, 420));
  const bounce = age > 420 ? Math.sin(span(age, 420, 600) * Math.PI) * 5 : 0;
  pose.turn += (track.deathFrom < 0 ? -1 : 1) * (84 * fall - bounce);
  pose.opacity = track.team === 'enemies' ? 1 - span(age, 470, FALL_MS) : 1 - 0.45 * span(age, 420, FALL_MS);
}

export function hpAt(plan, unitId, time) {
  let hp = number(plan.tracks.get(unitId)?.base.hp);
  for (const state of plan.states) {
    if (state.at > time) break;
    const update = state.updates.find((candidate) => String(candidate.id) === unitId);
    if (update) hp = number(update.hp);
  }
  return hp;
}

/** The fighters' full committed state at a moment, for bars and rosters. */
export function unitsAt(plan, time) {
  const complete = time >= plan.durationMs;
  const latest = new Map();
  for (const state of plan.states) {
    if (state.at > time) break;
    for (const update of state.updates) latest.set(String(update.id), update);
  }
  return plan.trackList.map((track) => {
    const final = complete ? plan.replay.finalCombatants?.find((unit) => String(unit.id) === track.id) : null;
    return { ...track.base, ...(latest.get(track.id) || {}), ...(final || {}), equipment: track.base.equipment };
  });
}

/** Index of the last committed state change; the HUD only re-renders when it moves. */
export function stateIndexAt(plan, time) {
  let index = 0;
  while (index < plan.states.length && plan.states[index].at <= time) index += 1;
  return index;
}

/** One complete picture of the fight at `time` milliseconds. */
export function sampleBattle(plan, time, { reduced = false } = {}) {
  const beats = activeBeats(plan, time);
  const poses = new Map();
  const complete = time >= plan.durationMs;
  const tail = time - plan.durationMs;
  const trackList = plan.trackList;

  for (let i = 0; i < trackList.length; i += 1) {
    const track = trackList[i];
    const position = positionAt(track, time, { reduced });
    const dead = track.deathAt !== null && time >= track.deathAt;
    const pose = {
      dx: 0, dy: 0, lift: 0, scaleX: 1, scaleY: 1, turn: 0, flash: 0, opacity: 1, glow: 0, torn: 0,
      x: position.x, y: position.y, walking: position.walking,
      facing: facingAt(track, time), dead, move: 'idle', frame: 0, graveIn: 0,
    };
    if (!reduced && !dead) {
      applyIdleOrWalk(pose, track, position.walking, time);
      addBreath(pose, track, time, hpRatioAt(track, time));
      if (position.walking) {
        pose.lift += 0.09 * Math.abs(Math.sin(position.walking * Math.PI * 2));
        pose.turn += 3 * Math.sin(position.walking * Math.PI * 2);
      }
    }
    if (dead) {
      if (reduced) pose.opacity = track.team === 'enemies' || track.mortal ? 0 : 0.45;
      else addDeath(pose, track, time);
      pose.graveIn = track.mortal ? (reduced ? 1 : span(time - track.deathAt, 1300, TEAR_MS)) : 0;
    } else if (complete && !reduced && ((plan.outcome === 'victory' && track.team === 'players') || (plan.outcome === 'defeat' && track.team === 'enemies'))) {
      const hop = span(tail, 350, 1450);
      pose.lift += 0.22 * Math.abs(Math.sin(hop * Math.PI * 2)) * (1 - hop * 0.4);
    }
    poses.set(track.id, pose);
  }

  const effects = [];
  let shake = 0;
  let announce = null;
  for (let b = 0; b < beats.length; b += 1) {
    const beat = beats[b];
    const age = time - beat.at;
    const skillId = beat.skill?.id || '';
    const customSkill = Boolean(skillId && CUSTOM_SKILLS.has(skillId));
    const actor = beat.actorId ? poses.get(beat.actorId) : null;
    if (actor && !actor.dead) {
      if (!reduced && beat.kind !== 'tick') drawBlow(actor, beat, time);
      if (reduced) actor.glow = Math.max(actor.glow, beat.kind === 'tick' ? 0 : 0.6);
      else if (skillId === 'shadow-lunge') addShadowLunge(actor, beat, poses.get(beat.hostileTargets?.[0] || beat.targetId), time);
      else if (skillId === 'shield-break') addShieldBreakSlam(actor, beat, time);
      else if (skillId === 'iron-bloom') addIronBloomBrace(actor, beat, time);
      else if (skillId === 'blood-pact' && beat.kind === 'strike') { addStrike(actor, beat, time); actor.glow = Math.max(actor.glow, 1 - Math.abs(span(age, -beat.windup, 260) * 2 - 1)); }
      else if (customSkill) addCast(actor, beat, time);
      else if (beat.kind === 'strike') addStrike(actor, beat, time);
      else if (beat.kind === 'shoot') addShot(actor, beat, time);
      if (!reduced && !customSkill && (beat.skill || beat.kind === 'support') && beat.kind !== 'strike') addCast(actor, beat, time);
      else if (!reduced && !customSkill && beat.skill) actor.glow = Math.max(actor.glow, 1 - Math.abs(span(age, -beat.windup, 260) * 2 - 1));
    }
    if (beat.skill && age >= -beat.windup + 120) announce = { id: beat.id, actorId: beat.actorId, name: beat.skill.name, tone: beat.tone, progress: span(age, -beat.windup + 120, 1000) };
    if (beat.flight && age >= -beat.flight && age < 0 && !reduced) {
      const ratio = span(age, -beat.flight, 0);
      const from = poses.get(beat.actorId); const to = poses.get(beat.targetId);
      if (from && to) {
        const arc = ['arrow', 'knife', 'glob', 'spore'].includes(beat.style) && beat.kind === 'shoot' ? 0.34 : 0.1;
        effects.push({
          id: `${beat.id}-shot`, type: 'shot', look: beat.kind === 'support' ? 'mote' : beat.style, tone: beat.tone,
          x: lerp(from.x, to.x, ratio), y: lerp(from.y, to.y, ratio), rise: 0.62 + arc * Math.sin(ratio * Math.PI),
          fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, slope: arc * Math.PI * Math.cos(ratio * Math.PI), progress: ratio,
        });
      }
    }
    const handledSkill = addSkillEffects(effects, beat, poses, age, { reduced });
    if (beat.skill && !handledSkill && !reduced && age < 260) effects.push({ id: `${beat.id}-ring`, type: 'ring', tone: beat.tone, unitId: beat.actorId, progress: span(age, -beat.windup, 260) });
    if (age < 0) continue;
    if (!reduced && handledSkill) addSkillReactions(beat, poses, age);
    for (let index = 0; index < beat.hits.length; index += 1) {
      const hit = beat.hits[index];
      const target = poses.get(hit.targetId);
      if (!target) continue;
      if (!reduced) addHit(target, beat, hit, time);
      if (!handledSkill && age <= IMPACT_MS && beat.kind !== 'tick') effects.push({
        id: `${beat.id}-hit-${index}`, type: 'impact', look: beat.kind === 'shoot' ? 'burst' : beat.style, tone: beat.tone,
        unitId: hit.targetId, critical: hit.critical, angle: Math.atan2(number(beat.dy), number(beat.dx) || 0.001), progress: span(age, 0, IMPACT_MS),
      });
    }
    if (!handledSkill) {
      for (let index = 0; index < beat.heals.length; index += 1) if (age <= 800) effects.push({ id: `${beat.id}-heal-${index}`, type: 'heal', unitId: beat.heals[index].targetId, progress: span(age, 0, 800) });
      for (let index = 0; index < beat.guards.length; index += 1) if (age <= 800) effects.push({ id: `${beat.id}-guard-${index}`, type: 'guard', unitId: beat.guards[index], progress: span(age, 0, 800) });
    }
    if (!reduced && beat.hits.length && beat.kind !== 'tick' && (beat.critical || beat.tone === 'heavy' || skillId === 'ember-burst' || beat.style === 'smash' || beat.fatal) && age < 260) {
      shake = Math.max(shake, (beat.fatal || skillId === 'shield-break' ? 1 : 0.72) * (1 - age / 260));
    }
  }

  const numbers = [];
  for (let i = 0; i < plan.numbers.length; i += 1) {
    const entry = plan.numbers[i];
    if (time >= entry.at && time < entry.at + NUMBER_MS) {
      numbers.push({ ...entry, progress: span(time, entry.at, entry.at + NUMBER_MS) });
    }
  }
  let fallen = null;
  for (let i = 0; i < plan.mortalTracks.length; i += 1) {
    const track = plan.mortalTracks[i];
    if (track.deathAt !== null && time >= track.deathAt && time < Math.min(plan.totalMs, track.deathAt + TEAR_MS + 500)) {
      if (!fallen || track.deathAt > fallen.deathAt) fallen = track;
    }
  }
  return {
    poses, effects, numbers, announce, complete,
    shakeX: shake ? Math.sin(time / 11) * shake * 7 : 0,
    shakeY: shake ? Math.cos(time / 13) * shake * 5 : 0,
    fallen: fallen ? { id: fallen.id, name: fallen.base.displayName || fallen.base.name, progress: span(time, fallen.deathAt, fallen.deathAt + TEAR_MS + 500) } : null,
    camera: cameraAt(plan, time, { reduced }),
  };
}

/** One plain sentence for the caption and for screen readers. */
export function describeMoment(plan, time) {
  const name = (id) => plan.tracks.get(id)?.base.displayName || plan.tracks.get(id)?.base.name || 'Someone';
  let latest = null;
  for (const beat of plan.beats) if (beat.at <= time && (!latest || beat.at >= latest.at)) latest = beat;
  if (!latest) return 'Moving in';
  const death = [...plan.tracks.values()].find((track) => track.deathAt === latest.at);
  if (death) return death.mortal ? `${name(death.id)} is dead` : `${name(death.id)} is down`;
  const damage = latest.hits.reduce((sum, hit) => sum + hit.amount, 0);
  const healing = latest.heals.reduce((sum, heal) => sum + heal.amount, 0);
  if (latest.kind === 'tick') return latest.hits[0] ? `${name(latest.hits[0].targetId)} −${damage} HP` : 'The fight goes on';
  if (healing && !damage) {
    const healed = [...new Set(latest.heals.map((heal) => (heal.targetId === latest.actorId ? 'themself' : name(heal.targetId))))];
    return `${name(latest.actorId)} healed ${healed.join(' and ')} +${healing} HP`;
  }
  if (latest.skill) return `${name(latest.actorId)} used ${latest.skill.name}${damage ? ` −${damage} HP` : ''}${healing ? ` +${healing} HP` : ''}`;
  return damage ? `${name(latest.actorId)} hit ${name(latest.targetId)} −${damage} HP` : `${name(latest.actorId)} held back`;
}
