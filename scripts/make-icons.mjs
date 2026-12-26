// Regenerates the app icons in public/ from the brand art.
//   node scripts/make-icons.mjs [app-icon.svg] [favicon.svg]
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(`../${relative}`, import.meta.url));

// The app icon must be full bleed with its content inside the central 80% (maskable safe zone).
const [, , iconArg = path('src/assets/brand/app-icon.svg'), faviconArg = path('src/assets/brand/favicon.svg')] =
  process.argv;
const icon = readFileSync(iconArg, 'utf8');
const favicon = readFileSync(faviconArg, 'utf8');

const png = (svg, size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();

mkdirSync(path('public/icons'), { recursive: true });
for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  writeFileSync(path(`public/icons/${name}`), png(icon, size));
}
writeFileSync(path('public/icons/favicon-32.png'), png(favicon, 32));
writeFileSync(path('public/favicon.svg'), favicon);
console.log('Icons written to public/');
