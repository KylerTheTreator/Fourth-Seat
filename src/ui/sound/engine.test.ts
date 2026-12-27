/** The audio engine against a fake phone that stops the sound in the ways real ones do. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine, ceilingCurve, leadingSilence } from './engine';

type State = 'suspended' | 'running' | 'interrupted' | 'closed';

/** What the operating system decides, shared by all contexts of a test. */
interface Phone {
  /** The browser refuses to run audio outside a tap. */
  needsTap: boolean;
  inTap: boolean;
  /** resume() neither works nor answers, as on iOS while interrupted. */
  deaf: boolean;
  contexts: FakeContext[];
}

class FakeSource {
  buffer: unknown = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stopped = false;
  constructor(private readonly context: FakeContext) {}
  connect = (target: unknown) => target;
  disconnect = () => {};
  start = () => {
    this.startedAt = this.context.currentTime;
  };
  stop = () => {
    this.stopped = true;
  };
}

class FakeContext {
  state: State = 'suspended';
  /** The iOS fault: says "running", clock stands still. */
  frozen = false;
  onstatechange: (() => void) | null = null;
  destination = {};
  sources: FakeSource[] = [];
  private time = 0;
  private since = 0;
  constructor(private readonly phone: Phone) {
    phone.contexts.push(this);
  }
  get currentTime() {
    return this.state === 'running' && !this.frozen ? this.time + (Date.now() - this.since) / 1000 : this.time;
  }
  private set(state: State) {
    this.time = this.currentTime;
    this.since = Date.now();
    this.state = state;
    void Promise.resolve().then(() => this.onstatechange?.());
  }
  freeze() {
    this.time = this.currentTime;
    this.frozen = true;
  }
  interrupt() {
    this.set('interrupted');
  }
  resume() {
    if (this.phone.deaf || (this.phone.needsTap && !this.phone.inTap)) return new Promise<void>(() => {});
    if (this.state !== 'running') this.set('running');
    return Promise.resolve();
  }
  suspend() {
    this.time = this.currentTime;
    this.frozen = false;
    this.set('suspended');
    return Promise.resolve();
  }
  close() {
    this.set('closed');
    return Promise.resolve();
  }
  node = () => ({ gain: { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {} }, connect: (target: unknown) => target, curve: null });
  createGain = this.node;
  createWaveShaper = this.node;
  createBufferSource = () => {
    const source = new FakeSource(this);
    this.sources.push(source);
    return source;
  };
  decodeAudioData = async () => ({ numberOfChannels: 1, length: 4, sampleRate: 44100, getChannelData: () => new Float32Array([0, 0.5, 0.5, 0]) });
}

