// Turns rendered items and icons into the pictures the game uses.
//   node art/blender/pack-things.mjs <frames folder>
// Each PNG is drawn at twice its final size; here it is halved, livened up, and saved as WebP.
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT = path.resolve(import.meta.dirname, '../../public/assets/generated/things/v1');
const [, , folder] = process.argv;
await mkdir(OUT, { recursive: true });
let bytes = 0;
const names = (await readdir(folder)).filter((file) => /^(item|icon)\.[a-z0-9-]+\.v\d+\.png$/.test(file));
for (const name of names) {
  const source = path.join(folder, name);
  const { width } = await sharp(source).metadata();
  const size = Math.round(width / 2);
  const drawn = await sharp(source).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer();
  const { size: written } = await sharp(drawn).modulate({ saturation: 1.12 }).linear([1.06, 1.06, 1.06, 1], [-6, -6, -6, 0])
    .webp({ quality: 86, alphaQuality: 90, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, name.replace(/png$/, 'webp')));
  bytes += written;
}
console.log(`${names.length} pictures, ${Math.round(bytes / 1024)} KB, ${(bytes / names.length / 1024).toFixed(1)} KB each`);
