import { readFileSync } from 'node:fs';

const escape = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const PRELOADS = { js: 'rel="modulepreload"', css: 'rel="preload" as="style"', woff2: 'rel="preload" as="font" type="font/woff2"' };

/** The game's own splash, plus the files the game needs, taken from the built page so they cannot drift apart. */
function readGamePage(path) {
  let html = '';
  try { html = readFileSync(path, 'utf8'); } catch { /* Not built. Signing in still works, without the head start. */ }
  const files = [...new Set(html.match(/\/react-battle\/assets\/[\w.-]+\.(?:js|css|woff2)/g) || [])];
  return {
    style: html.match(/<style>[\s\S]*?<\/style>/)?.[0] || '',
    splash: html.match(/<main class="splash"[\s\S]*?<\/main>/)?.[0] || '<main role="status">Threadbound</main>',
    preloads: files.map((file) => `<link ${PRELOADS[file.split('.').pop()]} crossorigin href="${file}">`).join(''),
  };
}

/**
 * Signing in crosses to Threaded and back, and until then a phone keeps showing the page it left.
 * This page is drawn after the first answer and downloads the game while the rest happens.
 * Leaving from a script in the head would keep the splash from ever being drawn.
 * It replaces itself, so Back still returns to where the player came from.
 */
export function createSignInPage(path = 'public/react-battle/index.html') {
  const { style, splash, preloads } = readGamePage(path);
  return (address) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#c2d5e8"><title>Threadbound</title>${style}<noscript><meta http-equiv="refresh" content="0;url=${escape(address)}"></noscript>${preloads}</head><body>${splash}<script>setTimeout(()=>location.replace(${JSON.stringify(address).replace(/</g, '\\u003c')}))</script></body></html>`;
}
