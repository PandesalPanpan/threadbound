/** Ink-and-flat-colour drawings for the battlefield, matched to the figure art. */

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

const SCENES = Object.freeze({
  field: { outer: '#5f7752', light: '#839a68', dark: '#788f5f', mark: '#5f7752', wall: '#40563f', trim: '#506a49' },
  ring: { outer: '#8f7550', light: '#c3a26c', dark: '#b89762', mark: '#957a50', wall: '#6d4f3c', trim: '#b8413c' },
  cellar: { outer: '#37313c', light: '#6f6673', dark: '#655c69', mark: '#4c4551', wall: '#2a242d', trim: '#463e4a' },
});

export const sceneColor = (environment) => (SCENES[environment] || SCENES.field).outer;

const speck = (seed) => { const value = Math.sin(seed * 127.1) * 43758.5453; return value - Math.floor(value); };

/** An 8 by 8 board drawn at 100 units a tile, with ground running on past its edges. */
export function groundMarkup(environment) {
  const scene = SCENES[environment] || SCENES.field;
  const parts = [`<rect x="-900" y="-400" width="2600" height="1400" fill="${scene.outer}"/>`];
  // The floor runs on past the board in a duller shade, so wide stages have no edge.
  for (let y = 0; y < 9; y += 1) for (let x = -8; x < 16; x += 1) if ((x < 0 || x > 7 || y > 7) && (x + y) % 2) parts.push(`<rect x="${x * 100}" y="${y * 100}" width="100" height="100" fill="${scene.mark}" opacity=".55"/>`);
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) {
    parts.push(`<rect x="${x * 100}" y="${y * 100}" width="100" height="100" fill="${(x + y) % 2 ? scene.dark : scene.light}"/>`);
    const chance = speck(x * 9 + y * 31 + 3);
    const px = x * 100 + 18 + speck(x + y * 17) * 60; const py = y * 100 + 22 + speck(y + x * 23) * 56;
    if (chance > 0.56) {
      if (environment === 'cellar') parts.push(`<path d="M${px - 22} ${py}l16 9 7-12 20 14" fill="none" stroke="${scene.mark}" stroke-width="5" stroke-linejoin="round"/>`);
      else if (environment === 'ring') parts.push(`<path d="M${px - 14} ${py}h11M${px + 6} ${py + 9}h9" stroke="${scene.mark}" stroke-width="5" stroke-linecap="round"/>`);
      else parts.push(`<path d="M${px - 11} ${py + 9}l-6-15M${px} ${py + 9}v-20M${px + 11} ${py + 9}l7-14" stroke="${scene.mark}" stroke-width="5" stroke-linecap="round"/>`);
    }
  }
  const edge = [];
  if (environment === 'cellar') {
    edge.push(`<rect x="-900" y="-360" width="2600" height="345" fill="${scene.wall}"/>`);
    for (let row = 0; row < 6; row += 1) for (let column = 0; column < 22; column += 1) if (speck(row * 7 + column) > 0.35) edge.push(`<rect x="${-880 + column * 122 + (row % 2) * 60}" y="${-350 + row * 56}" width="112" height="46" rx="5" fill="${scene.trim}"/>`);
    edge.push(`<rect x="-900" y="-24" width="2600" height="14" fill="${INK}"/>`);
    for (const x of [-120, 160, 640, 920]) edge.push(`<circle cx="${x}" cy="-150" r="92" fill="#e79a3e" opacity=".16"/><circle cx="${x}" cy="-150" r="54" fill="#e79a3e" opacity=".22"/><path d="M${x} -132V-62" stroke="${INK}" stroke-width="22" stroke-linecap="round"/><path d="M${x} -132V-64" stroke="#8a6453" stroke-width="12"/><path d="M${x} -204C${x + 32} -170 ${x + 24} -130 ${x} -128 ${x - 26} -130 ${x - 28} -164 ${x} -204z" fill="#f0a441" ${outline}/>`);
  } else if (environment === 'ring') {
    edge.push(`<rect x="-900" y="-92" width="2600" height="26" fill="${scene.wall}" ${outline}/><rect x="-900" y="-44" width="2600" height="22" fill="${scene.wall}" ${outline}/>`);
    for (let x = -860; x < 1700; x += 170) edge.push(`<rect x="${x}" y="-130" width="28" height="126" rx="5" fill="#8a6453" ${outline}/><path d="M${x + 74} -104h48v66l-24-15-24 15z" fill="${scene.trim}" ${outline}/>`);
  } else {
    for (let x = -880; x < 1700; x += 118) { const lift = speck(x) * 60; edge.push(`<ellipse cx="${x}" cy="${-86 - lift}" rx="${84 + lift / 3}" ry="${72 + lift}" fill="${speck(x + 2) > 0.5 ? scene.wall : scene.trim}" ${outline}/>`); }
  }
  return `<svg viewBox="${GROUND.left * -100} ${GROUND.above * -100} ${GROUND.columns * 100} ${GROUND.rows * 100}" width="${GROUND.columns * GROUND.tile}" height="${GROUND.rows * GROUND.tile}" aria-hidden="true" focusable="false">${parts.join('')}${edge.join('')}</svg>`;
}
