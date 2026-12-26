import { C, n, brush, path, line, circle, ring, g, petals } from './lib.mjs';
import { han, letter } from './glyphs.mjs';

/* ---------- Bams ---------- */
const stick = (x, y, h, color, rot = 0, w = 4) => {
  const k = h / 2, a = w - 0.9, m = w * 0.56, q = w + 0.5;
  const body = `M${n(-a)} ${n(-k)}H${n(a)}Q${n(q)} ${n(-k + 1.5)} ${n(w)} ${n(-k + 3)}Q${n(m)} ${n(-k * 0.45)} ${n(w * 0.72)}-1.4Q${n(q)} 0 ${n(w * 0.72)} 1.4Q${n(m)} ${n(k * 0.45)} ${n(w)} ${n(k - 3)}Q${n(q)} ${n(k - 1.5)} ${n(a)} ${n(k)}H${n(-a)}Q${n(-q)} ${n(k - 1.5)} ${n(-w)} ${n(k - 3)}Q${n(-m)} ${n(k * 0.45)} ${n(-w * 0.72)} 1.4Q${n(-q)} 0 ${n(-w * 0.72)}-1.4Q${n(-m)} ${n(-k * 0.45)} ${n(-w)} ${n(-k + 3)}Q${n(-q)} ${n(-k + 1.5)} ${n(-a)} ${n(-k)}Z`;
  const shine = `M0 ${n(-k + 2.4)}V-3.2M0 3.2V${n(k - 2.4)}`;
  return g(path(body, color) + line(shine, C.face, 1.2), `transform="translate(${n(x)} ${n(y)})${rot ? `rotate(${rot})` : ''}"`);
};
const G = C.green, B = C.blue, R = C.red;
const rows = (specs) => specs.map((s) => stick(...s)).join('');
const bird = () => {
  const plumes = [[55, 37, 47, 38], [56, 49, 48, 44], [53, 61, 46, 50], [45, 70, 41, 55], [35, 74, 35, 58]];
  let s = '';
  plumes.forEach(([x, y, mx, my], i) => { s += path(brush([[27, 47, 2.2], [mx - 3, my, 2.4], [x, y, 1.6]]), i % 2 ? C.leaf : C.green); });
  plumes.forEach(([x, y]) => { s += circle(x - 1.2, y - 0.4, 4, C.green) + circle(x - 1.2, y - 0.4, 2.5, C.gold) + circle(x - 1.2, y - 0.4, 1.4, C.blue); });
  s += line('M20 58 19.4 66M25.4 58V65.6', C.gold, 1.5);
  s += path(brush([[5, 69, 1.4], [14, 66.6, 3], [27, 66.4, 2.4], [35, 64, 0.8]]), C.ink);
  s += path('M11 68C7 72 5.6 75.4 6 77.4 9.6 77 12.4 73.4 13 68.6Z', C.leaf);
  s += path('M19.6 24C14.2 24 12 28.6 13.6 33.4 14.6 36.6 12.2 39 11.6 44 10.8 52.4 15 59.6 23 60 31 60.2 36.4 54.6 35.8 47.8 35 40.8 25.6 40.4 25 34.4 24.8 32 26 30.8 25.6 28.4 25.2 25.8 22.8 24 19.6 24Z', C.blue);
  s += path('M12.2 41C15.6 44.6 15 51 19.4 57.6 17.8 59 15.4 57 13.8 54.6 11 50 11 45.6 12.2 41Z', C.red);
  s += path('M19 44.4C23 39.6 33 41.6 37.4 50 33.4 56.4 21.6 56.4 19 44.4Z', C.green) + line('M22.6 46.4C26 45.4 30 47 32.8 49.8M23.8 50C26.6 49.4 29 50.4 31 52.2', C.face, 1.1);
  s += path('M13.6 27.4 7 30.4 14 32Z', C.gold) + circle(18, 29, 2, C.face) + circle(17.7, 29, 1.1, C.ink);
  s += line('M20.4 24 19.8 19.4M22.4 24.4 24.4 19.8M24 25.8 28.2 22.6', C.green, 1.1) + circle(19.8, 18.8, 1.5, C.red) + circle(24.8, 19, 1.5, C.red) + circle(28.8, 22.2, 1.5, C.red);
  return g(s, 'transform="translate(4 5.4)scale(.93)"');
};
const bam = {
  1: bird,
  2: () => rows([[30, 34.6, 26, G, 0, 4.8], [30, 63, 26, B, 0, 4.8]]),
  3: () => rows([[30, 34.6, 26, B, 0, 4.7], [17.5, 63, 26, G, 0, 4.7], [42.5, 63, 26, G, 0, 4.7]]),
  4: () => rows([[18, 34.6, 26, B, 0, 4.7], [42, 34.6, 26, G, 0, 4.7], [18, 63, 26, G, 0, 4.7], [42, 63, 26, B, 0, 4.7]]),
  5: () => rows([[14, 35, 25, G], [46, 35, 25, B], [30, 49, 25, R], [14, 63, 25, B], [46, 63, 25, G]]),
  6: () => rows([14, 30, 46].flatMap((x) => [[x, 35, 25, G], [x, 63, 25, B]])),
  7: () => rows([[30, 30.4, 16.6, R], ...[14, 30, 46].flatMap((x, i) => [[x, 49, 16.6, i === 1 ? B : G], [x, 67.6, 16.6, i === 1 ? B : G]])]),
8: () => rows([[10, 35, 25, G, 0, 3.7], [23.4, 35, 24, B, -26, 3.7], [36.6, 35, 24, B, 26, 3.7], [50, 35, 25, G, 0, 3.7], [10, 63, 25, G, 0, 3.7], [23.4, 63, 24, B, 26, 3.7], [36.6, 63, 24, B, -26, 3.7], [50, 63, 25, G, 0, 3.7]]),
  9: () => rows([14, 30, 46].flatMap((x, i) => [30.4, 49, 67.6].map((y) => [x, y, 16.6, [G, R, B][i]]))),
};

