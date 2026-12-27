// Level measurement, shaping, and WAV and MP3 files. Mono Float32Array throughout.
import { createMp3Encoder } from 'wasm-media-encoders';
import { RATE } from './synth.mjs';

export const db = (value) => 20 * Math.log10(Math.max(value, 1e-9));
export const fromDb = (value) => 10 ** (value / 20);
export const peak = (data) => data.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

function biquad(data, [b0, b1, b2, a1, a2]) {
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return data.map((x) => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  });
}

/** Butterworth filters, 12 dB per octave. */
export function pass(kind, frequency, data) {
  const w = (2 * Math.PI * frequency) / RATE;
  const alpha = Math.sin(w) / Math.SQRT2;
  const cos = Math.cos(w);
  const b = kind === 'low' ? (1 - cos) / 2 : (1 + cos) / 2;
  const a0 = 1 + alpha;
  return biquad(data, [b / a0, (kind === 'low' ? 2 * b : -2 * b) / a0, b / a0, (-2 * cos) / a0, (1 - alpha) / a0]);
}

/** ITU-R BS.1770 K-weighting for 44.1 kHz: how loud it is to an ear. */
const kWeighted = (data) =>
  biquad(biquad(data, [1.5308412300503478, -2.6509799951547297, 1.1690790799215869, -1.6636551132560204, 0.7125954280732254]), [1, -2, 1, -1.9891696736297957, 0.9891990357870394]);

function rmsOver(data, seconds) {
  const size = Math.min(data.length, Math.round(seconds * RATE));
  let sum = 0;
  let most = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i] ** 2 - (i >= size ? data[i - size] ** 2 : 0);
    most = Math.max(most, sum);
  }
  return Math.sqrt(most / size);
}

/** Loudest 100 ms as heard, in dB. Fair between a click and a chime, which an average over the file is not. */
export const loudness = (data) => db(rmsOver(kWeighted(data), 0.1)) - 0.691;
/** Plain RMS from the first to the last audible moment. */
export function rms(data) {
  const loud = (value) => Math.abs(value) > 0.001;
  const from = data.findIndex(loud);
  if (from < 0) return -Infinity;
  const part = data.subarray(from, data.findLastIndex(loud) + 1);
  return db(Math.sqrt(part.reduce((sum, value) => sum + value ** 2, 0) / part.length));
}

/** Rounds off peaks above the ceiling instead of clipping them. */
export function soften(data, ceilingDb) {
  const max = fromDb(ceilingDb);
  const knee = max * 0.7;
  return data.map((x) => {
    const size = Math.abs(x);
    return size <= knee ? x : Math.sign(x) * (knee + (max - knee) * Math.tanh((size - knee) / (max - knee)));
  });
}

/** Cut to length with a fade, so that nothing ends in a click. */
export function trim(data, seconds, fade = 0.03) {
  const length = Math.min(data.length, Math.round(seconds * RATE));
  const from = length - Math.round(fade * RATE);
  return data.slice(0, length).map((value, i) => (i < from ? value : value * Math.cos(((i - from) / (length - from)) * (Math.PI / 2)) ** 2));
}

/** Shorten the ring: full level for `hold` seconds, then falling 60 dB in `fall` seconds. */
export const damp = (data, hold, fall) => data.map((value, i) => value * 10 ** (-3 * Math.max(0, i / RATE - hold) / fall));

export function mix(seconds, layers) {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (const { data, at = 0, gain = 1 } of layers) {
    const start = Math.round(at * RATE);
    for (let i = 0; i < data.length && start + i < out.length; i++) out[start + i] += data[i] * gain;
  }
  return out;
}

export function wav(data) {
  const file = Buffer.alloc(44 + data.length * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + data.length * 2, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(data.length * 2, 40);
  data.forEach((value, i) => file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), 44 + i * 2));
  return file;
}

export async function mp3(data, bitrate) {
  const encoder = await createMp3Encoder();
  encoder.configure({ sampleRate: RATE, channels: 1, bitrate });
  const parts = [];
  for (let i = 0; i < data.length; i += RATE) parts.push(Buffer.from(encoder.encode([data.subarray(i, i + RATE)])));
  parts.push(Buffer.from(encoder.finalize()));
  return Buffer.concat(parts);
}
