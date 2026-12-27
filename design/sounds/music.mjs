// The optional soundtrack: 32 bars (AABA) in F major for vibraphone, electric piano, upright bass and brushes.
// An original tune over the ordinary changes of its time, slow swing, nothing that asks for attention.
import { writeFileSync } from 'node:fs';
import { db, fromDb, loudness, mix, mp3, pass, peak, rms, soften, wav } from './audio.mjs';
import { DRUMS, RATE } from './synth.mjs';
import { envelope, heard } from './timing.mjs';

/** Four beats of 0.65 s (92 to the minute). A round number of samples at 44.1 and at 48 kHz, for a clean loop. */
const BEAT = 0.65;
const BARS = 32;
const LOOP = BARS * 4 * BEAT;
/** Music kept before and after the loop, so that wherever a decoder puts the first sample the loop is whole. */
const MARGIN = 0.25;

const [EPIANO, VIBES, BASS, BRUSHES] = [4, 11, 32, 40];
const [EPIANO_CH, BASS_CH, VIBES_CH] = [0, 1, 2];
/** Percussion that speaks at once. The kit's brush stroke (key 40) takes 180 to 350 ms to get loud: useless for a beat. */
const [SLAP, RIDE] = [39, 51];
const INSTRUMENTS = {
  [EPIANO_CH]: { program: EPIANO, volume: 74, reverb: 40 },
  [BASS_CH]: { program: BASS, volume: 100, reverb: 12 },
  [VIBES_CH]: { program: VIBES, volume: 92, reverb: 60 },
  [DRUMS]: { program: BRUSHES, volume: 84, reverb: 25 },
};
const VOICES = [
  { name: 'Brush slap', channel: DRUMS, key: SLAP },
  { name: 'Ride cymbal', channel: DRUMS, key: RIDE },
  { name: 'Upright bass', channel: BASS_CH },
  { name: 'Electric piano', channel: EPIANO_CH },
  { name: 'Vibraphone', channel: VIBES_CH },
];
/** Instruments whose notes ring into each other. That blurs "half way up", but not the moment a new note strikes. */
const RINGING = [EPIANO_CH, VIBES_CH];
const startOf = (channel, late) => (RINGING.includes(channel) ? late.strike : late.attack);
/** Percussion may be heard at most this far from the beat (ms); a note with a pitch may bloom later, but must start in time. */
const TOLERANCE = 15;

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

/** Melody, bar by bar: `beat:note:beats`. Off-beats are written x.5 and played as triplets. */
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

const swing = (beat) => (beat % 1 === 0.5 ? Math.floor(beat) + 2 / 3 : beat);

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
    // Drums, as plain as can be: the ride keeps time, a soft brush slap on two and four.
    for (let beat = 1; beat <= 4; beat++) {
      add(bar, beat, DRUMS, RIDE, 38 + uneven(beat + bar) / 2, 0.9);
      if (beat % 2) continue;
      add(bar, beat, DRUMS, SLAP, 46, 0.3);
      add(bar, beat + 0.5, DRUMS, RIDE, 26, 0.3);
    }
    MELODY[bar].forEach((text, i) => {
      const [beat, note, beats] = text.split(':');
      add(bar, Number(beat), 2, note, 70 + uneven(bar * 3 + i), Number(beats));
    });
  });
  return notes;
}

/** How late each note of an instrument is heard, in seconds: `${channel}:${key}` to delay. Measured, never guessed. */
async function measureDelays(render, notes) {
  const delays = new Map();
  for (const channel of new Set(notes.map((note) => note.channel))) {
    const keys = [...new Set(notes.filter((note) => note.channel === channel).map((note) => note.key))];
    const typical = (key) => notes.find((note) => note.channel === channel && note.key === key).velocity;
    const GAP = 2.5;
    const curve = envelope(
      await render({
        instruments: { [channel]: { ...INSTRUMENTS[channel], reverb: 0 } },
        notes: keys.map((key, i) => ({ at: 0.1 + i * GAP, channel, key, velocity: typical(key), length: 0.8 })),
        seconds: keys.length * GAP,
      }),
    );
    keys.forEach((key, i) => {
      const late = heard(curve, 0.1 + i * GAP);
      if (!late) throw new Error(`Channel ${channel} key ${key} makes no sound`);
      // A drum is placed by the middle of its rise, a note with a pitch by its start.
      delays.set(`${channel}:${key}`, (channel === DRUMS ? (late.attack + late.peak) / 2 : startOf(channel, late)) / 1000);
    });
  }
  return delays;
}

