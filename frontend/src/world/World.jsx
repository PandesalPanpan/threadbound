import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Figure } from '../screens/ui.jsx';
import { Walker } from './Walker.jsx';
import { Acting, StreetBar } from './Acting.jsx';
import { Neighbours, StreetCount, StreetSheets } from './Neighbours.jsx';
import { RaidGiant } from './Raid.jsx';
import { LAND, landFor, placeBeside, runTime, standBy, standingSpots } from './places.js';
import { Building, FarHills, Ground, areaPictures } from './scenery.jsx';
import { scene } from './scenes.js';
import { acts, street } from './street.js';
import './world.css';

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** Where the Hero stood when a screen opened, so coming back finds them at that door, also from the Codex, which is a page of its own. */
const KEPT = 'threadbound.street';
const lastSpot = new Map((() => { try { return JSON.parse(sessionStorage.getItem(KEPT)) || []; } catch { return []; } })());
const keepSpot = (area, x) => {
  lastSpot.set(area, x);
  try { sessionStorage.setItem(KEPT, JSON.stringify([...lastSpot])); } catch { /* Then a reload starts at the Quest board. */ }
};

/** The Dungeons and the hunting field are at the two ends. Each has a button while it is out of sight. */
const Ways = memo(function Ways({ scroller, gates, onDungeons, onHunt }) {
  const [near, setNear] = useState({});
  useEffect(() => {
    const watcher = new IntersectionObserver((entries) => setNear((known) => entries.reduce((next, { target, isIntersecting }) => ({ ...next, [target.dataset.end]: isIntersecting }), known)), { root: scroller.current, threshold: 0.6 });
    scroller.current.querySelectorAll('[data-end]').forEach((end) => watcher.observe(end));
    return () => watcher.disconnect();
  }, [scroller, gates]);
  return <div className="world__ways">
    {gates ? <button type="button" hidden={near.gate !== false} onClick={onDungeons} data-testid="way-dungeons">‹ Dungeons</button> : null}
    <button type="button" hidden={near.field !== false} onClick={onHunt} data-testid="way-hunt">Hunt ›</button>
  </div>;
});

/**
 * The Area as one street: Dungeon gates on the left, Town in the middle, the
 * hunting field on the right. Everything is already on the phone, so a tap
 * answers at once. The street scrolls natively, and the Hero runs with one
 * transform, so neither costs the page any layout. Chat arriving behind it draws nothing here.
 */
