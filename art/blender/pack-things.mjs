// Turns rendered items and icons into the pictures the game uses.
//   node art/blender/pack-things.mjs <frames folder>
// Each PNG is drawn larger than needed; here it is scaled down, livened up, and saved as WebP.
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT = path.resolve(import.meta.dirname, '../../public/assets/generated/things/v1');
// These two are also shown large: the Dungeon door and the campfire of a rest stop.
const LARGE = Object.freeze({ 'icon.dungeon.v1.png': 384, 'icon.campfire.v1.png': 320 });
const [, , folder] = process.argv;
await mkdir(OUT, { recursive: true });
let bytes = 0;
const names = (await readdir(folder)).filter((file) => /^(item|icon)\.[a-z0-9-]+\.v\d+\.png$/.test(file));
for (const name of names) {
  const source = path.join(folder, name);
  const size = LARGE[name] || 160;
  const drawn = await sharp(source).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer();
  // A thin soft shade around the shape keeps white wings and pale steel readable on a light page.
  const edge = await sharp(drawn).extractChannel('alpha').blur(size / 90).linear(1.5, 0).linear(0.42, 0).toColourspace('b-w').raw().toBuffer();
  const shade = await sharp({ create: { width: size, height: size, channels: 3, background: '#33305c' } }).joinChannel(edge, { raw: { width: size, height: size, channels: 1 } }).png().toBuffer();
  const lively = await sharp(drawn).modulate({ saturation: 1.12 }).linear([1.06, 1.06, 1.06, 1], [-6, -6, -6, 0]).png().toBuffer();
  const { size: written } = await sharp(shade).composite([{ input: lively }])
    .webp({ quality: 86, alphaQuality: 90, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, name.replace(/png$/, 'webp')));
  bytes += written;
}
console.log(`${names.length} pictures, ${Math.round(bytes / 1024)} KB, ${(bytes / names.length / 1024).toFixed(1)} KB each`);
