// FluidSynth (compiled to WebAssembly, npm js-synthesizer) playing a real SoundFont. Offline: notes in, samples out.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const RATE = 44100;
export const DRUMS = 9;

/**
 * Instruments by channel: `{ channel: { program, bank?, volume?, pan?, reverb? } }`; channel 9 is percussion (program = kit).
 * Notes: `{ at, channel, key, velocity, length }`, times in seconds.
 */
export async function openSynth(soundFont) {
  // This build has no file system and says so on every start, although the font comes from memory.
  const complain = console.error;
  console.error = (...args) => {
    const text = args.join(' ');
    if (/allocate|Ringbuffer/.test(text)) throw new Error(`Notes were dropped: ${text}`);
    if (!/is a stub/.test(text)) complain(text);
  };
  console.warn = console.error;
  const { Synthesizer, waitForReady } = require('js-synthesizer');
  Synthesizer.initializeWithFluidSynthModule(require('js-synthesizer/libfluidsynth'));
  await waitForReady();
  const data = readFileSync(soundFont);
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

  return async function render({ instruments, notes, seconds, room = 0.2, reverbLevel = 0.5 }) {
    const synth = new Synthesizer();
    // No chorus: its slow swing would not repeat with the music loop.
    synth.init(RATE, { chorusActive: false, reverbActive: true, polyphony: 256 });
    const font = await synth.loadSFont(bytes);
    synth.setReverb(room, 0.4, 0.6, reverbLevel);
    synth.setGain(0.6);
    for (const [name, { program, bank, volume = 100, pan = 64, reverb = 0 }] of Object.entries(instruments)) {
      const channel = Number(name);
      synth.midiProgramSelect(channel, font, bank ?? (channel === DRUMS ? 128 : 0), program);
      synth.midiControl(channel, 7, volume);
      synth.midiControl(channel, 10, pan);
      synth.midiControl(channel, 91, reverb);
    }
    const events = notes
      .flatMap(({ at, channel, key, velocity, length }) => [
        { at, on: true, channel, key, velocity },
        { at: at + length, on: false, channel, key },
      ])
      // A note that ends where the same one starts again must end first.
      .map((event) => ({ ...event, frame: Math.round(event.at * RATE) }))
      .filter((event) => event.frame < seconds * RATE)
      .sort((a, b) => a.frame - b.frame || Number(a.on) - Number(b.on));
    const total = Math.round(seconds * RATE);
    const left = new Float32Array(total);
    const right = new Float32Array(total);
    let done = 0;
    const runTo = (frame) => {
      // Small steps: ended voices are only cleared between them, and too many at once make it drop notes.
      for (const end = Math.min(frame, total); done < end; ) {
        const size = Math.min(256, end - done);
        const block = [new Float32Array(size), new Float32Array(size)];
        synth.render(block);
        left.set(block[0], done);
        right.set(block[1], done);
        done += size;
      }
    };
    for (const event of events) {
      runTo(event.frame);
      if (event.on) synth.midiNoteOn(event.channel, event.key, event.velocity);
      else synth.midiNoteOff(event.channel, event.key);
    }
    runTo(total);
    synth.close();
    // Phones have one speaker: everything ships in mono.
    return left.map((value, i) => (value + right[i]) / 2);
  };
}
