// Contact sheet of every face: node design/tile-gen/sheet.mjs -> design/mockups/tiles.html
import { readFileSync, writeFileSync } from 'node:fs';
import { FACES } from './faces.mjs';
const sprite = readFileSync(new URL('../../src/assets/tiles/sprite.svg', import.meta.url), 'utf8');
const row = (tw, attrs = '') => `<section style="--tw:${tw}px" ${attrs}>${FACES.map((f) => `<span class="tile${f.name === 'back' ? ' is-back' : ''}"><svg><use href="#tile-${f.name}"/></svg></span>`).join('')}</section>`;
writeFileSync(new URL('../mockups/tiles.html', import.meta.url), `<!doctype html><html lang="en" data-theme="light"><meta charset="utf-8"><title>Tile contact sheet</title>
<link rel="stylesheet" href="../../src/ui/theme/tokens.css"><link rel="stylesheet" href="../../src/ui/theme/tile.css">
<style>body{margin:0;background:var(--felt);padding:20px}section{display:flex;flex-wrap:wrap;gap:calc(var(--tw)*.14);margin-bottom:28px;row-gap:calc(var(--tw)*.3)}</style>
${sprite}${row(112)}${row(46)}${row(34)}${row(28)}${row(34, 'data-legible="on"')}</html>`);
