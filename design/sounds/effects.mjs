// The game's sound effects as notes for SoundFont instruments. Everything with pitch is in F major, like the music.
import { DRUMS, RATE } from './synth.mjs';
import { damp, fromDb, mix, pass, trim } from './audio.mjs';

const VIBES = 11;
const MARIMBA = 12;
const CELESTA = 8;
const WOODBLOCK = 115;
const BASS = 32;
const BRUSHES = 40;
const CASTANET = 85;
const LOW_BLOCK = 77;
const SWIRL = 40;
const MARACAS = 70;

const [F2, C4, F4, G4, A4, C5, D5, F5, G5, A5, C6, F6] = [41, 60, 65, 67, 69, 72, 74, 77, 79, 81, 84, 89];

/** Notes start this long into a sound, to give the MP3 encoder room. */
const LEAD = 0.02;

export async function buildEffects(render) {
  /** One instrument playing `[time, key, velocity, length]` notes, in a small quiet room. */
  const play = (program, notes, seconds, reverb = 45) =>
    render({
      instruments: { 0: { program, reverb } },
      notes: notes.map(([at, key, velocity, length = 1]) => ({ at: at + LEAD, channel: 0, key, velocity, length })),
      seconds,
    });
  const hit = (key, velocity, seconds, kit = 0) =>
    render({ instruments: { [DRUMS]: { program: kit } }, notes: [{ at: LEAD, channel: DRUMS, key, velocity, length: seconds }], seconds: seconds + LEAD });

  // Two tiles touching: a tight wood block for the body, castanets for the hard edge, a low block for the table.
  // The second, softer contact a moment later is what makes it a tile and not a drum.
  const block = damp(await play(WOODBLOCK, [[0, 86, 100, 0.3]], 0.3, 0), LEAD + 0.012, 0.09);
  const block2 = damp(await play(WOODBLOCK, [[0, 90, 80, 0.3]], 0.3, 0), LEAD + 0.008, 0.07);
  const edge = damp(await hit(CASTANET, 100, 0.2), LEAD + 0.01, 0.06);
  const table = damp(await hit(LOW_BLOCK, 100, 0.2), LEAD + 0.015, 0.1);
  /** `bright`: the tone of the hit in Hz; lower is softer. */
  const clack = (bright) =>
    pass('low', bright, mix(0.2, [
      { data: block, gain: 1 },
      { data: edge, gain: 0.55 },
      { data: table, gain: 0.9 },
      { data: block2, at: 0.021, gain: 0.35 },
      { data: edge, at: 0.022, gain: 0.2 },
    ]));
  const tile = clack(6500);
  const soft = clack(2800);

  // Tiles sliding over felt: a brush stroke on a snare drum with a little shaker, and tiles coming to rest.
  // Swells and fades within 0.42 s, soonest loud: a push of the hand.
  const push = (value, i) => value * Math.sin(Math.PI * Math.min(1, i / (0.42 * RATE)) ** 0.7) ** 2;
  const swirl = pass('high', 500, await hit(SWIRL, 110, 0.5, BRUSHES)).map(push);
  const grain = damp(await hit(MARACAS, 90, 0.3), LEAD + 0.05, 0.2);

  const chime = await play(VIBES, [[0, F5, 62], [0.07, A5, 58], [0.14, C6, 60]], 1.3);
  const question = await play(VIBES, [[0, C5, 66, 0.5], [0.13, F5, 72]], 1.2);
  const nudge = await play(VIBES, [[0, A5, 55, 0.6]], 0.9);
  const sparkle = await play(CELESTA, [[0, C6, 60, 0.3], [0.09, F6, 62, 0.6]], 0.9);
  const no = damp(await play(MARIMBA, [[0, C4 + 5, 80, 0.12], [0.11, C4, 80, 0.2]], 0.5, 20), 0.2, 0.3);
  const run = await play(
    VIBES,
    [[0, F4, 74, 0.5], [0.1, A4, 74, 0.5], [0.2, C5, 76, 0.5], [0.3, D5, 78, 0.5], [0.4, F5, 82], [0.56, A5, 80], [0.72, F4, 60, 1.4], [0.72, C5, 64, 1.4], [0.72, G5, 74, 1.4], [0.72, C6, 84, 1.4]],
    2.6,
  );
  const stars = await play(CELESTA, [[0.72, C6, 56], [0.8, F6, 60]], 2.6);
  const low = await play(BASS, [[0.72, F2, 80, 1]], 2.6, 10);
  const rest = await play(VIBES, [[0, A4, 62, 0.45], [0.28, G4, 58, 0.45], [0.56, C4, 62, 1], [0.56, F4, 58, 1]], 2);

  const at = (seconds, data, level = 0) => ({ data, at: seconds, gain: fromDb(level) });
  /** `loud`: loudest 100 ms in dB as heard. A clack must stay under the same peak as a chime, so it cannot be as loud. */
  return {
    discard: { what: 'My discard: tile clack', loud: -21, data: trim(tile, 0.16) },
    discardOther: { what: 'Another player discards: softer clack', loud: -26, data: trim(soft, 0.16) },
    draw: { what: 'Another player draws: soft tick', loud: -30, data: trim(pass('low', 3500, block2), 0.1) },
    expose: { what: 'Call or expose: double clack, short chime', loud: -20, data: trim(mix(1.1, [at(0, tile, 4), at(0.085, tile, 5), at(0.16, chime, 0)]), 1.1, 0.4) },
    pass: { what: 'Charleston pass: swish', loud: -24, data: trim(mix(0.62, [at(0, swirl, 6), at(0.04, grain, -4), at(0.36, soft, -6), at(0.41, soft, -9)]), 0.6, 0.12) },
    swap: { what: 'Joker swap: clack, clack, sparkle', loud: -21, data: trim(mix(0.95, [at(0, tile, 0), at(0.11, tile, 2), at(0.17, sparkle, 3)]), 0.95, 0.35) },
    call: { what: 'You may call this tile: clack, rising two notes', loud: -20, data: trim(mix(1.15, [at(0, soft, 0), at(0.09, question, 0)]), 1.15, 0.4) },
    yourTurn: { what: 'My turn: tick and one gentle note', loud: -23, data: trim(mix(0.8, [at(0, soft, -8), at(0.05, nudge, 0)]), 0.8, 0.35) },
    refused: { what: 'Move not possible: two low wooden notes', loud: -23, data: trim(no, 0.42, 0.1) },
    mahjong: { what: 'Mahjong: short flourish', loud: -18, data: trim(mix(2.5, [at(0, run, 0), at(0, stars, -3), at(0, low, -4), at(0.72, tile, -2)]), 2.5, 0.9) },
    end: { what: 'Wall game or dead hand: soft low notes', loud: -22, data: trim(rest, 1.9, 0.7) },
    tick: { what: 'Last 3 seconds: quiet tick', loud: -27, data: trim(pass('low', 2600, block), 0.1) },
  };
}
