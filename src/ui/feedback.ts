/** Sound and vibration. Every sound is synthesised here, so there are no audio files to load. */
import { getSettings } from '../shared';

export type SoundName =
  /** Tile set down on the felt. */
  | 'discard'
  /** Tile taken from the wall. */
  | 'draw'
  /** A group pushed to the edge of the rack. */
  | 'expose'
  /** Three tiles slid across the table. */
  | 'pass'
  /** Joker or blank swapped. */
  | 'swap'
  /** You may call this tile. */
  | 'call'
  | 'yourTurn'
  | 'refused'
  | 'mahjong'
  /** Wall game, dead hand. */
  | 'end';

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  context ??= new AudioContext();
  // Suspended until the player has touched the page; iOS also has 'interrupted', after a phone call or a screen lock.
  if (context.state !== 'running') void context.resume().catch(() => undefined);
  return context.state === 'running' ? context : null;
}

// iOS starts (or restarts) audio only from inside a tap, and most sounds here come from a timer.
if (typeof document !== 'undefined') {
  for (const type of ['pointerup', 'keydown']) {
    document.addEventListener(
      type,
      () => {
        if (getSettings().sound) audio();
      },
      { capture: true, passive: true },
    );
  }
}

/** The click of two tiles: a very short band of noise plus the body's resonance. */
function clack(ctx: AudioContext, at: number, pitch: number, volume: number): void {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.06, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  }
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = pitch * 2.6;
  filter.Q.value = 1.4;
  const level = ctx.createGain();
  level.gain.value = volume;
  source.connect(filter).connect(level).connect(ctx.destination);
  source.start(at);
  tone(ctx, at, pitch, 0.045, volume * 0.5, 'triangle');
}

function tone(ctx: AudioContext, at: number, pitch: number, length: number, volume: number, type: OscillatorType = 'sine'): void {
  const oscillator = ctx.createOscillator();
  oscillator.type = type;
  oscillator.frequency.value = pitch;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(volume, at + 0.005);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(level).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + length + 0.02);
}

const SOUNDS: Record<SoundName, (ctx: AudioContext, t: number) => void> = {
  discard: (ctx, t) => clack(ctx, t, 1150, 0.5),
  draw: (ctx, t) => clack(ctx, t, 1500, 0.22),
  expose: (ctx, t) => [0, 0.055, 0.105].forEach((d, i) => clack(ctx, t + d, 1000 + i * 130, 0.42)),
  pass: (ctx, t) => [0, 0.07, 0.14].forEach((d) => clack(ctx, t + d, 820, 0.24)),
  swap: (ctx, t) => {
    clack(ctx, t, 1200, 0.36);
    clack(ctx, t + 0.11, 1560, 0.36);
  },
  call: (ctx, t) => {
    tone(ctx, t, 659, 0.22, 0.11);
    tone(ctx, t + 0.1, 880, 0.3, 0.11);
  },
  yourTurn: (ctx, t) => tone(ctx, t, 587, 0.25, 0.08),
  refused: (ctx, t) => tone(ctx, t, 165, 0.16, 0.14, 'triangle'),
  // An open fifth climbing to the octave, with a last pair of clacks: tiles laid down.
  mahjong: (ctx, t) => {
    [392, 587, 784, 988, 1175].forEach((pitch, i) => tone(ctx, t + i * 0.1, pitch, 0.8 - i * 0.06, 0.12));
    clack(ctx, t + 0.55, 1150, 0.4);
    clack(ctx, t + 0.63, 1300, 0.4);
  },
  end: (ctx, t) => {
    tone(ctx, t, 392, 0.4, 0.09);
    tone(ctx, t + 0.18, 294, 0.6, 0.09);
  },
};

/** Play a sound if the player has sound on. Silently does nothing where audio is unavailable. */
export function playSound(name: SoundName): void {
  if (!getSettings().sound) return;
  const ctx = audio();
  if (ctx) SOUNDS[name](ctx, ctx.currentTime);
}

/** Short vibration if the player has it on (Android only; iOS browsers offer none). */
export function vibrate(pattern: number | number[]): void {
  if (getSettings().haptics && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}
