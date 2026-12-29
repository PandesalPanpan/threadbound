// Home-screen icons, drawn from the brand mark so there is one source for every size.
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const star = (size) => {
  const c = 256;
  const inner = size * 0.24;
  const points = Array.from({ length: 8 }, (_, index) => {
    const angle = (Math.PI / 4) * index - Math.PI / 2;
    const reach = index % 2 ? inner * 1.25 : size;
    return `${(c + Math.cos(angle) * reach).toFixed(1)},${(c + Math.sin(angle) * reach).toFixed(1)}`;
  }).join(' ');
  return `<polygon points="${points}" fill="#e4b04c" stroke="#171c22" stroke-width="22" stroke-linejoin="round"/>`;
};
const picture = ({ reach, corner }) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${corner}" fill="#2b3742"/>
  <path d="M0 330h512v182H0z" fill="#364451"${corner ? ` clip-path="inset(0 round 0 0 ${corner}px ${corner}px)"` : ''}/>
  <ellipse cx="256" cy="420" rx="${reach * 0.62}" ry="26" fill="#171c22" opacity=".55"/>
  <g transform="translate(0 -14)">${star(reach)}</g></svg>`);

await mkdir('public/icons', { recursive: true });
const plain = picture({ reach: 190, corner: 96 });
// Phones crop a maskable icon to their own shape, so its picture keeps to the middle.
const maskable = picture({ reach: 142, corner: 0 });
await Promise.all([
  [plain, 192, 'icon-192.png'], [plain, 512, 'icon-512.png'], [maskable, 512, 'icon-maskable-512.png'], [maskable, 180, 'apple-touch-icon.png'], [plain, 32, 'favicon-32.png'],
].map(([source, size, name]) => sharp(source, { density: 144 }).resize(size, size).png({ palette: true, compressionLevel: 9 }).toFile(`public/icons/${name}`)));
