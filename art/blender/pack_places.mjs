// Turns what render_places.py made into the pictures the game loads.
//   node art/blender/pack_places.mjs <frames folder> [town|land|far|strip|ground|clouds ...]
// Each Area has one sheet of buildings (town-N), its street (land-N), its distance
// (far-N, repeats sideways) and a small view for the map (strip-N). It also writes
// frontend/src/world/townSheet.js, which says where each building is on the sheet.
import { existsSync } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'frontend/src/assets/scenes');
const [, , folder, ...only] = process.argv;
const from = (name) => path.join(folder, `${name}.png`);
const wants = (part) => !only.length || only.includes(part);
const lively = (image) => image.modulate({ saturation: 1.08 }).linear(1.03, -3);
const AREAS = [1, 2, 3, 4];
const DENSITY = 2;
const DOORSTEP = 212;

// Street pixels, as in places.py.
const SIZES = { gate: [190, 220], bank: [152, 158], shop: [160, 158], smith: [152, 170], heal: [146, 160], quests: [132, 138], travel: [104, 146], games: [142, 150], leaderboard: [132, 146], codex: [120, 130] };
const ROWS = [['gate', 'smith', 'heal', 'shop'], ['bank', 'games', 'travel', 'quests', 'leaderboard'], ['codex', 'kite-0', 'kite-1', 'kite-2', 'flag']];
const SMALL = { flag: [46 * 8, 34], 'kite-0': [56, 104], 'kite-1': [56, 104], 'kite-2': [56, 104] };
const GAP = 2;

const cells = {};
let width = 0; let height = 0;
for (const row of ROWS) {
  let x = 0;
  for (const name of row) { const [w, h] = SIZES[name] || SMALL[name]; cells[name] = [x, height, w, h]; x += w + GAP; }
  width = Math.max(width, x - GAP);
  height += Math.max(...row.map((name) => cells[name][3])) + GAP;
}
height -= GAP;

async function save(name, image, options) {
  const file = path.join(OUT, `${name}.webp`);
  await image.webp({ effort: 6, ...options }).toFile(file);
  console.log(`${name} ${Math.round((await stat(file)).size / 1024)} KB`);
}

const building = (name, w, h) => sharp(from(name)).resize(w * DENSITY, h * DENSITY).png().toBuffer();

await mkdir(OUT, { recursive: true });
if (wants('town')) {
  for (const area of AREAS) {
    const pieces = [];
    for (const [name, [x, y, w, h]] of Object.entries(cells)) {
      if (name === 'flag') for (let frame = 0; frame < 8; frame += 1) pieces.push({ input: await sharp(from(`flag-${area}-${frame}`)).resize(46 * DENSITY, h * DENSITY).toBuffer(), left: (x + frame * 46) * DENSITY, top: y * DENSITY });
      else if (name.startsWith('kite')) { if (area === 3) pieces.push({ input: await sharp(from(name)).resize(w * DENSITY, h * DENSITY).toBuffer(), left: x * DENSITY, top: y * DENSITY }); }
      else if (existsSync(from(`town-${area}-${name}`))) pieces.push({ input: await building(`town-${area}-${name}`, w, h), left: x * DENSITY, top: y * DENSITY });
    }
    const sheet = await sharp({ create: { width: width * DENSITY, height: height * DENSITY, channels: 4, background: '#0000' } }).composite(pieces).png().toBuffer();
    await save(`town-${area}`, lively(sharp(sheet)), { quality: 58, alphaQuality: 40 });
  }
  await writeFile(path.join(ROOT, 'frontend/src/world/townSheet.js'), `/** Written by art/blender/pack_places.mjs: left, top, width and height of each picture on an Area's sheet, in street pixels. */
export const SHEET = Object.freeze({ width: ${width}, height: ${height} });
export const PICTURES = Object.freeze({\n${Object.entries(cells).map(([name, box]) => `  '${name}': [${box.join(', ')}],`).join('\n')}\n});\n`);
}
if (wants('land')) for (const area of AREAS) if (existsSync(from(`land-${area}`))) await save(`land-${area}`, lively(sharp(from(`land-${area}`)).resize(2850)), { quality: 52, alphaQuality: 55 });
if (wants('far')) for (const area of AREAS) if (existsSync(from(`far-${area}`))) await save(`far-${area}`, sharp(from(`far-${area}`)).resize(1440), { quality: 58, alphaQuality: 60 });
if (wants('clouds') && existsSync(from('clouds'))) await save('clouds', sharp(from('clouds')), { quality: 60, alphaQuality: 60 });
if (wants('ground')) for (const kind of ['field', 'ring', 'cellar']) if (existsSync(from(`ground-${kind}`))) await save(`ground-${kind}`, sharp(from(`ground-${kind}`)).flatten({ background: '#7cb851' }), { quality: 56 });
if (wants('strip')) {
  const SKIES = { 1: ['#5db7f3', '#d9f3ff'], 2: ['#ffb268', '#ffeccb'], 3: ['#3f9cf0', '#d8f0ff'], 4: ['#9c92f4', '#ffe0ee'] };
  // A piece of each street with three buildings in it: 820 by 200 street pixels, 1.4 times as sharp.
  const [w, h, left, top, k] = [820, 200, 500, 62, 1.4];
  const px = (value) => Math.round(value * k);
  for (const area of AREAS) {
    if (!existsSync(from(`land-${area}`)) || !existsSync(from(`town-${area}-shop`))) continue;
    const sky = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px(w)}" height="${px(380)}"><defs><linearGradient id="s" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${SKIES[area][0]}"/><stop offset=".5" stop-color="${SKIES[area][1]}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/></svg>`);
    const cut = async (name, wide, tall, x) => sharp(await sharp(from(name)).resize(px(wide), px(tall)).toBuffer()).extract({ left: px(x), top: 0, width: px(w), height: px(tall) }).toBuffer();
    const place = async (name, x) => { const [bw, bh] = SIZES[name]; return { input: await sharp(await building(`town-${area}-${name}`, bw, bh)).resize(px(bw), px(bh)).toBuffer(), left: px(x - left - bw / 2), top: px(DOORSTEP + 23 - bh) }; };
    const whole = await sharp(sky).composite([
      { input: await cut(`far-${area}`, 960, 220, 40), left: 0, top: 0 }, { input: await cut(`land-${area}`, 1900, 380, left), left: 0, top: 0 },
      await place('bank', 830), await place('shop', 990), await place('heal', 1150),
    ]).png().toBuffer();
    await save(`strip-${area}`, lively(sharp(whole).extract({ left: 0, top: px(top), width: px(w), height: px(h) })), { quality: 58 });
  }
}