/* ---------- Dots ---------- */
const dot = (x, y, r, color, deco = 'flower') => {
  let s = circle(x, y, r, color) + ring(x, y, r * 0.74, C.face, n(Math.max(0.9, r * 0.12)));
  if (deco === 'flower') s += petals(x, y, r > 10 ? 8 : 5, 0, r * 0.56, r * 0.34, C.face) + circle(x, y, r * 0.17, color);
  else s += circle(x, y, r * 0.34, C.face);
  return s;
};
const wheel = () => {
  let s = circle(30, 49, 25.5, C.green) + ring(30, 49, 23, C.face, 1);
  for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8; s += circle(30 + Math.sin(a) * 19.4, 49 - Math.cos(a) * 19.4, i % 2 ? 1.4 : 2.3, C.face); }
  s += circle(30, 49, 15.6, C.face) + circle(30, 49, 14, C.blue) + petals(30, 49, 8, 3, 12.8, 5.6, C.face, { shape: 'point' }) + petals(30, 49, 8, 2, 8.6, 3, C.red, { rot: 22.5 });
  return s + circle(30, 49, 4.4, C.face) + circle(30, 49, 3, C.red);
};
const dots = {
  1: wheel,
  2: () => dot(30, 35, 12.8, G) + dot(30, 63, 12.8, B),
  3: () => dot(15.4, 32.4, 10, B) + dot(30, 49, 10, R) + dot(44.6, 65.6, 10, G),
  4: () => dot(17, 35, 11.4, B) + dot(43, 35, 11.4, G) + dot(17, 63, 11.4, G) + dot(43, 63, 11.4, B),
  5: () => dot(15, 32.6, 9.4, B) + dot(45, 32.6, 9.4, G) + dot(30, 49, 9.4, R) + dot(15, 65.4, 9.4, G) + dot(45, 65.4, 9.4, B),
  6: () => [19, 41].map((x) => dot(x, 30, 8.4, G) + dot(x, 49, 8.4, R) + dot(x, 68, 8.4, R)).join(''),
  7: () => dot(13.4, 28.6, 6.4, G) + dot(30, 33.8, 6.4, G) + dot(46.6, 39, 6.4, G) + [19, 41].map((x) => dot(x, 53.6, 7.6, R) + dot(x, 69.6, 7.6, R)).join(''),
  8: () => [19, 41].map((x) => [28, 42, 56, 70].map((y) => dot(x, y, 6.6, B, 'core')).join('')).join(''),
  9: () => [[30, G], [49, R], [68, B]].map(([y, c]) => [12.6, 30, 47.4].map((x) => dot(x, y, 7.9, c)).join('')).join(''),
};

