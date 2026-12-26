// Regenerates src/assets/tiles/*.svg and sprite.svg:  node design/tile-gen/build.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { FACES } from './faces.mjs';
import { letter, LETTER_W } from './glyphs.mjs';
const out = new URL('../../src/assets/tiles/', import.meta.url);
mkdirSync(out, { recursive: true });
const idx = (f) => {
  if (!f.left) return '';
  const l = letter(f.left, 5.4, 5.2, 1.08, f.color, 2.5);
  const rw = (LETTER_W[f.right] ?? 8) * 0.72;
  const r = f.right ? letter(f.right, 54.4 - rw, 5.4, 0.72, f.color, 2.5) : '';
  return `<g style="transform:scale(var(--tile-index-scale,1));transform-origin:4px 4px">${l}</g>` + (r && `<g style="transform:scale(var(--tile-index-scale,1));transform-origin:56px 4px">${r}</g>`);
};
const inner = (f) => (f.name === 'back' ? f.art : `<g style="transform:scale(var(--tile-art-scale,1));transform-origin:30px 77px">${f.art}</g>${idx(f)}`);
let sprite = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true">', total = 0;
for (const f of FACES) {
  const body = inner(f);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80"><title>${f.label}</title>${body}</svg>\n`;
  writeFileSync(new URL(`${f.name}.svg`, out), svg);
  sprite += `<symbol id="tile-${f.name}" viewBox="0 0 60 80">${body}</symbol>`;
  total += svg.length;
}
writeFileSync(new URL('sprite.svg', out), sprite + '</svg>\n');
console.log(FACES.length, 'faces', (total / 1024).toFixed(1), 'KB');
