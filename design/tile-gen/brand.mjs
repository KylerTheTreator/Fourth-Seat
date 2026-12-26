// Brand marks: four tiles around a table, the fourth seat taken.  node design/tile-gen/brand.mjs
import { writeFileSync } from 'node:fs';
const out = new URL('../../src/assets/brand/', import.meta.url);
// The base edge always falls toward the bottom of the icon, so tiles are drawn unrotated in four slots.
const slot = (x, y, w, h, top, base, glint) => `<rect x="${x}" y="${y + 13}" width="${w}" height="${h}" rx="20" fill="${base}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="20" fill="${top}"/><rect x="${x + 14}" y="${y + 9}" width="${w - 28}" height="5" rx="2.5" fill="${glint}"/>`;
const I = ['#fbf5e6', '#c97f22', '#ffffff'], F = ['#d2362a', '#7d130e', '#f0806f'];
const petals = Array.from({ length: 5 }, (_, i) => `<path d="M0-4C-14-13-13-29 0-28 13-29 14-13 0-4Z" fill="#f0bd4f" transform="rotate(${i * 72})"/>`).join('');
const mark = `${slot(118, 116, 172, 82, ...I)}${slot(302, 116, 92, 170, ...I)}${slot(118, 221, 92, 170, ...I)}${slot(222, 309, 172, 82, ...F)}<g transform="translate(256 261)">${petals}<circle r="6" fill="#fbf5e6"/></g>`;
writeFileSync(new URL('mark.svg', out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="104 104 304 312"><title>Fourth Seat</title>${mark}</svg>\n`);
const bg = '<defs><radialGradient id="f" cx=".5" cy=".36" r=".8"><stop offset="0" stop-color="#2f8260"/><stop offset=".6" stop-color="#1f6b4c"/><stop offset="1" stop-color="#124a35"/></radialGradient></defs>';
// Full-bleed square: the mark stays inside the 80% maskable safe zone. The OS applies the corner mask.
writeFileSync(new URL('app-icon.svg', out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><title>Fourth Seat</title>${bg}<rect width="512" height="512" fill="url(#f)"/>${mark}</svg>\n`);
writeFileSync(new URL('favicon.svg', out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="66 66 380 380"><title>Fourth Seat</title>${bg}<rect x="66" y="66" width="380" height="380" rx="84" fill="#1f6b4c"/>${mark}</svg>\n`);