/* ---------- Craks, winds, dragons ---------- */
const NUM = ['', 'yi', 'er', 'san', 'si', 'wu', 'liu', 'qi', 'ba', 'jiu'];
const crak = (v) => han(NUM[v], 14, 21.5, 32, v === 1 ? 24 : 22, 4.2, C.blue) + han('wan', 11, 46.5, 38, 30, 3.5, C.red);
const wind = (k) => han(k, 9, 23, 42, 52, 5.4, C.ink);
const soap = () => {
  let s = `<rect x="9" y="24.5" width="42" height="50" rx="3" fill="none" stroke="${C.blue}" stroke-width="4"/><rect x="14.6" y="30" width="30.8" height="39" rx="1.5" fill="none" stroke="${C.blue}" stroke-width="1.3"/>`;
  const fret = 'M0 9V0H9M3.6 9.6V3.6H9.6';
  for (const [x, y, sx, sy] of [[18.4, 33.8, 1, 1], [41.6, 33.8, -1, 1], [18.4, 65.2, 1, -1], [41.6, 65.2, -1, -1]]) s += line(fret, C.blue, 1.5, ` transform="translate(${x} ${y})scale(${sx} ${sy})"`);
  return s;
};

/* ---------- Flowers: eight different silhouettes ---------- */
const leafAt = (x, y, len, rot, c = C.leaf) => path(`M0 0Q${n(len * 0.42)} ${n(-len * 0.5)} ${n(len)} 0Q${n(len * 0.42)} ${n(len * 0.36)} 0 0Z`, c, ` transform="translate(${x} ${y})rotate(${rot})"`) + line(`M${n(len * 0.15)} 0H${n(len * 0.75)}`, C.face, 0.7, ` transform="translate(${x} ${y})rotate(${rot})"`);
const stamens = (x, y, count, r, c = C.gold) => {
  let s = '', d = '';
  for (let i = 0; i < count; i++) { const a = (i * 2 * Math.PI) / count + 0.3, px = x + Math.sin(a) * r, py = y - Math.cos(a) * r; d += `M${n(x)} ${n(y)}L${n(px)} ${n(py)}`; s += circle(px, py, 1.1, c); }
  return line(d, c, 0.7) + s;
};
const plumB = (x, y, r, rot, c = C.rose) => petals(x, y, 5, 0, r, r * 1.02, c, { rot }) + petals(x, y, 5, r * 0.1, r * 0.55, r * 0.3, C.blush, { rot }) + stamens(x, y, 7, r * 0.42) + circle(x, y, r * 0.13, C.red);
const flowers = {
  // plum blossom on a branch
  1: () => path(brush([[10, 78, 3.6], [20, 63, 3], [29, 53, 2.6], [47, 36, 1.8], [53, 24, 0.7]]), C.ink) + path(brush([[21, 62, 2], [38, 63, 1.6], [51, 57, 0.6]]), C.ink) + plumB(23, 39, 15, 10) + plumB(43, 61, 10.5, 40) + circle(50, 34, 3, C.rose) + circle(54, 25, 2.1, C.rose) + circle(13, 60, 2.4, C.rose),
  // orchid
  2: () => path(brush([[27, 78, 1.8], [30, 62, 2], [27, 46, 1.4]]), C.green) + path(brush([[27, 78, 2], [12, 66, 3.6], [5, 48, 0.4]]), C.green) + path(brush([[27, 78, 2], [46, 70, 3.8], [55, 54, 0.4]]), C.green) + path(brush([[27, 78, 1.6], [40, 75, 3], [54, 74, 0.4]]), C.leaf)
    + petals(30, 41, 3, 0, 20, 10, C.plum, { shape: 'point' }) + petals(30, 41, 2, 0, 19, 16, C.plum, { rot: 68, shape: 'round' }).replace('/>', ' opacity=".85"/>') + path('M30 41C24 44 23 52 30 57 37 52 36 44 30 41Z', C.rose) + path('M30 43C27.6 45 27.6 49 30 52 32.4 49 32.4 45 30 43Z', C.gold) + circle(30, 40, 2.2, C.face),
  // chrysanthemum
  3: () => path(brush([[30, 78, 2.2], [31, 64, 2.2], [30, 50, 2]]), C.green) + leafAt(31, 73, 17, -20) + leafAt(30, 75, 17, 200) + petals(30, 43, 18, 3, 22.5, 5, C.gold) + petals(30, 43, 14, 2, 16.5, 4.2, C.red, { rot: 9 }) + petals(30, 43, 11, 1, 10.5, 3.4, C.gold) + circle(30, 43, 3.4, C.red),
  // lotus
  4: () => path('M4 66Q30 56 56 66 50 76 30 76 10 76 4 66Z', C.green) + line('M30 62V75M30 63 14 70M30 63 46 70', C.face, 0.8)
    + g(path('M30 60C12 60 5 49 4 40 14 40 24 46 30 60ZM30 60C48 60 55 49 56 40 46 40 36 46 30 60Z', C.rose) + path('M30 60C16 54 12 42 14 30 24 34 30 46 30 60ZM30 60C44 54 48 42 46 30 36 34 30 46 30 60Z', C.blush) + path('M30 60C20 48 20 34 30 23 40 34 40 48 30 60Z', C.rose) + line('M30 30V52M26 38Q27 48 29.4 55M34 38Q33 48 30.6 55', C.face, 0.8), ''),
  // peony
  5: () => leafAt(20, 62, 19, 150) + leafAt(40, 62, 19, 30) + path(brush([[30, 78, 2.4], [30, 60, 2.2]]), C.green) + petals(30, 45, 7, 0, 22, 17, C.red, { shape: 'notch' }) + petals(30, 45, 7, 0, 17, 13, C.rose, { shape: 'notch', rot: 25 }) + petals(30, 45, 6, 0, 11.5, 10, C.red, { shape: 'notch' }) + petals(30, 45, 5, 0, 7, 6, C.blush, { rot: 20 }) + stamens(30, 45, 6, 4),
  // iris
  6: () => path(brush([[30, 78, 2.4], [30, 56, 2.4]]), C.green) + path(brush([[29, 78, 2], [16, 66, 3.6], [10, 50, 0.4]]), C.green) + path(brush([[31, 78, 2], [45, 66, 3.6], [51, 52, 0.4]]), C.leaf)
    + path('M30 48C20 40 20 28 30 20 40 28 40 40 30 48Z', C.sky) + path('M30 47C18 47 14 38 17 26 26 30 30 38 30 47ZM30 47C42 47 46 38 43 26 34 30 30 38 30 47Z', C.blue) + path('M30 46C18 42 7 47 7 57 15 62 27 58 30 46ZM30 46C42 42 53 47 53 57 45 62 33 58 30 46Z', C.sky) + path('M30 46C24 51 24 60 30 65 36 60 36 51 30 46Z', C.blue) + line('M30 49V58M26 49.6Q19 49.6 14 54.6M34 49.6Q41 49.6 46 54.6', C.gold, 1.8),
  // camellia: broad overlapping petals, big gold centre
  7: () => leafAt(24, 60, 22, 125) + leafAt(37, 60, 22, 48) + leafAt(42, 36, 15, -35) + petals(30, 45, 6, 0, 20.5, 20, C.blush, { rot: 30 }) + petals(30, 45, 6, 0, 20.5, 20, 'none', { rot: 30, extra: ` stroke="${C.rose}" stroke-width="1"` }) + petals(30, 45, 6, 3, 14, 5, C.rose, { shape: 'point', rot: 30 }) + circle(30, 45, 6.2, C.gold) + stamens(30, 45, 9, 5.4, C.red) + circle(30, 45, 2, C.face),
  // sunflower-like daisy pair
  8: () => path(brush([[22, 78, 2], [24, 60, 2], [22, 44, 1.6]]), C.green) + path(brush([[25, 78, 2], [38, 72, 1.8], [43, 62, 1.4]]), C.green) + leafAt(23, 71, 14, 195) + petals(23, 39, 12, 4, 17.5, 6, C.sky, { shape: 'point' }) + petals(23, 39, 12, 4, 14, 3.4, C.blue, { shape: 'point', rot: 15 }) + circle(23, 39, 5.4, C.gold) + circle(23, 39, 2.6, C.red) + petals(44, 60, 9, 2.4, 11, 5, C.sky, { shape: 'point' }) + circle(44, 60, 3.6, C.gold) + circle(44, 60, 1.7, C.red),
};

