import { scene } from '../world/scenes.js';

/** What a fight is drawn with: the blows as shapes, the ground as a picture. */

const INK = '#241c1b';

/** Ground art size: tiles left of and above the board, and CSS pixels per tile. */
export const GROUND = Object.freeze({ left: 8, above: 3.6, columns: 24, rows: 12.6, tile: 80 });

export const TONE_COLORS = Object.freeze({
  arcane: '#c49bdc', poison: '#a5c95c', heavy: '#f3e3c0', fire: '#f2913f', shadow: '#8f6a9a',
  blood: '#dc4f43', heal: '#b2dd80', guard: '#9cc0dd', frost: '#c2e6f0', plain: '#f6ead0',
});

export const toneColor = (tone) => TONE_COLORS[tone] || TONE_COLORS.plain;

const shape = (viewBox, body) => `<svg viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
const outline = `stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;

const STAR = 'M50 4 60 34 92 22 72 48 98 64 66 66 64 97 46 72 18 90 30 60 3 48 34 38 24 10z';

export function effectMarkup({ type, look, tone }) {
  const color = toneColor(tone);
  if (type === 'shot') {
    if (look === 'arrow' || look === 'bolt') return shape('0 0 100 30', `<path d="M4 15H78" stroke="${INK}" stroke-width="11" stroke-linecap="round"/><path d="M6 15H78" stroke="${tone ? color : '#c9a25e'}" stroke-width="5"/><path d="M72 3 98 15 72 27z" fill="${tone ? color : '#f6ead0'}" ${outline}/><path d="M4 4 18 15 4 26" fill="none" stroke="#f6ead0" stroke-width="5"/>`);
    if (look === 'knife') return shape('0 0 100 30', `<path d="M34 5 96 15 34 25z" fill="#f6ead0" ${outline}/><path d="M6 15H36" stroke="${INK}" stroke-width="14" stroke-linecap="round"/><path d="M8 15H34" stroke="#8a6453" stroke-width="6" stroke-linecap="round"/>`);
    if (look === 'glob' || look === 'spore') return shape('0 0 80 50', `<path d="M4 25C14 14 28 6 50 6c16 0 26 8 26 19S66 44 50 44C28 44 14 36 4 25z" fill="${tone ? color : look === 'glob' ? '#8dbb4e' : '#b8413c'}" ${outline}/><circle cx="54" cy="19" r="5" fill="#f6ead0"/>`);
    return shape('0 0 100 50', `<path d="M4 25C26 15 40 9 62 8L62 42C40 41 26 35 4 25z" fill="${color}" opacity=".6"/><circle cx="68" cy="25" r="19" fill="${color}" ${outline}/><circle cx="73" cy="20" r="7" fill="#fff8e6"/>`);
  }
  if (type === 'ring') return shape('0 0 120 70', `<ellipse cx="60" cy="35" rx="54" ry="30" fill="none" stroke="${INK}" stroke-width="9"/><ellipse cx="60" cy="35" rx="54" ry="30" fill="none" stroke="${color}" stroke-width="5" stroke-dasharray="20 9"/>`);
  if (type === 'heal') return shape('0 0 100 100', [[24, 66, 12], [56, 40, 17], [80, 74, 10]].map(([x, y, r]) => `<path d="M${x} ${y - r}V${y + r}M${x - r} ${y}H${x + r}" stroke="${INK}" stroke-width="15" stroke-linecap="round"/><path d="M${x} ${y - r}V${y + r}M${x - r} ${y}H${x + r}" stroke="${TONE_COLORS.heal}" stroke-width="8" stroke-linecap="round"/>`).join(''));
  if (type === 'guard') return shape('0 0 100 110', `<path d="M50 6 92 20V54C92 80 74 96 50 105 26 96 8 80 8 54V20z" fill="${TONE_COLORS.guard}" fill-opacity=".72" ${outline}/><path d="M50 22V86M24 48H76" stroke="#f6ead0" stroke-width="8"/>`);
  // Impacts
  if (look === 'slash') return shape('0 0 100 100', `<path d="M10 82C44 82 84 58 90 8 98 60 66 98 10 82z" fill="${color}" ${outline}/>`);
  if (look === 'stab') return shape('0 0 100 100', `<path d="M8 40 94 26 40 50z" fill="${color}" ${outline}/><path d="M12 74 90 62 42 84z" fill="${color}" ${outline}/>`);
  if (look === 'thrust') return shape('0 0 120 100', `<path d="M4 50 70 36 116 50 70 64z" fill="${color}" ${outline}/>`);
  if (look === 'claw') return shape('0 0 100 100', [16, 40, 64].map((x) => `<path d="M${x} 10C${x + 26} 32 ${x + 26} 66 ${x + 6} 92 ${x + 14} 62 ${x + 12} 36 ${x} 10z" fill="${color}" ${outline}/>`).join(''));
  if (look === 'smash') return shape('0 0 100 100', `<path d="${STAR}" fill="${color}" ${outline}/><path d="M50 30 56 46 72 50 58 57 54 74 46 58 30 54 44 46z" fill="${INK}"/>`);
  return shape('0 0 100 100', `<path d="${STAR}" fill="${color}" ${outline}/>`);
}

export const GRAVE_MARKUP = shape('0 0 100 120', `<path d="M22 108C30 92 70 92 78 108z" fill="#574a46" ${outline}/><path d="M50 14V98M26 42H74" stroke="${INK}" stroke-width="17" stroke-linecap="round"/><path d="M50 14V98M26 42H74" stroke="#a07f5c" stroke-width="8" stroke-linecap="round"/><path d="M44 40C58 48 62 62 58 80L50 72 42 82C48 66 46 54 38 46z" fill="#b8413c" ${outline}/>`);

/** Colours of each ground, for the moment before its picture is there and past its edges. */
const SCENES = Object.freeze({
  field: { outer: '#7cb851', light: '#8dc75c', dark: '#7ab650' },
  ring: { outer: '#d9b67c', light: '#ecd3a0', dark: '#dcbf8a' },
  cellar: { outer: '#c0a07f', light: '#ead2ac', dark: '#d5b68e' },
});

const known = (environment) => (SCENES[environment] ? environment : 'field');

export const sceneColor = (environment) => SCENES[known(environment)].outer;

/**
 * An 8 by 8 board with its surroundings, modelled in Blender (art/blender/places.py).
 * The picture is squashed to the angle a fight is seen from; the page stretches it
 * back to square tiles, and the camera of the fight squashes them again.
 */
export function groundMarkup(environment) {
  const name = known(environment);
  const { outer, light, dark } = SCENES[name];
  const { left, above, columns, rows, tile } = GROUND;
  const [width, height] = [columns * tile, rows * tile];
  const board = `repeating-conic-gradient(${dark} 0 25%, ${light} 0 50%) 0 0 / ${2 * tile}px ${2 * tile}px`;
  return `<div style="position:relative;width:${width}px;height:${height}px;background:${outer}" aria-hidden="true"><div style="position:absolute;left:${left * tile}px;top:${above * tile}px;width:${8 * tile}px;height:${8 * tile}px;background:${board}"></div><img src="${scene(`ground-${name}`)}" alt="" width="${width}" height="${height}" decoding="async" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;max-width:none"></div>`;
}
