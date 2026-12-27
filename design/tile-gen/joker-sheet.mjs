// Contact sheet of the four jokers beside a flower, a red dragon and a 1 Bam, at 41, 60 and 120 px.
//   node design/tile-gen/joker-sheet.mjs  ->  design/shots/joker-options.png   (installed Edge through playwright-core)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { inner } from './build.mjs';
import { FACES } from './faces.mjs';
import { JOKERS, JOKER_PICK } from './jokers.mjs';
// (importing build.mjs also rebuilds the faces, so the sheet is never stale)
const at = (p) => new URL(`../../${p}`, import.meta.url);
const css = ['tokens', 'tile'].map((f) => readFileSync(at(`src/ui/theme/${f}.css`), 'utf8')).join('\n').replace(/@font-face\s*{[^}]*}/, '');
const base = FACES.find((f) => f.name === 'joker');
const symbols = [...FACES.filter((f) => /^(flower-1|dragon-red|bam-1)$/.test(f.name)), ...JOKERS.map((j) => ({ ...base, name: `joker-${j.id}`, art: j.art }))]
  .map((f) => `<symbol id="${f.name}" viewBox="0 0 60 80">${inner(f)}</symbol>`).join('');
const tile = (name) => `<span class="tile"><svg><use href="#${name}"/></svg></span>`;
const MODES = [['Light', ''], ['Dark', 'dark'], ['High legibility', 'legible']];
// Dark tokens are declared on :root, so each mode is its own page and the three strips are joined afterwards.
const page = (label, mode) => `<!doctype html><html data-theme="${mode === 'dark' ? 'dark' : 'light'}" ${mode === 'legible' ? 'data-legible="on"' : ''}><meta charset="utf-8"><style>${css}
body{margin:0;width:590px;background:var(--felt);color:var(--on-felt);font:600 15px system-ui;padding:14px 18px;box-sizing:border-box}h1{font-size:19px;margin:0 0 4px}h2{font-size:15px;margin:14px 0 9px}
div{display:flex;gap:calc(var(--tw)*.12);margin-bottom:calc(9px + var(--tw)*.14)}</style><svg width="0" height="0" style="position:absolute">${symbols}</svg><h1>${label}</h1>
${JOKERS.map((j) => `<h2>${j.id}. ${j.label}${j.id === JOKER_PICK ? ' (installed)' : ''}</h2>${[41, 60, 120].map((w) => `<div style="--tw:${w}px">${['flower-1', `joker-${j.id}`, 'dragon-red', 'bam-1'].map(tile).join('')}</div>`).join('')}`).join('')}</html>`;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const tab = await browser.newPage({ viewport: { width: 590, height: 800 }, deviceScaleFactor: 2 });
  const shots = [];
  for (const [label, mode] of MODES) {
    await tab.setContent(page(label, mode));
    shots.push((await tab.screenshot({ fullPage: true })).toString('base64'));
  }
  await tab.setViewportSize({ width: 1770, height: 800 });
  await tab.setContent(`<body style="margin:0;display:flex;align-items:flex-start">${shots.map((b) => `<img width="590" src="data:image/png;base64,${b}">`).join('')}`);
  await tab.screenshot({ path: fileURLToPath(at('design/shots/joker-options.png')), fullPage: true });
} finally {
  // Closing Edge can hang on this machine after the image is written: do not wait for ever.
  await Promise.race([browser.close(), new Promise((done) => setTimeout(done, 5000))]);
}
process.exit(0);
