// Does the game make sound on a phone? Plays bot games by touch with the browser's autoplay block on, and watches the
// Web Audio calls and the mixed output themselves, not our own code:
//   1. the first tap starts the audio, and a bot game keeps making sounds, none of them loud
//   2. audio comes back after the tab was hidden
//   3. the iOS fault (WebKit bug 276016): after a lock or an app switch the context says "running" but its clock stands
//      still. Sounds started then all wait for the same instant, and burst out together when the clock moves again.
//   node e2e/sound.mjs [folder of another build, default dist]
import { failed, withBrowser } from './harness.mjs';
import { playGame, startSolo } from './player.mjs';

function spy() {
  const log = (window.__audio = { contexts: [], starts: [], peaks: [], lie: false });
  const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
  log.real = (context) => state.call(context);
  Object.defineProperty(BaseAudioContext.prototype, 'state', {
    get() {
      return log.lie && this === log.frozen ? 'running' : state.call(this);
    },
  });
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(...args) {
      super(...args);
      log.contexts.push(this);
      // Listens to everything that goes to the speaker.
      const meter = (this.meter = this.createScriptProcessor(1024, 2, 1));
      meter.onaudioprocess = ({ inputBuffer }) => {
        let peak = 0;
        for (let c = 0; c < inputBuffer.numberOfChannels; c++) for (const s of inputBuffer.getChannelData(c)) peak = Math.max(peak, Math.abs(s));
        if (peak > 0.0005) log.peaks.push(peak);
      };
      connect.call(meter, this.destination);
    }
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target === this.context.destination && this.context.meter) connect.call(this, this.context.meter);
    return connect.call(this, target, ...rest);
  };
  for (const type of [AudioBufferSourceNode, OscillatorNode]) {
    const start = type.prototype.start;
    type.prototype.start = function (...args) {
      log.starts.push(performance.now());
      return start.apply(this, args);
    };
  }
}
const read = (page) =>
  page.evaluate(() => {
    const log = window.__audio;
    const loudest = log.peaks.length ? 20 * Math.log10(Math.max(...log.peaks)) : -Infinity;
    const out = { contexts: log.contexts.map(log.real), sounds: log.starts.length, loudest: Number(loudest.toFixed(1)), named: { ...window.__sounds } };
    log.starts = [];
    log.peaks = [];
    return out;
  });
const hide = (page, hidden) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (value ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
/** The system stops the clock behind the page's back; the page goes on seeing "running". */
const freeze = (page) =>
  page.evaluate(async () => {
    const log = window.__audio;
    log.frozen = log.contexts.at(-1);
    log.lie = true;
    await log.frozen.suspend();
  });
const thaw = (page) =>
  page.evaluate(async () => {
    const log = window.__audio;
    log.lie = false;
    if (log.real(log.frozen) === 'suspended') await log.frozen.resume();
  });

const outDir = process.argv[2] ?? 'dist';
const findings = await withBrowser(
  async ({ newPage, url, report }) => {
    const expect = (ok, text) => (ok ? console.log(`  ok ${text}`) : report(`[sound] ${text}: FAILED`));
    const page = await newPage('small');
    await page.addInitScript(spy);
    page.click = (selector, options) => page.tap(selector, options);
    const play = (maxMoves) => playGame(page, { report, label: 'sound', maxMoves: 500, stopWhen: (_, moves) => moves >= maxMoves });

    await startSolo(page, url, { speed: 'Fast' });
    let now = await read(page);
    expect(now.contexts.join() === 'running', `running after the first taps (${now.contexts})`);
    await play(30);
    now = await read(page);
    console.log('  game', JSON.stringify(now));
    expect(now.sounds >= 15, `sounds all through a game (${now.sounds})`);
    expect(now.loudest <= -6, `never above -6 dBFS (${now.loudest})`);

    await hide(page, true);
    await page.waitForTimeout(1500);
    await hide(page, false);
    await page.waitForTimeout(500);
    await read(page);
    await play(12);
    now = await read(page);
    expect(now.contexts.at(-1) === 'running' && now.sounds >= 4 && now.loudest > -60, `back after hiding the tab ${JSON.stringify(now)}`);

    await freeze(page);
    await play(14);
    now = await read(page);
    console.log(`  frozen: ${now.sounds} sounds started on a clock that stands still`);
    await thaw(page);
    await page.waitForTimeout(500);
    now = await read(page);
    expect(!(now.loudest > -6), `no burst when the clock moves again (${now.loudest} dBFS)`);

    await freeze(page);
    await play(16);
    await read(page);
    await play(10);
    now = await read(page);
    expect(now.contexts.at(-1) === 'running' && now.loudest > -60, `taps repair a frozen clock ${JSON.stringify(now)}`);
  },
  { launch: { args: ['--autoplay-policy=document-user-activation-required'] }, outDir },
);
console.log(findings.length ? `${findings.length} findings` : 'clean');
process.exit(failed(findings) ? 1 : 0);
