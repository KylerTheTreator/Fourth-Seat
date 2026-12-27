// Four joker designs. JOKER_PICK is the one the app uses; the others are written to design/joker-options/ by build.mjs.
// To swap: change JOKER_PICK, then `node design/tile-gen/build.mjs`.
import { C, n, path, line, circle, petals } from './lib.mjs';

export const JOKER_PICK = 'D';

/** Circus capitals, 14 units high: heavy stems, wedge serifs. Filled, so they stay solid at rack size. */
const CAPS = {
  J: [9.6, 'M3.2 0H9.6V1.9H8.4V9.2C8.4 12.6 6.6 14.2 4 14.2 1.6 14.2.1 12.7.1 10.7.1 9.3.9 8.4 2.2 8.4 3.4 8.4 4 9.2 4 10.1 4 10.8 3.6 11.2 3.6 11.7 3.6 12.1 3.8 12.3 4.2 12.3 4.8 12.3 5 11.6 5 10V1.9H3.2Z'],
  O: [10.2, 'M5.1-.2C8.3-.2 10.2 2.8 10.2 7S8.3 14.2 5.1 14.2 0 11.2 0 7 1.9-.2 5.1-.2ZM5.1 1.8C4 1.8 3.7 4 3.7 7S4 12.2 5.1 12.2 6.5 10 6.5 7 6.2 1.8 5.1 1.8Z'],
  K: [10.6, 'M0 0H5V1.9H4.3V6.2L7 1.9H6.1V0H10.2V1.9H9.3L6.8 5.6 9.7 12.1H10.6V14H5.7V12.1H6.2L4.8 8.4 4.3 9.1V12.1H5V14H0V12.1H.8V1.9H0Z'],
  E: [9.2, 'M0 0H8.8V4.3H7.3C7.1 2.7 6.5 1.9 5.3 1.9H4.3V5.9H4.6C5.5 5.9 5.8 5.4 5.9 4.5H7.2V9.4H5.9C5.8 8.4 5.5 7.9 4.6 7.9H4.3V12.1H5.5C6.9 12.1 7.5 11.2 7.7 9.5H9.2V14H0V12.1H.8V1.9H0Z'],
  R: [10.4, 'M0 0H5.6C8.5 0 9.9 1.4 9.9 3.8 9.9 5.6 9 6.8 7.4 7.3L9.5 12.1H10.4V14H6.4L4.3 8V12.1H5V14H0V12.1H.8V1.9H0ZM4.3 1.9V6.1H4.9C6 6.1 6.4 5.4 6.4 4S6 1.9 4.9 1.9Z'],
};
const GAP = 0.9;
/** JOKER centred on x = 30, `w` wide and `h` high, top at `y`. bend > 0 lifts the middle letters. */
const word = (y, w, h, colors, bend = 0) => {
  const chars = [...'JOKER'], full = chars.reduce((sum, ch) => sum + CAPS[ch][0] + GAP, -GAP);
  const sx = w / full, sy = h / 14;
  let x = 30 - w / 2, s = '';
  chars.forEach((ch, i) => {
    const [cw, d] = CAPS[ch], t = (x + (cw * sx) / 2 - 30) / (w / 2);
    const dy = -bend * (1 - t * t), rot = bend ? (Math.atan((2 * bend * t) / (w / 2)) * 180) / Math.PI : 0;
    s += path(d, colors[i % colors.length], ` fill-rule="evenodd" transform="translate(${n(x + (cw * sx) / 2)} ${n(y + h / 2 + dy)})rotate(${n(rot)})scale(${sx.toFixed(3)} ${sy.toFixed(3)})translate(${n(-cw / 2)} -7)"`);
    x += (cw + GAP) * sx;
  });
  return s;
};
const lozenge = (x, y, w, h) => `M${n(x)} ${n(y - h)}L${n(x + w)} ${n(y)} ${n(x)} ${n(y + h)} ${n(x - w)} ${n(y)}Z`;

/** A: the word on a red ribbon, with a burst of lozenges above and below. */
const lettering = () => {
  const burst = (flip) => {
    let s = '';
    [[-68, C.green, 15], [-34, C.blue, 18], [0, C.red, 20], [34, C.blue, 18], [68, C.green, 15]].forEach(([a, c, r]) => {
      s += path(`M0-5L4-${n(r * 0.62)} 0-${r} -4-${n(r * 0.62)}Z`, c, ` transform="rotate(${a})"`);
    });
    for (const a of [-51, -17, 17, 51]) s += circle(Math.sin((a * Math.PI) / 180) * 17, -Math.cos((a * Math.PI) / 180) * 17, 1.7, C.gold);
    return `<g transform="translate(30 ${flip ? 57 : 42})${flip ? 'scale(1 -1)' : ''}">${s}</g>`;
  };
  return burst(false) + burst(true)
    + path('M1.6 38.4 8 36V60L1.6 62.4 4.4 50.4ZM58.4 38.4 52 36V60L58.4 62.4 55.6 50.4Z', C.gold)
    + path('M4 40.4Q30 33.6 56 40.4V60.2Q30 53.4 4 60.2Z', C.red)
    + line('M6.4 42.6Q30 36.6 53.6 42.6M6.4 57Q30 51 53.6 57', C.gold, 0.9)
    + word(43.6, 45, 12, [C.face], 2.6);
};