/* ---------- Joker ---------- */
const joker = () => {
  let s = path('M30 45C27 33 21 26 12 25.4 5.6 25.2 2.8 31 5 38.4 8.2 34.6 12.4 35 14.4 39.4 16 43 16.4 47 17 50.4Z', C.red)
    + path('M30 45C33 33 39 26 48 25.4 54.4 25.2 57.2 31 55 38.4 51.8 34.6 47.6 35 45.6 39.4 44 43 43.6 47 43 50.4Z', C.green)
    + path('M19.4 47C20 36 24 28 30 20.6 36 28 40 36 40.6 47Z', C.blue);
  s += path('M17.4 48.4C17.4 60.4 22.6 66.4 30 66.4 37.4 66.4 42.6 60.4 42.6 48.4Z', C.face) + line('M17.4 48.4C17.4 60.4 22.6 66.4 30 66.4 37.4 66.4 42.6 60.4 42.6 48.4', C.ink, 1.3);
  s += path('M15.6 46.2Q30 41 44.4 46.2V50.4Q30 45.4 15.6 50.4Z', C.gold);
  s += circle(24.6, 53.4, 1.6, C.ink) + circle(35.4, 53.4, 1.6, C.ink) + line('M23.6 58.4Q30 64.4 36.4 58.4', C.red, 1.7) + circle(21.4, 57.6, 1.5, C.blush) + circle(38.6, 57.6, 1.5, C.blush);
  s += circle(5.4, 39.6, 3.1, C.gold) + circle(54.6, 39.6, 3.1, C.gold) + circle(30, 20.4, 3.1, C.gold);
  let x = 8.6;
  for (const ch of 'JOKER') { s += letter(ch, x, 69.6, 0.66, C.ink, 3); x += 9.4; }
  return s;
};

