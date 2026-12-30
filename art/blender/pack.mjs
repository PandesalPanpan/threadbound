// Turns rendered frames into the files the game uses.
//   node art/blender/pack.mjs <frames folder> [name ...]
// <name>.webp is the resting picture. <name>.moves.webp holds 8 columns of 192 px
// frames in three rows: idle, walk, attack. The page slides it with CSS.
import { mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT = path.resolve(import.meta.dirname, '../../public/assets/generated/figures/v1');
const MOVES = ['idle', 'walk', 'attack'];
const [, , folder, ...only] = process.argv;
await mkdir(OUT, { recursive: true });
const files = await readdir(folder);
const names = only.length ? only : files.filter((file) => /^[a-z0-9-]+\.png$/.test(file) && !/-(idle|walk|attack)-/.test(file)).map((file) => file.slice(0, -4));
const lively = (image) => image.modulate({ saturation: 1.12 }).linear(1.04, -3);
let bytes = 0;
for (const name of names) {
  const still = path.join(OUT, `${name}.webp`);
  await lively(sharp(path.join(folder, `${name}.png`)).resize(320, 320)).webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile(still);
  bytes += (await stat(still)).size;
  if (!files.includes(`${name}.idle.0.png`)) continue;
  const frames = MOVES.flatMap((move, row) => Array.from({ length: 8 }, (_, column) => ({ input: path.join(folder, `${name}.${move}.${column}.png`), left: column * 192, top: row * 192 })));
  const sheet = await sharp({ create: { width: 1536, height: 576, channels: 4, background: '#0000' } }).composite(frames).png().toBuffer();
  const moves = path.join(OUT, `${name}.moves.webp`);
  // Busy figures (spikes, feathers) step down a little, so no sheet is slow to arrive on a phone.
  for (const quality of [74, 68, 62, 56]) {
    await lively(sharp(sheet)).webp({ quality, alphaQuality: 80, effort: 6 }).toFile(moves);
    if ((await stat(moves)).size <= 92_000) break;
  }
  bytes += (await stat(moves)).size;
}
console.log(`${names.length} figures, ${Math.round(bytes / 1024)} KB`);
