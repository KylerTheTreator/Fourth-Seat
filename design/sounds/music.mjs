// The optional soundtrack: 32 bars (AABA) in F major for vibraphone, electric piano, upright bass and brushes.
// An original tune over the ordinary changes of its time, slow swing, nothing that asks for attention.
import { writeFileSync } from 'node:fs';
import { db, fromDb, loudness, mp3, pass, peak, rms, soften } from './audio.mjs';
import { DRUMS, RATE } from './synth.mjs';

/** Four beats of 0.65 s (92 to the minute). A round number of samples at 44.1 and at 48 kHz, for a clean loop. */
const BEAT = 0.65;
const BARS = 32;
const LOOP = BARS * 4 * BEAT;
/** Music kept before and after the loop, so that wherever a decoder puts the first sample the loop is whole. */
const MARGIN = 0.25;

const [EPIANO, VIBES, BASS, BRUSHES] = [4, 11, 32, 40];
const NOTE = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const key = (name) => NOTE[name.slice(0, -1)] + 12 * (Number(name.at(-1)) + 1);

/** Chord: bass root and fifth, and four close notes for the right hand (no root: the bass has it). */
const CHORDS = {
  Fmaj7: ['F2', 'C3', 'A3 C4 E4 G4'],
  F6: ['F2', 'C3', 'A3 C4 D4 F4'],
  Dm7: ['D2', 'A2', 'F3 A3 C4 E4'],
  Gm7: ['G2', 'D3', 'F3 Bb3 D4 A4'],
  C7: ['C2', 'G2', 'E3 Bb3 D4 A4'],
  Am7: ['A2', 'E3', 'G3 C4 E4 B4'],
  D7: ['D2', 'A2', 'Gb3 C4 E4 A4'],
  Bbmaj7: ['Bb2', 'F3', 'A3 C4 D4 F4'],
  Bbm6: ['Bb2', 'F3', 'G3 Bb3 Db4 F4'],
};
// One entry per bar; two chords share a bar half and half.
const A1 = 'Fmaj7|Dm7|Gm7|C7|Am7|D7|Gm7|C7';
const A2 = 'Fmaj7|Dm7|Gm7|C7|Am7 D7|Gm7 C7|F6|F6';
const B = 'Bbmaj7|Bbm6|Am7|D7|Bbmaj7|Bbm6|Gm7|C7';
const A3 = 'Fmaj7|Dm7|Gm7|C7|Am7 D7|Gm7 C7|F6|Gm7 C7';
const CHANGES = [A1, A2, B, A3].join('|').split('|').map((bar) => bar.split(' '));

/** Melody, bar by bar: `beat:note:beats`. Off-beats are written x.5 and swung when played. */
const MELODY = `
1:A4:1.5 2.5:C5:1.5 4:D5:1 | 1:C5:3 | 1.5:Bb4:1 2.5:D5:1.5 4:F5:1 | 1:E5:3
1:E5:1.5 2.5:C5:1.5 4:B4:1 | 1:A4:3 | 1.5:Bb4:1 2.5:A4:1 3.5:G4:1.5 | 2:E4:2.5
1:A4:1.5 2.5:C5:1.5 4:D5:1 | 1:C5:3 | 1.5:Bb4:1 2.5:D5:1.5 4:F5:1 | 1:E5:2 3.5:D5:1.5
1:C5:2 3:A4:1.5 | 1:Bb4:1.5 2.5:G4:1 3.5:E4:1 | 1:F4:3.5 |
1:D5:1.5 2.5:F5:1.5 4:A5:1 | 1:G5:2 3:F5:1.5 | 1:E5:3 | 1.5:Gb5:1 2.5:E5:1 3.5:D5:1.5
1:D5:1.5 2.5:F5:1.5 4:A5:1 | 1:G5:2 3:F5:1.5 | 1:D5:3 | 2:E5:1 3:G5:1.5
1:A4:1.5 2.5:C5:1.5 4:D5:1 | 1:C5:3 | 1.5:Bb4:1 2.5:D5:1.5 4:F5:1 | 1:E5:2 3.5:D5:1.5
1:C5:2 3:A4:1.5 | 1:Bb4:1.5 2.5:G4:1 3.5:E4:1 | 1:F4:3.5 |`
  .trim()
  .split('\n')
  .flatMap((line) => line.split('|'))
  .map((bar) => bar.trim().split(/\s+/).filter(Boolean));

const swing = (beat) => (beat % 1 === 0.5 ? Math.floor(beat) + 0.64 : beat);