/** B: a three-horned cap in two halves, big bells, nobody in it. */
const cap = () => {
  const horn = 'M30 63C30 45 27 32 17.6 29.4 7.4 26.8 1.8 36 4.6 50.4 7 43.4 11.6 42.6 13.2 48.4 14.4 53 14 58 13 63Z';
  const mirror = ' transform="matrix(-1 0 0 1 60 0)"';
  const cut = (d, extra = '') => line(d, C.face, 1.5, extra);
  const bell = (x, y) => circle(x, y, 4.5, C.gold) + line(`M${n(x - 4)} ${n(y - 0.2)}Q${n(x)} ${n(y + 1.6)} ${n(x + 4)} ${n(y - 0.2)}`, C.face, 1) + circle(x, y + 2.6, 0.9, C.ink);
  const art = path(horn, C.red) + path(horn, C.blue, mirror)
    + path('M30 23.4C22 31 17 46 17.6 63H30Z', C.blue) + path('M30 23.4C38 31 43 46 42.4 63H30Z', C.red)
    + cut('M30 23.4C22 31 17 46 17.6 63M30 23.4C38 31 43 46 42.4 63')
    + path(lozenge(24.6, 51, 3, 6.4) + lozenge(35.4, 51, 3, 6.4), C.face)
    + path('M10 66 14.5 77 20 68 25 78 30 68 35 78 40 68 45.5 77 50 66Z', C.green)
    + path('M9.4 60.6Q30 55 50.6 60.6V69Q30 63.4 9.4 69Z', C.gold) + cut('M9.4 60.6Q30 55 50.6 60.6M9.4 69Q30 63.4 50.6 69')
    + path([15.6, 22.8, 30, 37.2, 44.4].map((x) => lozenge(x, 61.9 + ((x - 30) / 20.6) ** 2 * 2.8, 2, 2.7)).join(''), C.red)
    + bell(5.4, 53) + bell(54.6, 53) + bell(30, 23.4);
  return `<g transform="translate(30 77)scale(.94)translate(-30 -77.6)">${art}</g>`;
};

/** C: a great initial J, inlaid, between four coloured diamonds. */
const monogram = () => {
  const J = 'M19.4 23H48.6V28.4H42.8V58C42.8 70.4 35.8 77 25.8 77 16.4 77 10.4 71.4 10.4 64 10.4 58.4 13.8 54.8 18.6 54.8 23 54.8 25.8 57.8 25.8 61.6 25.8 65 23.8 66.4 23.8 68.8 23.8 70.6 25 71.6 26.8 71.6 29.8 71.6 31 69 31 63V28.4H19.4Z';
  return path(J, C.red) + line('M36.9 32V60.6Q36.6 69 32.4 72.4', C.face, 1.5) + path(lozenge(36.9, 46, 3.6, 6.6), C.face) + path(lozenge(36.9, 46, 2, 4), C.gold)
    + circle(18.2, 62, 2.9, C.gold)
    + path(lozenge(17.6, 42.6, 6.6, 9.6), C.blue) + path(lozenge(17.6, 42.6, 2.6, 4), C.face)
    + path(lozenge(51.4, 41, 4.4, 7) + lozenge(51.4, 63, 4.4, 7), C.green) + path(lozenge(51.4, 52, 2.6, 3.4) + lozenge(7.6, 52.4, 2.2, 3) + lozenge(27.4, 52.4, 2.2, 3) + lozenge(27.4, 33.6, 2.2, 3), C.gold);
};

/** D: harlequin cloth above and below the word. The only face with solid pattern from edge to edge. */
const harlequin = () => {
  const x0 = 4, x1 = 56, w = (x1 - x0) / 6;
  const seam = 0.65;
  // Half diamonds hanging from the edge at `y` (dir 1 = down, -1 = up); r rounds the panel's outer corners.
  const halves = (y, reach, dir, r) => [0, 2, 4, 6].map((i) => {
    const x = x0 + i * w, l = x - w + seam, e = x + w - seam, tip = `${n(x)} ${n(y + dir * reach)}`;
    if (i === 0) return `M${n(x)} ${n(y + dir * r)}Q${n(x)} ${n(y)} ${n(x + r)} ${n(y)}H${n(e)}L${tip}Z`;
    if (i === 6) return `M${n(x)} ${n(y + dir * r)}Q${n(x)} ${n(y)} ${n(x - r)} ${n(y)}H${n(l)}L${tip}Z`;
    return `M${n(l)} ${n(y)}H${n(e)}L${tip}Z`;
  }).join('');
  // One strip of cloth: whole diamonds along the middle, halves along both long edges, ivory seams between.
  const cloth = (top, h, first, last, r1, r2) => {
    const k = h / 2, mid = [1, 3, 5].map((i) => x0 + i * w);
    return path(halves(top, k - seam, 1, r1), first) + path(halves(top + h, k - seam, -1, r2), last)
      + path(mid.map((x) => lozenge(x, top + k, w - seam, k - seam)).join(''), C.red) + path(mid.map((x) => lozenge(x, top + k, 1.7, 1.9)).join(''), C.face);
  };
  return cloth(22.4, 16.6, C.blue, C.green, 2.6, 0) + cloth(60.4, 16.6, C.green, C.blue, 0, 2.6)
    + line(`M${x0 + 0.6} 41H${x1 - 0.6}M${x0 + 0.6} 58.4H${x1 - 0.6}`, C.gold, 1.3) + word(43.3, 52, 12.8, [C.ink]);
};

export const JOKERS = [
  { id: 'A', name: 'lettering', label: 'Ribbon lettering', art: lettering() },
  { id: 'B', name: 'cap', label: 'Cap and bells', art: cap() },
  { id: 'C', name: 'monogram', label: 'J monogram', art: monogram() },
  { id: 'D', name: 'harlequin', label: 'Harlequin', art: harlequin() },
];
