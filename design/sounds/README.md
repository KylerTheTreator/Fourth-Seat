# How the sounds are made

Every sound of the game is played by FluidSynth from a real SoundFont, then trimmed, levelled and stored as a small MP3.
Nothing is an oscillator. Tile clacks are wood block and castanet samples layered; the swish is a brush stroke on a snare.

| File | What |
|---|---|
| `effects.mjs` | The effects: notes, layers and loudness targets |
| `music.mjs` | The optional soundtrack: chords, melody, bass and brushes, bar by bar |
| `synth.mjs` | FluidSynth from Node (npm `js-synthesizer`, a dev dependency, nothing installed on the machine) |
| `timing.mjs` | Measures when a note is really heard, so that every voice of the music lands on the beat |
| `audio.mjs` | Levels, trimming, WAV and MP3 (npm `wasm-media-encoders`, LAME) |
| `render.mjs` | Runs it all |

## Build them again

1. Get the SoundFont: GeneralUser GS 2.0.3 by S. Christian Collins, `GeneralUser-GS.sf2` (32,319,396 bytes, SHA-256
   `9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe`), from
   https://github.com/mrbumpy409/GeneralUser-GS or http://www.schristiancollins.com. Put it in `tools/soundfont/`.
   `tools/` is ignored by git: the font is not part of this repository.
2. `node design/sounds/render.mjs` (about a minute; `effects` or `music` for one of the two).

This writes `src/assets/sounds/*.mp3`, `src/ui/sound/musicLoop.ts` and `design/sounds-preview/` (WAV files to listen to,
and tables of levels). A changed sound needs no other change; a new one also needs a line in `src/ui/sound/sounds.ts`.

## Licence

The GeneralUser GS licence (v2.0) allows use "without restriction for your own music creation, private or commercial", and
in software projects. Its author notes that he cannot vouch for the origin of every single sample, as with
most free SoundFonts. The app ships only audio rendered with it; the credit is in `public/licenses.txt`.
The melody and arrangement were written for this game.

## Rules of thumb

- Peaks stay under -6 dBFS in the MP3, and the engine's ceiling (`src/ui/sound/engine.ts`) holds it there when sounds overlap.
- Compare sounds by the "Heard" column, not by peak: a clack and a chime with equal peaks are far from equally loud.
- Pitched sounds are in F major, like the music, so they never clash with it.
- The music file holds a quarter of a second more on both sides of the loop. The player repeats from `loopStart` to
  `loopEnd`, so the silence that MP3 adds does not matter.
- "Started on the beat" is not "heard on the beat": some samples take up to 70 ms to speak, and the brush stroke a third
  of a second. `music.mjs` measures each note first, starts it early by that much, and checks every note of the result
  (table in `design/sounds-preview/music.md`). It stops rather than write music that is off the beat.
