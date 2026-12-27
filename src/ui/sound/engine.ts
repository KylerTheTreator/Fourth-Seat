/**
 * The Web Audio part of the sound: one context, kept alive on phones.
 *
 * Phones stop audio behind the page's back: until the first tap, while the screen is locked, during a call, after a
 * switch to another app. iOS can even go on reporting `running` while the context's clock stands still (WebKit bugs
 * 276016 and 291892). Whatever is started on a stopped clock waits for the same instant and comes out later as one loud
 * crack. So the clock itself is watched here, never just `state`, nothing is left waiting on a stopped clock, and every
 * tap is used to put a broken context right.
 */

/** Sound samples, decoded once. `offset` skips the silence an MP3 starts with. */
export interface Sample {
  buffer: AudioBuffer;
  offset: number;
}

export interface EngineOptions<Name extends string> {
  createContext: () => AudioContext;
  /** Encoded bytes of a sound. */
  load: (name: Name) => Promise<ArrayBuffer>;
  names: readonly Name[];
  loadMusic: () => Promise<{ data: ArrayBuffer; loopStart: number; loopEnd: number }>;
  isHidden: () => boolean;
  /** Milliseconds; for "is this sound too late". */
  now?: () => number;
  onPlay?: (name: Name | 'music') => void;
}

/** A sound that could not start at once is still welcome this much later (ms). */
const MAX_LATE = 400;
/** The same while the samples are still loading, just after the first tap. */
const MAX_LATE_LOADING = 1200;
/** A running clock moves at least once in this time (ms), Bluetooth speakers included. */
const CLOCK_CHECK = 250;
/** A tap gets this long (ms) to bring the sound back before it counts as a failure: a slow phone needs a moment. */
const START_TIME = 1000;
const MAX_VOICES = 6;
/** The same sound again within this time (ms) is one sound. */
const REPEAT_GAP = 45;
const MUSIC_FADE = 1.5;

/** First moment of a decoded sound that can be heard, in seconds. */
export function leadingSilence(buffer: Pick<AudioBuffer, 'getChannelData' | 'numberOfChannels' | 'sampleRate' | 'length'>): number {
  let first = buffer.length;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    let i = 0;
    while (i < first && Math.abs(data[i]!) < 0.004) i++;
    first = i;
  }
  return first === buffer.length ? 0 : Math.max(0, first / buffer.sampleRate - 0.002);
}

/** Transfer curve that leaves normal levels alone and can never put out more than half of full scale (-6 dBFS). */
export function ceilingCurve(points = 2049): Float32Array<ArrayBuffer> {
  const KNEE = 0.36;
  const MAX = 0.498;
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1;
    const size = Math.abs(x);
    curve[i] = Math.sign(x) * (size <= KNEE ? size : KNEE + (MAX - KNEE) * Math.tanh((size - KNEE) / (MAX - KNEE)));
  }
  return curve;
}

export class SoundEngine<Name extends string> {
  private context: AudioContext | null = null;
  private effects: GainNode | null = null;
  private music: GainNode | null = null;
  private readonly samples = new Map<Name, Sample>();
  private loading = false;
  private readonly voices = new Set<AudioBufferSourceNode>();
  private readonly lastStart = new Map<Name, number>();
  private pending: { name: Name; until: number } | null = null;
  private watching = false;
  /** The context time at which the clock was found standing still; null = no fault known. */
  private frozenAt: number | null = null;
  /** Checks in a row that found no running clock although a tap had asked for one. */
  private failures = 0;
  /** When a tap asked for sound and the outcome is not known yet. */
  private tappedAt: number | null = null;
  private levels = { effects: 0, music: 0 };
  private tune: { buffer: AudioBuffer; loopStart: number; loopEnd: number } | null = null;
  private tuneLoading = false;
  private playingTune: AudioBufferSourceNode | null = null;

  constructor(private readonly options: EngineOptions<Name>) {}

  private now(): number {
    return this.options.now?.() ?? performance.now();
  }

  private get enabled(): boolean {
    return this.levels.effects > 0 || this.levels.music > 0;
  }

  /** Can a sound be heard right now? */
  get audible(): boolean {
    const { context } = this;
    if (context?.state !== 'running') return false;
    // The clock moved again by itself.
    if (this.frozenAt !== null && context.currentTime > this.frozenAt) this.frozenAt = null;
    return this.frozenAt === null;
  }

  /** Volumes from 0 (off) to 1. With both off there is no context at all, or a sleeping one. */
  setLevels(effects: number, music: number): void {
    this.levels = { effects, music };
    if (this.effects) this.effects.gain.value = effects;
    if (this.music) this.music.gain.value = music;
    if (effects === 0) {
      this.pending = null;
      this.silence();
    }
    if (music === 0) this.stopMusic();
    if (!this.enabled) this.sleep();
    else if (this.context) this.wake();
  }

  /** Call inside every tap: only then may a phone start, restart or replace the audio. */
  gesture(): void {
    if (!this.enabled || this.options.isHidden()) return;
    this.tappedAt ??= this.now();
    if (this.context && (this.failures >= 2 || (this.context.state as string) === 'closed')) this.discard();
    if (!this.context) {
      this.build();
      this.resume();
    } else if (!this.audible) {
      // "Running" with a dead clock: only a full stop and start helps.
      if (this.context.state === 'running') this.context.suspend().catch(ignore);
      this.resume();
    }
    // Once is enough, unless an earlier try was cut short.
    void this.loadSamples();
    this.watch();
  }

  /** The page went to the background: stop cleanly rather than let the system do it. */
  sleep(): void {
    this.pending = null;
    this.silence();
    if (this.context?.state === 'running') this.context.suspend().catch(ignore);
  }