export const World = memo(function World({ area, known = true, areaName, hero, people, wildlife, gates, raid = null, hotQuests = false, hotHeal = false, onOpen, onTalk }) {
  const hot = { quests: hotQuests, heal: hotHeal };
  const spots = landFor({ gates, people });
  // Until the server has said which Area this is, no Area's pictures are fetched.
  const pictures = useMemo(() => (known ? areaPictures(area) : undefined), [area, known]);
  const standing = useMemo(() => standingSpots(landFor({ people })), [people]);
  const [meeting, setMeeting] = useState(null);
  const start = lastSpot.get(area) ?? spots.find((spot) => spot.kind === 'quests').x;
  const scroller = useRef(null);
  const [at, setAt] = useState({ x: start, ms: 0, left: false });
  const timer = useRef(null);
  const stands = useRef(start);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const box = scroller.current;
    box.scrollLeft = start - box.clientWidth / 2;
    setAt({ x: start, ms: 0, left: false });
    stands.current = start;
    street.walk(area, start);
    acts.watch(() => [box.scrollLeft, box.clientWidth]);
  }, [area]);

  const run = useCallback((x, then) => {
    const box = scroller.current;
    const ms = calm() ? 0 : runTime(at.x, x);
    stands.current = x;
    keepSpot(area, x);
    street.walk(area, x);
    setAt({ x, ms, left: x < at.x });
    box.scrollTo({ left: x - box.clientWidth / 2, behavior: ms ? 'smooth' : 'auto' });
    window.clearTimeout(timer.current);
    if (then) timer.current = window.setTimeout(then, ms);
  }, [area, at.x]);

  /** Whoever scrolled along the street comes back to their own Hero to see what it does. */
  const home = useCallback(() => {
    const box = scroller.current;
    const x = stands.current - box.scrollLeft;
    if (x < 40 || x > box.clientWidth - 40) box.scrollTo({ left: stands.current - box.clientWidth / 2, behavior: calm() ? 'auto' : 'smooth' });
  }, []);
  const visit = (spot) => run(standBy(spot, at.x), () => (spot.npc ? onTalk(spot.npc) : onOpen(spot)));
  const waveAt = (person) => {
    const x = acts.where(person.id);
    setMeeting(null);
    if (x === null) home(); else run(placeBeside(x, at.x));
    acts.emote(hero.id, 'wave');
    street.emote('wave', person.id);
  };
  const doors = spots.filter((spot) => spot.kind === 'gate');
  const walk = (event) => { if (event.target.closest('button')) return; run(event.nativeEvent.clientX - event.currentTarget.getBoundingClientRect().left); };
  return <><section className="world" data-area={area} style={pictures} data-testid="world" aria-label={areaName}>
    <div className="world__scroll" ref={scroller}>
      <FarHills />
      <div className="world__land" style={{ width: LAND.width }} onClick={walk}>
        <Ground area={area} />
        {raid ? <RaidGiant raid={raid} onOpen={(spot) => run(spot.x, () => onOpen(spot))} /> : null}
        {spots.map((spot) => <button type="button" key={spot.id} className={`world__spot is-${spot.kind}${hot[spot.id] ? ' is-hot' : ''}`} style={{ left: spot.x, bottom: spot.up }} data-testid={`world-${spot.id}`} aria-label={spot.npc ? `Talk to ${spot.name}` : `Go to ${spot.name}`} data-end={spot.kind === 'field' ? 'field' : spot === doors.at(-1) ? 'gate' : undefined} onClick={() => visit(spot)}>
          {spot.npc ? <Figure entity={spot.npc} size={92} move="idle" flip={at.x < spot.x} /> : spot.kind === 'field' ? <span className="world__beasts">{wildlife.slice(0, 4).map((beast, index) => <Figure key={beast.id} entity={beast} side="foe" size={[96, 82, 90, 78][index]} move="idle" />)}</span> : <Building kind={spot.kind} />}
          <b className="world__sign">{spot.sign}{hot[spot.id] ? <i aria-hidden="true">!</i> : null}</b>
        </button>)}
        <Neighbours area={area} spots={standing} mine={at.x} onMeet={setMeeting} />
        <span className={`world__hero${at.left ? ' is-left' : ''}`} style={{ transform: `translateX(${at.x}px)`, transitionDuration: `${at.ms}ms` }} aria-hidden="true"><Acting id={hero.id} x={at.x} mine><span key={at.x} className={at.ms ? 'is-running' : ''} style={{ animationDuration: `${at.ms}ms` }}><Walker entity={hero} size={104} ms={at.ms} /></span></Acting><b>You</b>{hero?.title ? <small>{hero.title}</small> : null}</span>
      </div>
    </div>
    <StreetCount area={area} onOpen={setMeeting} />
    <Ways scroller={scroller} gates={doors.length} onDungeons={() => run(doors.reduce((sum, { x }) => sum + x, 0) / doors.length)} onHunt={() => visit(spots.find((spot) => spot.kind === 'field'))} />
  </section>
    <StreetBar id={hero.id} onAct={home} />
    <StreetSheets area={area} open={meeting} onOpen={setMeeting} onWave={waveAt} />
  </>;
});

/** A still strip of an Area for the map. */
export function AreaStrip({ area }) {
  return <span className="world world--strip" data-area={area} style={{ backgroundImage: `url(${scene(`strip-${area}`) || scene('strip-1')})` }} aria-hidden="true" />;
}
