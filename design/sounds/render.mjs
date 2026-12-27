// Renders every sound of the game through FluidSynth:  node design/sounds/render.mjs [effects|music]
// Writes src/assets/sounds/*.mp3 and design/sounds-preview/ (WAV files and a table of levels). See README.md for the SoundFont.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { db, fromDb, loudness, mp3, peak, rms, soften, wav } from './audio.mjs';
import { buildEffects } from './effects.mjs';
import { RATE, openSynth } from './synth.mjs';

const FONT = 'tools/soundfont/GeneralUser-GS.sf2';
const FILES = 'src/assets/sounds';
const PREVIEW = 'design/sounds-preview';
/** Under -6 dBFS, with room for what MP3 adds. */
const CEILING = -7;
const only = process.argv[2];

if (!existsSync(FONT)) throw new Error(`${FONT} is missing: see design/sounds/README.md`);
const render = await openSynth(FONT);
for (const dir of [FILES, PREVIEW]) mkdirSync(dir, { recursive: true });

if (only !== 'music') {
  const rows = [];
  let bytes = 0;
  for (const [name, { what, loud, data }] of Object.entries(await buildEffects(render))) {
    let out = data;
    // Rounding the peaks takes some loudness away, so go round a few times.
    let gain = loud - loudness(data);
    for (let i = 0; i < 6; i++) {
      out = soften(data.map((value) => value * fromDb(gain)), CEILING);
      gain += loud - loudness(out);
    }
    const file = await mp3(out, 96);
    writeFileSync(`${FILES}/${name}.mp3`, file);
    writeFileSync(`${PREVIEW}/${name}.wav`, wav(out));
    bytes += file.length;
    rows.push(`| ${name} | ${what} | ${(out.length / RATE).toFixed(2)} | ${db(peak(out)).toFixed(1)} | ${rms(out).toFixed(1)} | ${loudness(out).toFixed(1)} | ${(file.length / 1024).toFixed(1)} |`);
  }
  const table = `# Sound previews

Written by \`node design/sounds/render.mjs\`; do not edit. The WAV files are what goes into the MP3 encoder.
Peak and RMS in dBFS (RMS from the first to the last audible moment). "Heard" is the loudest 100 ms with the ear's
weighting (ITU-R BS.1770), the fair way to compare a click with a chime.

| Sound | When | Seconds | Peak | RMS | Heard | MP3 KB |
|---|---|---|---|---|---|---|
${rows.join('\n')}

All effects together: ${(bytes / 1024).toFixed(0)} KB.
`;
  writeFileSync(`${PREVIEW}/README.md`, table);
  console.log(table);
}
if (only !== 'effects' && existsSync('design/sounds/music.mjs')) {
  const { buildMusic } = await import('./music.mjs');
  await buildMusic(render, { FILES, PREVIEW });
}