function setUp({ effects = 1, music = 0 } = {}) {
  const phone: Phone = { needsTap: true, inTap: false, deaf: false, contexts: [] };
  const page = { hidden: false };
  const played: string[] = [];
  const loadMusic = vi.fn(async () => ({ data: new ArrayBuffer(1), loopStart: 1, loopEnd: 9 }));
  const engine = new SoundEngine<'clack' | 'chime' | 'tick'>({
    createContext: () => new FakeContext(phone) as unknown as AudioContext,
    names: ['clack', 'chime', 'tick'],
    load: async () => new ArrayBuffer(1),
    loadMusic,
    isHidden: () => page.hidden,
    now: () => Date.now(),
    onPlay: (name) => played.push(name),
  });
  engine.setLevels(effects, music);
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const tap = async () => {
    phone.inTap = true;
    // One touch is several events.
    for (let i = 0; i < 3; i++) engine.gesture();
    phone.inTap = false;
    await wait(300);
  };
  const last = () => phone.contexts.at(-1)!;
  /** Sounds that are waiting on, or playing from, any context. */
  const waiting = () => phone.contexts.flatMap((context) => (context.frozen ? context.sources.filter((s) => !s.stopped) : []));
  return { phone, page, played, engine, wait, tap, last, waiting, loadMusic };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('SoundEngine', () => {
  it('starts with the first tap and not before', async () => {
    const { engine, played, tap, phone, wait } = setUp();
    engine.play('clack');
    expect(phone.contexts).toHaveLength(0);
    await wait(2000);
    await tap();
    engine.play('clack');
    expect(played).toEqual(['clack']);
    expect(phone.contexts).toHaveLength(1);
  });

  it('plays the sound of the very tap that starts the audio', async () => {
    const { engine, phone, played, wait } = setUp();
    phone.inTap = true;
    engine.gesture();
    engine.play('chime');
    await wait(50);
    expect(played).toEqual(['chime']);
  });

  it('comes back after the page was hidden, with a tap if the phone insists', async () => {
    const { engine, page, phone, played, tap, last, wait } = setUp();
    await tap();
    page.hidden = true;
    engine.sleep();
    expect(last().state).toBe('suspended');
    engine.play('clack');
    page.hidden = false;
    phone.needsTap = false;
    engine.wake();
    await wait(300);
    expect(played).toEqual([]);
    engine.play('clack');
    expect(played).toEqual(['clack']);

    phone.needsTap = true;
    page.hidden = true;
    engine.sleep();
    page.hidden = false;
    engine.wake();
    await wait(300);
    engine.play('chime');
    expect(played).toEqual(['clack']);
    await tap();
    engine.play('tick');
    expect(played.at(-1)).toBe('tick');
  });

  it('comes back after a phone call (iOS: "interrupted", and resume() without an answer)', async () => {
    const { engine, phone, played, tap, last } = setUp();
    await tap();
    last().interrupt();
    phone.deaf = true;
    await tap();
    engine.play('clack');
    expect(played).toEqual([]);
    phone.deaf = false;
    await tap();
    engine.play('tick');
    expect(played.at(-1)).toBe('tick');
  });

  // The bug the owner reported: silence, then everything at once.
  it('leaves nothing waiting on a clock that stands still although the context says "running"', async () => {
    const { engine, played, tap, last, wait, waiting } = setUp();
    await tap();
    last().freeze();
    for (const name of ['clack', 'chime', 'tick', 'clack', 'chime', 'tick'] as const) {
      engine.play(name);
      await wait(1000);
    }
    expect(last().state).toBe('running');
    expect(waiting()).toEqual([]);
    expect(played.length).toBeLessThanOrEqual(1);
  });

  it('repairs a standing clock with the next tap', async () => {
    const { engine, played, tap, last, wait } = setUp();
    await tap();
    last().freeze();
    engine.play('clack');
    await wait(300);
    await tap();
    const before = played.length;
    engine.play('chime');
    expect(played.slice(before)).toEqual(['chime']);
    expect(last().sources.at(-1)!.startedAt).toBeGreaterThan(0);
  });

  it('builds a new context when the old one cannot be saved', async () => {
    const { engine, phone, played, tap, last, wait } = setUp();
    await tap();
    const broken = last();
    broken.interrupt();
    broken.resume = () => Promise.reject(new Error('InvalidStateError'));
    for (let i = 0; i < 3; i++) {
      await tap();
      await wait(1500);
    }
    expect(broken.state).toBe('closed');
    expect(phone.contexts).toHaveLength(2);
    engine.play('clack');
    expect(played).toEqual(['clack']);
  });

  it('gives a slow phone time to start instead of starting over', async () => {
    const { engine, phone, played, tap, last, wait } = setUp();
    phone.deaf = true;
    await tap();
    await tap();
    phone.deaf = false;
    phone.needsTap = false;
    void last().resume();
    await wait(300);
    engine.play('clack');
    expect(phone.contexts).toHaveLength(1);
    expect(played).toEqual(['clack']);
  });

  it('drops a sound that comes too late, and never plays the backlog', async () => {
    const { engine, phone, played, tap, last, wait } = setUp();
    await tap();
    last().interrupt();
    engine.play('clack');
    engine.play('chime');
    await wait(1000);
    phone.needsTap = false;
    await last().resume();
    await wait(300);
    expect(played).toEqual([]);
  });

  it('is silent when off: no context at all, and it stops what is playing', async () => {
    const off = setUp({ effects: 0 });
    await off.tap();
    off.engine.play('clack');
    expect(off.phone.contexts).toHaveLength(0);

    const { engine, played, tap, last } = setUp();
    await tap();
    engine.play('chime');
    engine.setLevels(0, 0);
    expect(last().sources.every((source) => source.stopped)).toBe(true);
    expect(last().state).toBe('suspended');
    engine.play('clack');
    expect(played).toEqual(['chime']);
  });

  it('loads the music only when it is on, loops it once, and stops it', async () => {
    const { engine, loadMusic, tap, last, wait } = setUp();
    await tap();
    expect(loadMusic).not.toHaveBeenCalled();
    engine.setLevels(1, 1);
    await wait(600);
    await tap();
    const loops = last().sources.filter((source) => source.loop);
    expect(loadMusic).toHaveBeenCalledTimes(1);
    expect(loops).toMatchObject([{ loopStart: 1, loopEnd: 9, stopped: false }]);
    engine.setLevels(1, 0);
    expect(loops[0]!.stopped).toBe(true);
    expect(last().state).toBe('running');
  });
});

describe('levels', () => {
  it('leaves normal sounds alone and never lets a pile-up above -6 dBFS', () => {
    const curve = ceilingCurve();
    const at = (x: number) => curve[Math.round(((x + 1) / 2) * (curve.length - 1))]!;
    expect(at(0.25)).toBeCloseTo(0.25, 5);
    expect(at(-0.25)).toBeCloseTo(-0.25, 5);
    expect(Math.max(...curve)).toBeLessThan(0.501);
    expect(at(0.5)).toBeGreaterThan(at(0.4));
  });
  it('finds where the sound begins', () => {
    const data = new Float32Array(1000);
    data.fill(0.3, 500);
    const buffer = { numberOfChannels: 1, sampleRate: 10_000, length: 1000, getChannelData: () => data } as unknown as AudioBuffer;
    expect(leadingSilence(buffer)).toBeCloseTo(0.048, 4);
  });
});
