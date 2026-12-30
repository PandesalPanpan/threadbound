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

export function effectMarkup({ type, look, tone, side = 1, slot = 0 }) {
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

  // 1. Ember Burst: falling fireball + explosive blast + scorch ring
  if (type === 'ember-drop') {
    return shape('0 0 90 130',
      `<path d="M45 6C56 26 76 44 76 76c0 22-14 38-31 38S14 98 14 76C14 44 34 26 45 6z" fill="#ff5a24" ${outline}/>`
      + `<path d="M45 28C55 44 65 56 65 78c0 14-9 25-20 25s-20-11-20-25c0-22 10-34 20-50z" fill="#ffad2e"/>`
      + `<circle cx="45" cy="82" r="13" fill="#fff7be"/>`
      + `<circle cx="24" cy="28" r="6" fill="#ff942e" ${outline}/><circle cx="68" cy="22" r="5" fill="#ffd95a" ${outline}/>`);
  }
  if (type === 'ember-blast') {
    return shape('0 0 140 140',
      `<path d="M70 6 86 36 120 22 104 54 136 74 102 88 116 122 82 106 70 136 58 106 24 122 38 88 4 74 36 54 20 22 54 36z" fill="#ff5e24" ${outline}/>`
      + `<path d="M70 26 82 50 108 42 94 66 116 80 90 88 98 112 74 98 52 114 56 88 30 80 50 64 38 42 62 50z" fill="#ffbe3b"/>`
      + `<circle cx="70" cy="70" r="21" fill="#fff9c4"/>`
      + `<circle cx="22" cy="30" r="7" fill="#ff922e" ${outline}/><circle cx="118" cy="34" r="6" fill="#ffe066" ${outline}/><circle cx="114" cy="112" r="7" fill="#ff5e24" ${outline}/>`);
  }
  if (type === 'ember-ring') {
    return shape('0 0 140 80',
      `<ellipse cx="70" cy="40" rx="60" ry="30" fill="#ff7326" fill-opacity=".35" stroke="${INK}" stroke-width="6"/>`
      + `<ellipse cx="70" cy="40" rx="44" ry="20" fill="#ffd25a" fill-opacity=".55" stroke="#ff5a24" stroke-width="5"/>`);
  }

  // 2. Thornwake: ground bramble crack + bursting thorns from below
  if (type === 'thorn-ground') {
    return shape('0 0 140 80',
      `<ellipse cx="70" cy="42" rx="58" ry="26" fill="#3a2c22" fill-opacity=".8" stroke="${INK}" stroke-width="6"/>`
      + `<path d="M22 42C44 26 96 26 118 42" fill="none" stroke="#6cc946" stroke-width="7" stroke-linecap="round"/>`
      + `<path d="M30 50C54 60 88 60 110 48" fill="none" stroke="#9ef05a" stroke-width="5" stroke-linecap="round"/>`);
  }
  if (type === 'thorn-burst') {
    return shape('0 0 150 140',
      `<path d="M46 130C34 94 22 68 12 46 32 54 44 74 58 100z" fill="#3a9842" ${outline}/>`
      + `<path d="M104 130C116 94 128 68 138 46 118 54 106 74 92 100z" fill="#3a9842" ${outline}/>`
      + `<path d="M58 132C50 86 46 52 44 22 60 38 68 64 74 114z" fill="#5cc248" ${outline}/>`
      + `<path d="M92 132C100 86 104 52 106 22 90 38 82 64 76 114z" fill="#5cc248" ${outline}/>`
      + `<path d="M64 134 75 8 86 134z" fill="#92e34d" ${outline}/>`
      + `<path d="M75 18 80 74 70 74z" fill="#e7ff9a"/>`
      + `<path d="M36 74 22 72 34 86M114 74 128 72 116 86M62 66 48 56 60 78M88 66 102 56 90 78" fill="#d4ff80" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`
      + `<circle cx="44" cy="18" r="5" fill="#b46cf0" ${outline}/><circle cx="106" cy="18" r="5" fill="#b46cf0" ${outline}/>`);
  }

  // 3. Shield Break: ground crack + slam shockwave + splitting cracked shield
  if (type === 'ground-crack') {
    return shape('0 0 160 90',
      `<ellipse cx="80" cy="46" rx="68" ry="30" fill="#524136" fill-opacity=".55"/>`
      + `<path d="M80 46 20 26M80 46 12 52M80 46 38 78M80 46 102 82M80 46 146 62M80 46 140 24M80 46 76 10" stroke="#f5d590" stroke-width="11" stroke-linecap="round"/>`
      + `<path d="M80 46 52 36 20 26M80 46 44 50 12 52M80 46 62 62 38 78M80 46 92 64 102 82M80 46 114 54 146 62M80 46 112 34 140 24M80 46 78 28 76 10" stroke="${INK}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<polygon points="28,38 36,32 42,40" fill="#d4bfa2" ${outline}/><polygon points="122,36 132,30 134,42" fill="#d4bfa2" ${outline}/>`);
  }
  if (type === 'slam-wave') {
    return shape('0 0 160 90',
      `<ellipse cx="80" cy="45" rx="72" ry="36" fill="none" stroke="${INK}" stroke-width="9"/>`
      + `<ellipse cx="80" cy="45" rx="72" ry="36" fill="none" stroke="#ffe79a" stroke-width="5"/>`);
  }
  if (type === 'shield-half') {
    if (side < 0) {
      return shape('0 0 120 130',
        `<path d="M60 12 16 26V64C16 92 34 110 60 120L52 94 64 74 50 52 62 34z" fill="#6ea8e0" ${outline}/>`
        + `<path d="M52 24 26 33V62C26 82 38 96 52 104L46 92 56 74 44 52 54 34z" fill="#c9e6ff"/>`
        + `<path d="M60 12 62 34 50 52 64 74 52 94 60 120" fill="none" stroke="#ffe680" stroke-width="5" stroke-linejoin="round"/>`);
    }
    return shape('0 0 120 130',
      `<path d="M60 12 104 26V64C104 92 86 110 60 120L52 94 64 74 50 52 62 34z" fill="#4f88c8" ${outline}/>`
      + `<path d="M68 24 94 33V62C94 82 82 96 68 104L60 94 70 74 58 52 68 34z" fill="#9cc8f2"/>`
      + `<path d="M60 12 62 34 50 52 64 74 52 94 60 120" fill="none" stroke="#ffe680" stroke-width="5" stroke-linejoin="round"/>`);
  }
  if (type === 'shield-crack') {
    return shape('0 0 120 130',
      `<path d="M62 6 48 38 72 54 44 84 68 96 54 126" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M62 6 48 38 72 54 44 84 68 96 54 126" fill="none" stroke="#fff4a8" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  // 4. Threadsong: glowing woven threads whipping enemy + bright mana sparks to allies
  if (type === 'thread-whip') {
    return shape('0 0 200 70',
      `<path d="M4 35C42 8 76 62 116 28 148 2 174 44 196 35" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round"/>`
      + `<path d="M4 35C42 8 76 62 116 28 148 2 174 44 196 35" fill="none" stroke="#c88cff" stroke-width="8" stroke-linecap="round"/>`
      + `<path d="M4 35C38 58 84 10 124 42 154 64 176 22 196 35" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/>`
      + `<path d="M4 35C38 58 84 10 124 42 154 64 176 22 196 35" fill="none" stroke="#7fe8ff" stroke-width="5.5" stroke-linecap="round"/>`
      + `<path d="M8 35C56 26 112 44 196 35" fill="none" stroke="#ffe57f" stroke-width="3.5" stroke-linecap="round"/>`);
  }
  if (type === 'thread-knot') {
    return shape('0 0 110 110',
      `<path d="M14 55C32 18 78 18 96 55 78 92 32 92 14 55z" fill="none" stroke="${INK}" stroke-width="12"/>`
      + `<path d="M14 55C32 18 78 18 96 55 78 92 32 92 14 55z" fill="none" stroke="#d59eff" stroke-width="6"/>`
      + `<path d="M55 12 63 45 98 55 63 65 55 98 47 65 12 55 47 45z" fill="#fff3b0" ${outline}/>`);
  }
  if (type === 'mana-spark') {
    return shape('0 0 60 60',
      `<path d="M30 4 37 23 56 30 37 37 30 56 23 37 4 30 23 23z" fill="#7fe8ff" ${outline}/>`
      + `<circle cx="30" cy="30" r="7" fill="#fff8c8"/>`);
  }
  if (type === 'mana-burst') {
    return shape('0 0 110 110',
      `<circle cx="55" cy="55" r="36" fill="none" stroke="${INK}" stroke-width="10"/>`
      + `<circle cx="55" cy="55" r="36" fill="none" stroke="#7fe8ff" stroke-width="5" stroke-dasharray="18 10"/>`
      + `<path d="M55 16 61 46 92 55 61 64 55 94 49 64 18 55 49 46z" fill="#ffe67a" ${outline}/>`);
  }

  // 5. Mire Song: bubbling swamp puddle + popping bubbles + sour music notes
  if (type === 'mire-puddle') {
    return shape('0 0 160 90',
      `<path d="M14 48C10 28 36 14 76 16 112 18 148 24 146 46 144 68 116 78 78 76 38 74 18 68 14 48z" fill="#3b542a" ${outline}/>`
      + `<path d="M26 47C28 30 52 22 82 24 112 26 134 34 132 48 130 62 104 68 74 66 44 64 24 59 26 47z" fill="#6eb834"/>`
      + `<path d="M44 46C46 36 64 31 86 33 106 35 118 40 116 48 114 56 96 60 74 58 54 56 42 53 44 46z" fill="#a2e042" opacity=".75"/>`
      + `<circle cx="48" cy="44" r="10" fill="#d8ff66" stroke="${INK}" stroke-width="4"/><circle cx="106" cy="40" r="12" fill="#d8ff66" stroke="${INK}" stroke-width="4"/><circle cx="80" cy="58" r="8" fill="#d8ff66" stroke="${INK}" stroke-width="4"/>`
      + `<circle cx="45" cy="41" r="3" fill="#fff"/><circle cx="102" cy="36" r="3.5" fill="#fff"/>`);
  }
  if (type === 'mire-bubble') {
    return shape('0 0 50 50',
      `<circle cx="25" cy="25" r="18" fill="#9be046" ${outline}/>`
      + `<circle cx="19" cy="18" r="5" fill="#f0ffbd"/>`);
  }
  if (type === 'mire-note') {
    const doubleNote = slot % 2 === 1;
    const fill = slot === 1 ? '#a26ae0' : '#b8e84a';
    if (doubleNote) {
      return shape('0 0 90 90',
        `<path d="M28 66V22L72 14V58" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`
        + `<path d="M28 66V22L72 14V58" fill="none" stroke="${fill}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
        + `<ellipse cx="20" cy="68" rx="13" ry="10" transform="rotate(-18 20 68)" fill="${fill}" ${outline}/>`
        + `<ellipse cx="64" cy="60" rx="13" ry="10" transform="rotate(-18 64 60)" fill="${fill}" ${outline}/>`
        + `<path d="M10 34Q16 26 10 18M80 42Q86 34 80 26" fill="none" stroke="#85d63c" stroke-width="4" stroke-linecap="round"/>`);
    }
    return shape('0 0 80 90',
      `<path d="M38 66V16C54 20 64 28 62 42" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M38 66V16C54 20 64 28 62 42" fill="none" stroke="${fill}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<ellipse cx="28" cy="68" rx="14" ry="10" transform="rotate(-22 28 68)" fill="${fill}" ${outline}/>`);
  }

  // 6. Shadow Lunge: smoke clouds + backstab violet-white slash
  if (type === 'shadow-smoke') {
    return shape('0 0 130 110',
      `<circle cx="40" cy="64" r="28" fill="#5b417d" ${outline}/>`
      + `<circle cx="90" cy="66" r="26" fill="#5b417d" ${outline}/>`
      + `<circle cx="66" cy="44" r="32" fill="#7d5ca8" ${outline}/>`
      + `<circle cx="52" cy="70" r="22" fill="#a986d6"/>`
      + `<circle cx="78" cy="54" r="18" fill="#d9c2ff" opacity=".8"/>`);
  }
  if (type === 'shadow-slash') {
    return shape('0 0 130 130',
      `<path d="M12 104C54 88 94 56 116 12 114 68 74 114 12 104z" fill="#8b52d6" ${outline}/>`
      + `<path d="M18 22C62 44 96 74 114 114 70 96 34 66 18 22z" fill="#e6d6ff" ${outline}/>`
      + `<path d="M36 86 98 28" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>`);
  }

  // 7. Blood Pact: crimson slash + flying ruby drops + vitality siphon ring
  if (type === 'blood-slash') {
    return shape('0 0 130 130',
      `<path d="M10 98C52 94 96 64 114 12 122 72 80 120 10 98z" fill="#dc323a" ${outline}/>`
      + `<path d="M24 88C58 80 86 58 102 24 102 64 74 96 24 88z" fill="#ff9e9c"/>`
      + `<circle cx="96" cy="88" r="7" fill="#dc323a" ${outline}/><circle cx="34" cy="42" r="6" fill="#dc323a" ${outline}/>`);
  }
  if (type === 'blood-drop') {
    return shape('0 0 60 44',
      `<path d="M6 22C20 12 34 6 44 8c8 2 12 8 12 14s-4 12-12 14C34 38 20 32 6 22z" fill="#e63038" ${outline}/>`
      + `<circle cx="42" cy="18" r="4.5" fill="#ffb8bc"/>`);
  }
  if (type === 'blood-siphon') {
    return shape('0 0 130 76',
      `<ellipse cx="65" cy="38" rx="54" ry="26" fill="#e63038" fill-opacity=".28" stroke="${INK}" stroke-width="6"/>`
      + `<ellipse cx="65" cy="38" rx="40" ry="18" fill="none" stroke="#ff7a82" stroke-width="6"/>`);
  }

  // 8. Mending Chorus: warm golden light ring + graceful rising notes
  if (type === 'mend-ring') {
    return shape('0 0 150 86',
      `<ellipse cx="75" cy="43" rx="64" ry="30" fill="#ffe98a" fill-opacity=".35" stroke="${INK}" stroke-width="6"/>`
      + `<ellipse cx="75" cy="43" rx="50" ry="22" fill="#c6f58c" fill-opacity=".35" stroke="#fff3a8" stroke-width="6"/>`
      + `<ellipse cx="75" cy="43" rx="34" ry="14" fill="none" stroke="#ffffff" stroke-width="4" opacity=".85"/>`);
  }
  if (type === 'mend-note') {
    const doubleNote = slot % 2 === 1;
    const fill = slot === 1 ? '#b2f078' : '#ffd95e';
    if (doubleNote) {
      return shape('0 0 90 90',
        `<path d="M26 66V20L70 12V58" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`
        + `<path d="M26 66V20L70 12V58" fill="none" stroke="${fill}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
        + `<ellipse cx="18" cy="68" rx="13" ry="10" transform="rotate(-16 18 68)" fill="${fill}" ${outline}/>`
        + `<ellipse cx="62" cy="60" rx="13" ry="10" transform="rotate(-16 62 60)" fill="${fill}" ${outline}/>`
        + `<path d="M44 36 47 42 53 45 47 48 44 54 41 48 35 45 41 42z" fill="#ffffff"/>`);
    }
    return shape('0 0 80 90',
      `<path d="M36 66V16C52 18 62 28 60 40" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M36 66V16C52 18 62 28 60 40" fill="none" stroke="${fill}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<ellipse cx="26" cy="68" rx="14" ry="10" transform="rotate(-16 26 68)" fill="${fill}" ${outline}/>`);
  }

  // 9. Iron Bloom: metallic base ring + closing forged steel petals + silver glint
  if (type === 'iron-base') {
    return shape('0 0 150 86',
      `<ellipse cx="75" cy="43" rx="60" ry="28" fill="#7aa6d4" fill-opacity=".3" stroke="${INK}" stroke-width="6"/>`
      + `<ellipse cx="75" cy="43" rx="46" ry="20" fill="none" stroke="#dceeff" stroke-width="5" stroke-dasharray="22 8"/>`);
  }
  if (type === 'iron-petal') {
    return shape('0 0 70 100',
      `<path d="M35 6C56 26 64 56 35 94 6 56 14 26 35 6z" fill="#8cb6de" ${outline}/>`
      + `<path d="M35 16C48 32 52 54 35 84V16z" fill="#dceeff"/>`
      + `<path d="M35 16C22 32 18 54 35 84V16z" fill="#638cb8"/>`
      + `<circle cx="35" cy="74" r="6" fill="#ffd95a" stroke="${INK}" stroke-width="3.5"/>`);
  }
  if (type === 'iron-glint') {
    return shape('0 0 90 90',
      `<path d="M45 4 53 37 86 45 53 53 45 86 37 53 4 45 37 37z" fill="#ffffff" ${outline}/>`);
  }

  // 10. Frost Bind: icy floor patch + back/front locking ice crystals around feet + frost sparkle
  if (type === 'frost-ground') {
    return shape('0 0 160 90',
      `<polygon points="80,6 112,22 150,45 112,68 80,84 48,68 10,45 48,22" fill="#8ee0ff" fill-opacity=".72" ${outline}/>`
      + `<polygon points="80,18 104,30 132,45 104,60 80,72 56,60 28,45 56,30" fill="#e6fbff" fill-opacity=".8"/>`
      + `<path d="M80 12V78M22 45H138M42 22 118 68M118 22 42 68" stroke="#4ba8e6" stroke-width="4" stroke-linecap="round"/>`);
  }
  if (type === 'frost-crystals-back') {
    return shape('0 0 150 96',
      `<polygon points="18,86 10,30 34,14 48,86" fill="#59b8f0" ${outline}/>`
      + `<polygon points="132,86 140,30 116,14 102,86" fill="#59b8f0" ${outline}/>`
      + `<polygon points="48,88 52,22 75,8 98,22 102,88" fill="#8ee4ff" ${outline}/>`
      + `<polygon points="75,14 90,26 92,82 75,82" fill="#e8fbff"/>`);
  }
  if (type === 'frost-crystals-front') {
    return shape('0 0 150 86',
      `<polygon points="22,78 16,38 38,24 58,78" fill="#7fd8ff" ${outline}/>`
      + `<polygon points="128,78 134,38 112,24 92,78" fill="#7fd8ff" ${outline}/>`
      + `<polygon points="48,80 62,32 75,18 88,32 102,80" fill="#c4f3ff" ${outline}/>`
      + `<polygon points="75,24 84,36 92,76 75,76" fill="#ffffff"/>`
      + `<polygon points="36,32 48,74 30,74" fill="#ffffff" opacity=".8"/>`);
  }
  if (type === 'frost-spark') {
    return shape('0 0 50 50',
      `<polygon points="25,4 32,25 25,46 18,25" fill="#e6fbff" ${outline}/>`
      + `<polygon points="4,25 25,18 46,25 25,32" fill="#9ae4ff" ${outline}/>`);
  }

  // Basic Impacts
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
  field: { outer: '#81be58', light: '#92d164', dark: '#80c059' },
  ring: { outer: '#e6c285', light: '#f5deaa', dark: '#e4c992' },
  cellar: { outer: '#b38c6f', light: '#f4dcb5', dark: '#e3c19a' },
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