/** Every note of a rendered voice against the beat it was written on. */
function checkTiming({ name, channel }, notes, curve) {
  const times = [...new Set(notes.map((note) => note.at))];
  const found = times.map((at) => heard(curve, at + LOOP, { before: 70, after: 150 })).filter(Boolean);
  const range = (values) => {
    const sorted = values.toSorted((a, b) => a - b);
    return { least: sorted[0], middle: sorted[sorted.length >> 1], most: sorted.at(-1) };
  };
  const attack = range(found.map((late) => startOf(channel, late)));
  const top = range(found.map((late) => late.peak));
  const worst = Math.max(...(channel === DRUMS ? [attack, top] : [attack]).flatMap(({ least, most }) => [-least, most]));
  if (worst > TOLERANCE) console.warn(`${name} is up to ${worst} ms off the beat`);
  const text = ({ least, middle, most }) => `${middle} (${least} to ${most})`;
  return { worst, row: `| ${name} | ${times.length} | ${found.length} | ${text(attack)} | ${text(top)} |` };
}

export async function buildMusic(render, { FILES, PREVIEW }) {
  const once = song();
  const delays = await measureDelays(render, once);
  const seconds = LOOP * 2 + MARGIN + 0.1;
  const stems = [];
  const checks = [];
  for (const voice of VOICES) {
    const notes = once.filter((note) => note.channel === voice.channel && (voice.key ?? note.key) === note.key);
    // Three times round; the middle one starts with the last bar still ringing, exactly as it will when it repeats.
    const rounds = [0, 1, 2].flatMap((round) =>
      notes.map((note) => ({ ...note, at: Math.max(0, note.at + round * LOOP - delays.get(`${note.channel}:${note.key}`)) })),
    );
    const data = await render({ instruments: { [voice.channel]: INSTRUMENTS[voice.channel] }, notes: rounds, seconds, room: 0.35 });
    stems.push({ data });
    checks.push(checkTiming(voice, notes, envelope(data)));
  }
  const table = checks.map((check) => check.row).join('\n');
  if (checks.some((check) => check.worst > TOLERANCE)) throw new Error(`Off the beat:\n${table}`);
  const all = mix(seconds, stems);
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
\`music-seam.wav\` is the last four bars running into the first four, as they repeat in the game.

## Timing against the beat

Milliseconds between the beat a note is written on and the moment it is heard, for every note of the loop: middle value
(earliest to latest). "Attack" is half way up to the loudest point (for piano and vibraphone, which ring on: the first steep rise), "peak" is the loudest point (5 ms RMS). Measured on
each instrument's own track, which are then added up to the file that ships. The build stops if the attack of any
instrument, or the peak of a drum, is more than ${TOLERANCE} ms off. Notes too soft to tell from the one still ringing are not counted.

| Instrument | Notes | Measured | Attack | Peak |
|---|---|---|---|---|
${table}
`;
  const four = Math.round(16 * BEAT * RATE);
  const start = Math.round(MARGIN * RATE);
  const seam = new Float32Array(2 * four);
  seam.set(out.subarray(start + loop - four, start + loop));
  seam.set(out.subarray(start, start + four), four);
  writeFileSync(`${PREVIEW}/music-seam.wav`, wav(seam));
  writeFileSync(`${PREVIEW}/music.md`, text);
  console.log(text);
  return out;
}

