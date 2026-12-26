// Drawing helpers for the tile generator. Every face lives in a 60x80 viewBox.
export const C = {
  red: 'var(--tile-red,#b3231c)', green: 'var(--tile-green,#0f6b48)', blue: 'var(--tile-blue,#1c3f8c)',
  ink: 'var(--tile-ink,#1d2433)', gold: 'var(--tile-gold,#c98a1b)', rose: 'var(--tile-rose,#d9566b)',
  blush: 'var(--tile-blush,#f3b9bd)', leaf: 'var(--tile-leaf,#4d9a5c)', sky: 'var(--tile-sky,#5b86c9)',
  plum: 'var(--tile-plum,#73408a)', face: 'var(--tile-face,#fbf5e6)',
};
export const n = (v) => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.');
const pt = (p) => `${n(p[0])} ${n(p[1])}`;

/** Closed or open Catmull-Rom spline through pts, as cubic béziers. */
const spline = (pts) => {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += `C${pt([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6])} ${pt([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6])} ${pt(p2)}`;
  }
  return d;
};
/** A brush stroke: centre-line points [x, y, width]; returns a filled outline path. */
export const brush = (pts) => {
  const L = [], R = [];
  pts.forEach((p, i) => {
    const a = pts[i - 1] ?? p, b = pts[i + 1] ?? p;
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, w = p[2] / 2;
    L.push([p[0] - (dy / len) * w, p[1] + (dx / len) * w]);
    R.push([p[0] + (dy / len) * w, p[1] - (dx / len) * w]);
  });
  R.reverse();
  return `M${pt(L[0])}${spline(L)}L${pt(R[0])}${spline(R)}Z`;
};
export const path = (d, fill, extra = '') => `<path fill="${fill}" d="${d}"${extra}/>`;
export const line = (d, stroke, w, extra = '') =>
  `<path fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"${extra}/>`;
export const circle = (x, y, r, fill, extra = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${extra}/>`;
export const ring = (x, y, r, stroke, w) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke="${stroke}" stroke-width="${w}"/>`;
export const g = (inner, attrs) => `<g ${attrs}>${inner}</g>`;

/** Petals pointing outward around (cx,cy). shape: round | point | notch | thin */
export const petals = (cx, cy, count, r0, r1, w, fill, { rot = 0, shape = 'round', extra = '' } = {}) => {
  let d = '';
  for (let i = 0; i < count; i++) {
    const a = ((rot + (360 / count) * i) * Math.PI) / 180;
    const P = (r, s) => [cx + Math.sin(a) * r + Math.cos(a) * s, cy - Math.cos(a) * r + Math.sin(a) * s];
    const h = w / 2, m = r0 + (r1 - r0) * 0.62;
    if (shape === 'point') d += `M${pt(P(r0, 0))}Q${pt(P(m, -h * 1.5))} ${pt(P(r1, 0))}Q${pt(P(m, h * 1.5))} ${pt(P(r0, 0))}Z`;
    else if (shape === 'notch') d += `M${pt(P(r0, 0))}C${pt(P(m, -h * 1.7))} ${pt(P(r1 * 1.08, -h))} ${pt(P(r1 * 0.9, 0))}C${pt(P(r1 * 1.08, h))} ${pt(P(m, h * 1.7))} ${pt(P(r0, 0))}Z`;
    else d += `M${pt(P(r0, 0))}C${pt(P(m, -h * 1.5))} ${pt(P(r1, -h))} ${pt(P(r1, 0))}C${pt(P(r1, h))} ${pt(P(m, h * 1.5))} ${pt(P(r0, 0))}Z`;
  }
  return `<path fill="${fill}" d="${d}"${extra}/>`;
};