  /** The page is back. If the phone wants a tap first, the next one does it. */
  wake(): void {
    if (!this.context || !this.enabled || this.options.isHidden()) return;
    if (this.context.state !== 'running') this.resume();
    this.watch();
  }

  play(name: Name): void {
    if (this.levels.effects === 0 || this.options.isHidden()) return;
    const sample = this.samples.get(name);
    if (this.audible && sample) return this.start(name, sample);
    this.pending = { name, until: this.now() + (sample ? MAX_LATE : MAX_LATE_LOADING) };
    if (this.context && this.context.state !== 'running') this.resume();
    if (this.context) this.watch();
  }

  private start(name: Name, { buffer, offset }: Sample): void {
    const now = this.now();
    if (now - (this.lastStart.get(name) ?? -Infinity) < REPEAT_GAP) return;
    this.lastStart.set(name, now);
    if (this.voices.size >= MAX_VOICES) return;
    const source = this.context!.createBufferSource();
    source.buffer = buffer;
    source.connect(this.effects!);
    source.onended = () => {
      this.voices.delete(source);
      source.disconnect();
    };
    this.voices.add(source);
    source.start(0, offset);
    this.options.onPlay?.(name);
    this.watch();
  }

  /** Stop what is playing or, on a dead clock, what would all come out at once later. */
  private silence(): void {
    for (const source of this.voices) {
      source.onended = null;
      source.disconnect();
      source.stop();
    }
    this.voices.clear();
  }

  private build(): void {
    const context = this.options.createContext();
    this.context = context;
    this.frozenAt = null;
    this.failures = 0;
    const ceiling = context.createWaveShaper();
    ceiling.curve = ceilingCurve();
    ceiling.connect(context.destination);
    this.effects = context.createGain();
    this.effects.gain.value = this.levels.effects;
    this.effects.connect(ceiling);
    this.music = context.createGain();
    this.music.gain.value = this.levels.music;
    this.music.connect(ceiling);
    context.onstatechange = () => {
      if (this.context === context && context.state === 'running') this.ready();
    };
  }

  private discard(): void {
    const old = this.context;
    this.silence();
    this.stopMusic();
    this.context = null;
    if (old) old.onstatechange = null;
    if (old && (old.state as string) !== 'closed') old.close().catch(ignore);
  }

  private resume(): void {
    // On iOS this promise may never settle, so nothing waits for it alone.
    this.context?.resume().then(() => this.ready(), ignore);
  }

  /** Audio may have become possible: play what is still worth playing. */
  private ready(): void {
    if (this.options.isHidden() || !this.audible) return;
    if (this.levels.music > 0) this.startMusic();
    if (!this.pending) return;
    const { name, until } = this.pending;
    const sample = this.samples.get(name);
    if (this.now() > until) this.pending = null;
    else if (sample) {
      this.pending = null;
      this.start(name, sample);
    }
  }

  /** Look twice at the clock to see whether it really runs. */
  private watch(): void {
    const { context } = this;
    if (!context || this.watching) return;
    this.watching = true;
    const before = context.currentTime;
    setTimeout(() => {
      this.watching = false;
      if (context !== this.context || this.options.isHidden() || !this.enabled) return;
      if (context.state === 'running' && context.currentTime > before) {
        this.failures = 0;
        this.tappedAt = null;
        this.frozenAt = null;
        this.ready();
        return;
      }
      if (context.state === 'running') this.frozenAt = context.currentTime;
      this.silence();
      // Without a tap a phone may rightly refuse; only a tap that did not help counts against the context.
      if (this.tappedAt === null) return;
      if (this.now() - this.tappedAt < START_TIME) return this.watch();
      this.failures++;
      this.tappedAt = null;
    }, CLOCK_CHECK);
  }

  private async loadSamples(): Promise<void> {
    const { context } = this;
    const missing = this.options.names.filter((name) => !this.samples.has(name));
    if (this.loading || !context || !missing.length) return;
    this.loading = true;
    await Promise.allSettled(
      missing.map(async (name) => {
        const buffer = await context.decodeAudioData(await this.options.load(name));
        this.samples.set(name, { buffer, offset: leadingSilence(buffer) });
      }),
    );
    this.loading = false;
    this.ready();
  }

  private startMusic(): void {
    const { context, tune } = this;
    if (this.playingTune || !context) return;
    if (!tune) {
      if (this.tuneLoading) return;
      this.tuneLoading = true;
      this.options
        .loadMusic()
        .then(async ({ data, loopStart, loopEnd }) => {
          this.tune = { buffer: await context.decodeAudioData(data), loopStart, loopEnd };
        })
        // Offline and never loaded: the game goes on without music, and the next tap tries again.
        .catch(ignore)
        .finally(() => {
          this.tuneLoading = false;
          if (this.tune) this.ready();
        });
      return;
    }
    const source = context.createBufferSource();
    source.buffer = tune.buffer;
    source.loop = true;
    source.loopStart = tune.loopStart;
    source.loopEnd = tune.loopEnd;
    const fade = context.createGain();
    fade.gain.setValueAtTime(0, context.currentTime);
    fade.gain.linearRampToValueAtTime(1, context.currentTime + MUSIC_FADE);
    source.connect(fade).connect(this.music!);
    source.start(0, tune.loopStart);
    this.playingTune = source;
    this.options.onPlay?.('music');
  }

  private stopMusic(): void {
    const source = this.playingTune;
    this.playingTune = null;
    if (!source) return;
    source.stop();
    source.disconnect();
  }
}

function ignore(): void {}
