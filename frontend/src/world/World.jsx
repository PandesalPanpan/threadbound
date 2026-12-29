import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Figure } from '../screens/ui.jsx';
import { Neighbours, StreetCount, StreetSheets } from './Neighbours.jsx';
import { RaidGiant } from './Raid.jsx';
import { LAND, landFor, runTime, standingSpots } from './places.js';
import { Building, FarHills, Ground } from './scenery.jsx';
import { street } from './street.js';
import './world.css';

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** Where the Hero stood when a screen opened, so coming back finds them at that door. */
const lastSpot = new Map();

/**
 * The Area as one street: Dungeon gates on the left, Town in the middle, the
 * hunting field on the right. Everything is already on the phone, so a tap
 * answers at once. The street scrolls natively, and the Hero runs with one
 * transform, so neither costs the page any layout.
 */
export function World({ area, areaName, hero, people, wildlife, gates, raid = null, hot = {}, onOpen, onTalk }) {
  const spots = landFor({ gates, people });
  const standing = useMemo(() => standingSpots(landFor({ people })), [people]);
  const [meeting, setMeeting] = useState(null);
  const start = lastSpot.get(area) ?? spots.find((spot) => spot.kind === 'quests').x;
  const scroller = useRef(null);
  const [at, setAt] = useState({ x: start, ms: 0, left: false });
  const timer = useRef(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const box = scroller.current;
    box.scrollLeft = start - box.clientWidth / 2;
    setAt({ x: start, ms: 0, left: false });
    street.walk(area, start);
  }, [area]);

  const run = useCallback((x, then) => {
    const box = scroller.current;
    const ms = calm() ? 0 : runTime(at.x, x);
    lastSpot.set(area, x);
    street.walk(area, x);
    setAt({ x, ms, left: x < at.x });
    box.scrollTo({ left: x - box.clientWidth / 2, behavior: ms ? 'smooth' : 'auto' });
    window.clearTimeout(timer.current);
    if (then) timer.current = window.setTimeout(then, ms);
  }, [area, at.x]);

  const walk = (event) => { if (event.target.closest('button')) return; run(event.nativeEvent.clientX - event.currentTarget.getBoundingClientRect().left); };
  return <><section className="world" data-area={area} data-testid="world" aria-label={areaName}>
    <div className="world__scroll" ref={scroller}>
      <FarHills area={area} />
      <div className="world__land" style={{ width: LAND.width }} onClick={walk}>
        <Ground area={area} width={LAND.width} height={LAND.height} />
        {raid ? <RaidGiant raid={raid} onOpen={(spot) => run(spot.x, () => onOpen(spot))} /> : null}
        {spots.map((spot) => <button type="button" key={spot.id} className={`world__spot is-${spot.kind}${hot[spot.id] ? ' is-hot' : ''}`} style={{ left: spot.x, bottom: spot.up }} data-testid={`world-${spot.id}`} aria-label={spot.npc ? `Talk to ${spot.name}` : `Go to ${spot.name}`} onClick={() => run(spot.x + (spot.npc ? (at.x < spot.x ? -46 : 46) : 0), () => (spot.npc ? onTalk(spot.npc) : onOpen(spot)))}>
          {spot.npc ? <Figure entity={spot.npc} size={92} flip={at.x < spot.x} /> : spot.kind === 'field' ? <span className="world__beasts">{wildlife.slice(0, 4).map((beast, index) => <Figure key={beast.id} entity={beast} side="foe" size={[96, 82, 90, 78][index]} />)}</span> : <Building kind={spot.kind} />}
          <b className="world__sign">{spot.sign}{hot[spot.id] ? <i aria-hidden="true">!</i> : null}</b>
        </button>)}
        <Neighbours area={area} spots={standing} mine={at.x} onMeet={setMeeting} />
        <span className={`world__hero${at.left ? ' is-left' : ''}`} style={{ transform: `translateX(${at.x}px)`, transitionDuration: `${at.ms}ms` }} aria-hidden="true"><span key={at.x} className={at.ms ? 'is-running' : ''} style={{ animationDuration: `${at.ms}ms` }}><Figure entity={hero} size={104} /></span><b>You</b>{hero?.title ? <small>{hero.title}</small> : null}</span>
      </div>
    </div>
    <StreetCount area={area} onOpen={setMeeting} />
  </section>
    <StreetSheets area={area} open={meeting} onOpen={setMeeting} />
  </>;
}

/** A still strip of an Area for the map. */
export function AreaStrip({ area }) {
  return <span className="world world--strip" data-area={area} aria-hidden="true"><FarHills area={area} /><Ground area={area} width={LAND.width} height={LAND.height} /></span>;
}