/* ---------- Back: butterscotch with an embossed pinwheel of four seats ---------- */
const back = () => {
  const dk = 'var(--tile-back-ink,#a5590f)', lt = 'var(--tile-back-light,#f3bd62)';
  let s = `<rect width="60" height="80" fill="var(--tile-back,#dd9330)"/><rect x="5" y="5" width="50" height="70" rx="5" fill="none" stroke="${dk}" stroke-width="1.4"/><rect x="8.4" y="8.4" width="43.2" height="63.2" rx="3" fill="none" stroke="${lt}" stroke-width=".9"/>`;
  for (let i = 0; i < 4; i++) s += `<rect x="-6.5" y="-15.4" width="15" height="8.6" rx="2" fill="${dk}" transform="translate(30 40)rotate(${i * 90})"/>`;
  s += petals(30, 40, 4, 0, 6, 4.6, lt, { shape: 'point' });
  for (const [x, y] of [[30, 16.4], [30, 63.6]]) s += petals(x, y, 5, 0, 4.4, 3.6, dk, { rot: y > 40 ? 180 : 0 });
  return s;
};

/** name -> { label, left index, right index, colour, art } */
export const FACES = [];
const add = (name, label, left, right, color, art) => FACES.push({ name, label, left, right, color, art });
for (let v = 1; v <= 9; v++) add(`bam-${v}`, `${v} Bam`, v, 'B', C.green, bam[v]());
for (let v = 1; v <= 9; v++) add(`crak-${v}`, `${v} Crak`, v, 'C', C.red, crak(v));
for (let v = 1; v <= 9; v++) add(`dot-${v}`, `${v} Dot`, v, 'D', C.blue, dots[v]());
for (const [k, l, h] of [['n', 'North', 'bei'], ['e', 'East', 'dong'], ['w', 'West', 'xi'], ['s', 'South', 'nan']]) add(`wind-${k}`, l, k.toUpperCase(), '', C.ink, wind(h));
add('dragon-red', 'Red Dragon', 'R', 'D', C.red, han('zhong', 11, 22, 38, 54, 6, C.red));
add('dragon-green', 'Green Dragon', 'G', 'D', C.green, han('fa', 7, 22.5, 46, 53, 4.6, C.green));
add('dragon-white', 'White Dragon (Soap)', 'W', 'D', C.blue, soap());
for (let v = 1; v <= 8; v++) add(`flower-${v}`, 'Flower', 'F', '', C.plum, flowers[v]());
add('joker', 'Joker', 'J', '', C.red, joker());
add('back', 'Face-down tile', '', '', '', back());
