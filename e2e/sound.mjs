// Does the game make sound on a phone? Plays a bot game by touch with the browser's autoplay block on, and watches the
// Web Audio calls themselves (not our own code): is the context running, and is something started for what happens?
//   node e2e/sound.mjs [dir]     dir: another build to test (default: dist)
import { failed, withBrowser } from './harness.mjs';
import { playGame, startSolo } from './player.mjs';

function spy() {
  const log = (window.__audio = { contexts: [], starts: [] });
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(...args) {
      super(...args);
      log.contexts.push(this);
      log.created = performance.now();
      this.addEventListener('statechange', () => console.log('[audio]', this.state, Math.round(performance.now())));
    }
  };
  for (const type of [AudioBufferSourceNode, OscillatorNode]) {
    const start = type.prototype.start;
    type.prototype.start = function (...args) {
      log.starts.push({ t: Math.round(performance.now()), state: this.context.state });
      return start.apply(this, args);
    };
  }
}
const read = (page) => page.evaluate(() => ({ contexts: window.__audio.contexts.map((c) => c.state), starts: window.__audio.starts.length, time: window.__audio.contexts.at(-1)?.currentTime }));

const findings = await withBrowser(async ({ newPage, url, report }) => {
  const page = await newPage('small');
  page.on('console', (m) => m.text().startsWith('[audio]') && console.log(m.text()));
  await page.addInitScript(spy);
  page.click = (selector, options) => page.tap(selector, options);
  await page.goto(url);
  console.log('loaded', await read(page));
  await page.getByRole('link', { name: /Play vs Bots/ }).tap();
  await page.waitForTimeout(300);
  console.log('first tap', await read(page));
  await startSolo(page, url, { speed: 'Fast' });
  console.log('dealt', await read(page));
  const game = await playGame(page, { report, label: 'sound', maxMoves: 60 });
  console.log('played', game.moves, await read(page));
}, { launch: { args: ['--autoplay-policy=document-user-activation-required'] } });
console.log(findings.length ? `${findings.length} findings` : 'clean');
process.exit(failed(findings) ? 1 : 0);
