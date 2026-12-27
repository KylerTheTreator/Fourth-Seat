// Where a note is really heard. A sample may start softly, so "started on the beat" is not "heard on the beat".
import { RATE } from './synth.mjs';

/** Samples in a millisecond: not a whole number, and rounding it would drift by a fifth of a second within the music. */
const STEP = RATE / 1000;
/** Loudness curve: one RMS value per millisecond, each over the 5 ms around it. */
export function envelope(data) {
  const half = Math.round(RATE * 0.0025);
  const sums = new Float64Array(data.length + 1);
  for (let i = 0; i < data.length; i++) sums[i + 1] = sums[i] + data[i] ** 2;
  return Float64Array.from({ length: Math.floor(data.length / STEP) }, (_, ms) => {
    const from = Math.max(0, Math.round(ms * STEP) - half);
    const to = Math.min(data.length, Math.round(ms * STEP) + half);
    return Math.sqrt((sums[to] - sums[from]) / (to - from));
  });
}

/**
 * How late (ms) the note due at `at` seconds is heard: `attack` = half way up from what still rings to its loudest point,
 * `peak` = that loudest point, `strike` = the first steep
 * rise (at least 30% of the steepest: the notes of a chord ripple against each other afterwards), which can be told even
 * while earlier notes ring on. Null if nothing new sounds there.
 */
export function heard(curve, at, { before = 40, after = 300 } = {}) {
  const due = Math.round(at * 1000);
  const from = Math.max(0, due - before);
  let peak = from;
  for (let ms = from; ms < Math.min(curve.length, due + after); ms++) if (curve[ms] > curve[peak]) peak = ms;
  let low = peak;
  for (let ms = peak; ms >= from; ms--) if (curve[ms] < curve[low]) low = ms;
  if (curve[peak] < 1e-5 || curve[low] > curve[peak] * 0.7) return null;
  const half = (curve[low] + curve[peak]) / 2;
  let attack = peak;
  while (attack > low && curve[attack - 1] >= half) attack--;
  const rise = (ms) => (curve[ms + 5] ?? 0) - (curve[ms - 5] ?? 0);
  let steepest = 0;
  for (let ms = from; ms <= peak; ms++) steepest = Math.max(steepest, rise(ms));
  let strike = from;
  while (rise(strike) < steepest * 0.3) strike++;
  return { attack: attack - due, strike: strike - due, peak: peak - due };
}
