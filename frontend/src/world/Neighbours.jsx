import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { usePlay } from '../screens/playContext.js';
import { SLOTS, SLOT_LABELS } from '../screens/presentation.js';
import { Button, Figure, ItemArt, Sheet } from '../screens/ui.jsx';
import { Walker } from './Walker.jsx';
import { Acting } from './Acting.jsx';
import { AskForDuel } from './Duels.jsx';
import { placeNeighbours } from './places.js';
import { getNeighbour, street, useStreet } from './street.js';

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const MOST_IN_PARTY = 4;

/** Everyone else in this Area, the player's party first. */
function useOthers(area) {
  const { shell } = usePlay();
  const here = useStreet();
  const party = shell.dashboard?.party;
  return useMemo(() => {
    if (here.area !== area) return { people: [], count: 0, mates: new Set() };
    const mates = new Set((party?.members || []).map((member) => member.playerId));
    return { people: [...here.people].sort((left, right) => mates.has(right.id) - mates.has(left.id)), count: here.count, mates };
  }, [here, area, party]);
}

const Neighbour = memo(function Neighbour({ person, mate, x, ms, left, step, onMeet }) {
  return <button type="button" className={`world__other${mate ? ' is-mate' : ''}${left ? ' is-left' : ''}`} style={{ transform: `translateX(${x}px)`, transitionDuration: `${ms}ms` }} data-testid={`neighbour-${person.id}`} aria-label={`${person.name}, ${person.title ? `${person.title}, ` : ''}level ${person.level}`} onClick={() => onMeet(person)}>
    <Acting id={person.id} x={x}><span className={ms ? `is-running step-${step % 2}` : ''}><Walker key={step} entity={person} size={84} ms={ms} rest={null} /></span></Acting><b>{person.name}</b>{person.title ? <small>{person.title}</small> : null}
  </button>;
});

/** Listens for the others by itself, so somebody walking never draws the street again. */
export const Neighbours = memo(function Neighbours({ area, spots, mine, onMeet }) {
  const { people, mates } = useOthers(area);
  const before = useRef(new Map());
  const placed = useMemo(() => placeNeighbours(people, { spots, mine, before: before.current }), [people, spots, mine]);
  useEffect(() => { before.current = placed; }, [placed]);
  const still = calm();
  return people.filter((person) => placed.has(person.id)).map((person) => {
    const { x, ms, left, step } = placed.get(person.id);
    return <Neighbour key={person.id} person={person} mate={mates.has(person.id)} x={x} ms={still ? 0 : ms} left={left} step={step} onMeet={onMeet} />;
  });
});

/** How many are here, also those who stand further along or did not fit. */
export const StreetCount = memo(function StreetCount({ area, onOpen }) {
  const { count } = useOthers(area);
  const mark = useRef(null);
  // A street that is scrolled away has nothing to draw.
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => street.look(entry.isIntersecting));
    watcher.observe(mark.current.parentElement);
    return () => { watcher.disconnect(); street.look(true); };
  }, []);
  return <span className="world__count" ref={mark}>{count ? <button type="button" onClick={() => onOpen('all')} data-testid="street-count">{count} other{count === 1 ? '' : 's'} here</button> : null}</span>;
});

export function StreetSheets({ area, open, onOpen, onWave }) {
  const close = () => onOpen(null);
  const person = open && open !== 'all' ? open : null;
  return <>
    <Sheet open={open === 'all'} title="Heroes here" onClose={close} testId="street-list">{open === 'all' ? <EveryoneHere area={area} onOpen={onOpen} /> : null}</Sheet>
    <Sheet open={Boolean(person)} title={person?.name || ''} onClose={close} testId="neighbour-sheet">{person ? <Meeting key={person.id} person={person} onWave={onWave} /> : null}</Sheet>
  </>;
}

function EveryoneHere({ area, onOpen }) {
  const { people, count, mates } = useOthers(area);
  return <><ul className="play-list">{people.map((person) => <li key={person.id}><button type="button" className="play-row" onClick={() => onOpen(person)}><Figure entity={person} size={56} base={false} /><span><strong>{person.name}</strong><small>{person.title ? `${person.title}, level` : 'Level'} {person.level}{mates.has(person.id) ? ', in your party' : ''}</small></span></button></li>)}</ul>
    {count > people.length ? <p className="play-muted">And {count - people.length} more.</p> : null}{count ? null : <p className="play-muted">Everyone has moved on.</p>}</>;
}

function Meeting({ person, onWave }) {
  const { shell } = usePlay();
  const [met, setMet] = useState(null);
  const [gone, setGone] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let closed = false;
    getNeighbour(person.id).then(({ player }) => { if (!closed) setMet(player); }, (error) => { if (!closed) setGone(error.message); });
    return () => { closed = true; };
  }, [person.id]);
  const party = shell.dashboard.party;
  const mate = party?.members?.some((member) => member.playerId === person.id);
  const room = party?.status === 'forming' && party.members.length < MOST_IN_PARTY;
  const copy = async () => { try { await navigator.clipboard.writeText(party.joinCode); setCopied(true); } catch { setCopied(false); } };
  const worn = SLOTS.map((slot) => met?.equipment.find((item) => item.slot === slot)).filter(Boolean);
  return <>
    <div className="neighbour-hero"><Figure entity={met || person} size={132} move="idle" /><div>{(met || person).title ? <p className="hero-title" data-testid="neighbour-title">{(met || person).title}</p> : null}<h3>Level {met?.level ?? person.level}</h3>{mate ? <p>In your party</p> : null}</div></div>
    <Button wide onClick={() => onWave(person)} testId="neighbour-wave">Wave</Button>
    <ul className="play-list neighbour-gear" aria-label="What they wear" aria-busy={!met && !gone}>{worn.map((item) => <li key={item.slot} data-testid={`neighbour-${item.slot}`}><ItemArt item={item} size={48} /><div><strong>{item.name}</strong><small>{SLOT_LABELS[item.slot]}</small></div></li>)}
      {gone || (met && !worn.length) ? <li><p className="play-muted">{gone || 'No Equipment yet.'}</p></li> : null}</ul>
    <div className="neighbour-party"><AskForDuel player={{ id: person.id, name: person.name, level: met?.level ?? person.level, visualAssetId: person.visualAssetId }} wide /><small>Your team against theirs. Nobody loses HP or Gold.</small></div>
    {mate ? null : party ? room ? <div className="neighbour-party"><p>Party code <b>{party.joinCode}</b></p><Button tone="primary" wide onClick={copy} testId="neighbour-copy-code">{copied ? 'Copied. Send it in chat' : 'Copy party code'}</Button></div> : null
      : <div className="neighbour-party"><p>Play together: create a party, then send them the code.</p><Button tone="primary" wide disabled={shell.busy} onClick={() => shell.request('create party', '/api/party/create', { method: 'POST' })} testId="neighbour-create-party">Create a party</Button></div>}
  </>;
}