function song() {
  if (CHANGES.length !== BARS || MELODY.length !== BARS) throw new Error(`${CHANGES.length} bars of chords, ${MELODY.length} of melody`);
  const notes = [];
  const add = (bar, beat, channel, note, velocity, beats) =>
    notes.push({ at: (bar * 4 + swing(beat) - 1) * BEAT, channel, key: typeof note === 'string' ? key(note) : note, velocity, length: beats * BEAT });
  // Fixed "human" unevenness, so that every build is the same.
  const uneven = (i) => ((i * 37) % 11) - 5;
  CHANGES.forEach((chords, bar) => {
    chords.forEach((name, half) => {
      const [root, fifth, hand] = CHORDS[name];
      const start = half * 2 + 1;
      const split = chords.length > 1;
      // Bass in two.
      add(bar, start, 1, root, 78 + uneven(bar), 1.8);
      if (!split) add(bar, 3, 1, fifth, 68 + uneven(bar + 3), 1.7);
      // Chords: long on the first beat, a light answer on the off-beat every other bar.
      hand.split(' ').forEach((note, i) => add(bar, start, 0, note, 44 + uneven(bar + i) / 2, split ? 1.7 : bar % 2 ? 2.2 : 3.4));
      if (!split && bar % 2) hand.split(' ').forEach((note, i) => add(bar, 3.5, 0, note, 34 + uneven(bar + i) / 2, 0.9));
    });
    // Brushes: a closed hi-hat on two and four, the ride only as air (the strokes come in below).
    for (let beat = 1; beat <= 4; beat++) {
      if (beat % 2 === 0) add(bar, beat, DRUMS, 44, 42, 0.5);
      add(bar, beat, DRUMS, 51, 34 + uneven(beat + bar) / 2, 0.9);
      if (beat % 2 === 0) add(bar, beat + 0.5, DRUMS, 51, 24, 0.4);
    }
    MELODY[bar].forEach((text, i) => {
      const [beat, note, beats] = text.split(':');
      add(bar, Number(beat), 2, note, 70 + uneven(bar * 3 + i), Number(beats));
    });
  });
  return notes;
}

export async function buildMusic(render, { FILES, PREVIEW }) {
  const once = song();
  // Three times round; the middle one starts with the last bar still ringing, exactly as it will when it repeats.
  const rounds = [0, 1, 2].flatMap((round) => once.map((note) => ({ ...note, at: note.at + round * LOOP })));
  const all = await render({
    instruments: {
      0: { program: EPIANO, volume: 74, reverb: 40 },
      1: { program: BASS, volume: 100, reverb: 12 },
      2: { program: VIBES, volume: 92, reverb: 60 },
      [DRUMS]: { program: BRUSHES, volume: 84, reverb: 25 },
    },
    notes: rounds,
    seconds: LOOP * 2 + MARGIN + 0.1,
    room: 0.35,
  });
  // The font's brush stroke is an endless loop that ignores the end of its note, so it is shaped here: one soft
  // stroke per beat, longer and a little stronger on two and four.
  const long = await render({ instruments: { [DRUMS]: { program: BRUSHES } }, notes: [{ at: 0, channel: DRUMS, key: 40, velocity: 60, length: 1 }], seconds: BEAT });
  const stroke = long.map((value, i) => value * Math.sin(Math.PI * (i / long.length) ** 0.8) ** 2);
  for (let beat = 0; (beat + 1) * BEAT * RATE < all.length; beat++) {
    const start = Math.round(beat * BEAT * RATE);
    const gain = beat % 2 ? 0.42 : 0.28;
    for (let i = 0; i < stroke.length; i++) all[start + i] += stroke[i] * gain;
  }
  const from = Math.round((LOOP - MARGIN) * RATE);
  const cut = pass('low', 9000, pass('high', 45, all)).slice(from, from + Math.round((LOOP + 2 * MARGIN) * RATE));
  // Well under the effects: it must never cover a tile.
  const gain = fromDb(-23 - loudness(cut));
  const out = soften(cut.map((value) => value * gain), -9);
  const file = await mp3(out, 64);
  writeFileSync(`${FILES}/music.mp3`, file);
  writeFileSync('src/ui/sound/musicLoop.ts', `/** Written by design/sounds/render.mjs: where the music file repeats, in seconds. */\nexport const MUSIC_LOOP = { loopStart: ${MARGIN}, loopEnd: ${Number((MARGIN + LOOP).toFixed(4))} };\n`);
  const loop = Math.round(LOOP * RATE);
  const size = Math.round(2 * MARGIN * RATE);
  const difference = out.subarray(0, size).map((value, i) => value - out[i + loop]);
  const text = `# Music

Written by \`node design/sounds/render.mjs music\`. ${LOOP.toFixed(1)} s loop, ${(file.length / 1024).toFixed(0)} KB MP3.
Peak ${db(peak(out)).toFixed(1)} dBFS, RMS ${rms(out).toFixed(1)} dBFS, loudest 100 ms as heard ${loudness(out).toFixed(1)} dB.
Seam: the half second around the start against the same music one loop later differs by ${db(peak(difference)).toFixed(1)} dBFS at most.
`;
  writeFileSync(`${PREVIEW}/music.md`, text);
  console.log(text);
  return out;
}

