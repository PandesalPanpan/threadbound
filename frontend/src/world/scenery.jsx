/**
 * The places of each Area, as pictures modelled in Blender. An Area is three
 * layers: its distance, its street and one sheet with all its buildings, which
 * share their shapes everywhere and take the Area's own colours.
 */
import { LAND } from './places.js';
import { scene } from './scenes.js';
import { PICTURES, SHEET } from './townSheet.js';

/** The three pictures of an Area, for world.css to lay out. */
export const areaPictures = (area) => ({ '--town': `url(${scene(`town-${area}`) || scene('town-1')})`, '--land': `url(${scene(`land-${area}`) || scene('land-1')})`, '--far': `url(${scene(`far-${area}`) || scene('far-1')})`, '--clouds': `url(${scene('clouds')})`, '--sheet': `${SHEET.width}px ${SHEET.height}px` });

const onSheet = (name) => { const [x, y, width, height] = PICTURES[name]; return { width, height, backgroundPosition: `${-x}px ${-y}px` }; };

const Flag = ({ x, y }) => <i className="w-flag" style={{ left: x, top: y }}><i style={{ ...onSheet('flag') }} /></i>;
const Glow = ({ x, y, size, tone = '' }) => <i className={`w-glow ${tone}`} style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }} />;

/** What moves on a building. x and y count from the top left of its picture. */
const LIFE = Object.freeze({
  gate: <Glow x={95} y={125} size={104} tone="is-gate" />,
  smith: <><i className="w-smoke" style={{ left: 84, top: -10 }} /><Glow x={72} y={134} size={66} tone="is-fire" /></>,
  games: <Flag x={69} y={-23} />,
});

/** Lights, kites and water along the street, a handful to an Area. */
const ALONG = Object.freeze({
  1: <><Glow x={457} y={178} size={46} /><Glow x={1677} y={178} size={46} /></>,
  2: <><Glow x={457} y={178} size={54} /><Glow x={960} y={140} size={120} /><Glow x={1410} y={140} size={110} /><Glow x={1677} y={178} size={54} /></>,
  3: <>{[[250, 26, 'kite-0'], [1120, 18, 'kite-1'], [1560, 30, 'kite-2']].map(([left, top, name]) => <i key={name} className="w-kite" style={{ left, top, ...onSheet(name) }} />)}</>,
  4: <>{[[130, 362], [520, 364], [1090, 363], [1430, 363], [1112, 236]].map(([left, top]) => <i key={left} className="w-glint" style={{ left, top }} />)}<Glow x={457} y={178} size={50} /><Glow x={1677} y={178} size={50} /></>,
});

export function FarHills() {
  return <span className="world__far" aria-hidden="true"><i /></span>;
}

export function Ground({ area }) {
  return <span className="world__ground" style={{ width: LAND.width, height: LAND.height }} aria-hidden="true">{ALONG[area] || null}</span>;
}

export function Building({ kind }) {
  return <span className="w-building" style={onSheet(kind)} aria-hidden="true">{LIFE[kind] || null}</span>;
}
