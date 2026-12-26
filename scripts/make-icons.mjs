// Regenerates the app icons in public/ from one square SVG.
//   node scripts/make-icons.mjs [app-icon.svg] [favicon.svg]
// Defaults: the brand art in src/assets/brand/ if present, else scripts/placeholder-icon.svg.
import { Resvg } from '@resvg/resvg-js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(`../${relative}`, import.meta.url));
const pick = (given, brand) => given ?? [path(brand), path('scripts/placeholder-icon.svg')].find((p) => existsSync(p));

// The app icon must be full bleed with its content inside the central 80% (maskable safe zone).
const [, , iconArg, faviconArg] = process.argv;
const icon = readFileSync(pick(iconArg, 'src/assets/brand/app-icon.svg'), 'utf8');
const favicon = readFileSync(pick(faviconArg ?? iconArg, 'src/assets/brand/favicon.svg'), 'utf8');

const png = (svg, size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();

mkdirSync(path('public/icons'), { recursive: true });
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(path(`public/icons/${name}`), png(icon, size));
}
writeFileSync(path('public/icons/favicon-32.png'), png(favicon, 32));
writeFileSync(path('public/favicon.svg'), favicon);
console.log('Icons written to public/');
