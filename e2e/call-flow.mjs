// Calling a discard, by stopwatch: the wait after every discard, Pass, Call, "Never mind", and the bots' pace.
//   node e2e/call-flow.mjs [small|tall]          after "vite build"; pictures land in design/shots/call-flow-*.png
// Deals are arranged by writing a saved game, so that the first thing on the table is a chosen discard.
import { createServer } from 'vite';
import { failed, layoutProblems, withBrowser } from './harness.mjs';

const only = process.argv[2];
const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const [{ kindOf }, { EXAMPLE_CARD, WINNING_RACKS }, { createGame, DEFAULT_RULES }] = await Promise.all(
  ['/src/core/index.ts', '/src/card/fixtures.ts', '/src/engine/index.ts'].map((file) => vite.ssrLoadModule(file)),
);
await vite.close();

const WAIT = { fast: 2000, normal: 5000, slow: 10_000 };
const ALL = Array.from({ length: 152 }, (_, id) => id);
const JUNK = ['1C', '3C', '5C', '7C', '9C', '1D', '3D', '5D', '7D', '9D', 'N', 'E', 'W', 'S', 'RD', 'GD', '1B', '3B', '7B', '9B'];
/** The player sits East. 1 is to their right (next to play), 2 across, 3 to the left: after seat 3 it is their own turn. */
function savedGame({ mine, bot = {}, tile, by, callTime }) {
  const card = EXAMPLE_CARD;
  const free = new Set(ALL);
  const take = (kind) => {
    const id = [...free].find((at) => kindOf(at) === kind);
    if (id === undefined) throw new Error('no ' + kind + ' left');
    free.delete(id);
    return id;
  };
  const discard = take(tile);
  const rack = (kinds, seat) => {
    const ids = kinds.map(take);
    // Loose tiles only: no pairs, nothing like the discard, no jokers.
    for (let i = seat * 5; ids.length < 13; i++) {
      const kind = JUNK[i % JUNK.length];
      if (kind !== tile && !ids.some((id) => kindOf(id) === kind)) ids.push(take(kind));
    }
    return ids;
  };
  const wanted = [mine, bot[1] ?? [], bot[2] ?? [], bot[3] ?? []];
  const racks = [];
  for (const seat of [0, 1, 2, 3].sort((a, b) => wanted[b].length - wanted[a].length)) racks[seat] = rack(wanted[seat], seat);
  const game = createGame({ card, rules: DEFAULT_RULES }, 'call-flow');
  // Jokers go to the end of the wall: a bot that draws one plays differently.
  const wall = [...free].sort((a, b) => (kindOf(a) === 'J') - (kindOf(b) === 'J') || ((a * 61) % 152) - ((b * 61) % 152));
  Object.assign(game, {
    wall,
    seats: racks.map((ids) => ({ rack: ids.sort((a, b) => a - b), exposures: [], dead: null })),
    discards: [{ tile: discard, by, claimedBy: null, swappedForBlank: null }],
    phase: { type: 'callWindow', tile: discard, discarder: by, eligible: [], responses: [null, null, null, null] },
    log: [game.log[0], { type: 'discarded', seat: by, tile: discard, seq: 1 }],
  });
  const has = (seat) => racks[seat].filter((id) => kindOf(id) === tile || kindOf(id) === 'J').length;
  game.phase.eligible = [0, 1, 2, 3].filter((seat) => seat !== by && (has(seat) >= 2 || wins(racks[seat], discard)));
  const names = ['Kyle', 'Walt', 'Ruth', 'Pearl'];
  return {
    version: 1, seed: 'call-flow', game, gameNumber: 1, dealer: 0, scores: [0, 0, 0, 0], history: [], savedAt: Date.now(),
    config: {
      players: names.map((name, i) => (i ? { name, kind: 'bot', difficulty: 'intermediate' } : { name, kind: 'human' })),
      card, rules: DEFAULT_RULES, callTimerMs: WAIT[callTime] ?? null, autoDraw: true, firstDealer: 0,
    },
  };
}
const EVENS = WINNING_RACKS['evens-pungs'];
const without = (kinds, ...gone) => gone.reduce((left, kind) => left.toSpliced(left.indexOf(kind), 1), kinds);
const wins = (rack, tile) => [...rack, tile].map(kindOf).sort().join() === [...EVENS].sort().join();

/** Writes down every change on the table with its time. Runs in the page. */
function recorder() {
  window.__log = [];
  let last = '';
  const read = () => {
    const on = (name) => {
      const at = document.querySelector('[data-anchor="' + name + '"]');
      return !!at && !at.disabled;
    };
    return {
      live: on('claim-pass'),
      choosing: !!document.querySelector('[data-anchor="call-cancel"]'),
      mine: !!document.querySelector('.tbl-mine.is-turn'),
      tile: Number(document.querySelector('.tbl-latest [data-tile-id]')?.dataset.tileId ?? -1),
      clock: !!document.querySelector('.tbl-latest .tbl-timer'),
      shown: [0, 1, 2, 3].map((seat) => document.querySelectorAll('[data-anchor="exposures-' + seat + '"] .tile').length).join(),
      rack: [...document.querySelectorAll('[data-anchor="rack"] button[data-tile-id]')].map((t) => t.dataset.tileId).join(),
      over: [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Next game'),
      toast: [...document.querySelectorAll('.ui-toast')].map((t) => t.textContent).join('|'),
    };
  };
  const tick = () => {
    const now = read();
    const text = JSON.stringify(now);
    if (text !== last && document.querySelector('.tbl')) window.__log.push({ t: performance.now(), ...now });
    last = text;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const sizes = only ? [only] : ['small', 'tall'];
let bad = 0;
const check = (ok, name, extra = '') => {
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra === '' ? '' : ': ' + extra));
};
const near = (ms, want, less = 120, more = 250) => ms >= want - less && ms <= want + more;
const seconds = (ms) => (ms / 1000).toFixed(2) + ' s';

const findings = await withBrowser(async ({ newPage, url, report }) => {
  for (const size of sizes) {
    const label = size === 'small' ? '360x640' : '390x844';
    const say = (name) => label + ' ' + name;
    const sit = async (deal, settings = {}) => {
      const page = await newPage(size);
      const save = savedGame(deal);
      await page.addInitScript(([game, own]) => {
        if (sessionStorage.getItem('dealt')) return;
        sessionStorage.setItem('dealt', '1');
        localStorage.setItem('amj.game.v1', game);
        localStorage.setItem('amj.settings.v1', own);
      }, [JSON.stringify(save), JSON.stringify({ callTime: deal.callTime, ...settings })]);
      await page.addInitScript(recorder);
      await page.goto(url + '#/table');
      await page.waitForSelector('[data-anchor="claim-pass"]:enabled');
      return page;
    };
    const leave = (page) => page.context().close();
    const log = (page) => page.evaluate(() => window.__log);
    const now = (page) => page.evaluate(() => performance.now());
    const picture = async (page, name) => {
      await page.screenshot({ path: 'design/shots/call-flow-' + name + '-' + label + '.png' });
      // The chooser lies over the players at the sides, on purpose.
      const choosing = (await page.locator('.tbl-prompt').count()) > 0;
      for (const problem of (await layoutProblems(page)).filter((p) => !choosing || !p.startsWith('covered'))) report('[' + say(name) + '] ' + problem);
    };
    const button = (page, name) => page.locator('[data-anchor="' + name + '"]');
    const over = (page, ms) => page.waitForSelector('[data-anchor="claim-pass"]:disabled', { timeout: ms });
    /** How long Pass and Call were live, for every discard in the log whose wait has ended. */
    const waits = (entries) => {
      const out = [];
      let from = null;
      for (const at of entries) {
        if (at.live && !from) from = at;
        else if (!at.live && from) {
          out.push({ tile: from.tile, ms: at.t - from.t, end: at.t, rack: from.rack, clock: from.clock });
          from = null;
        }
      }
      return out;
    };

    const PAIR = { mine: ['6B', '6B', 'F'], tile: '6B' };
    const NONE = { mine: ['6B', '6B', 'F'], tile: '8D' };

    // 1. The stopwatch. The same rack; one discard makes a pung, the other is of no use.
    const looks = {};
    for (const callTime of ['fast', 'normal', 'slow']) {
      const took = {};
      for (const [name, deal] of [['callable', PAIR], ['useless', NONE]]) {
        const page = await sit({ ...deal, by: 1, callTime });
        if (callTime === 'normal') {
          await page.waitForTimeout(700);
          looks[name] = await page.evaluate(() => {
            const box = (e) => {
              const b = e.getBoundingClientRect();
              return [e.className?.baseVal ?? e.className, b.x, b.y, b.width, b.height].join(' ');
            };
            return {
              bar: document.querySelector('.tbl-acts').outerHTML,
              boxes: [...document.querySelectorAll('.tbl, .tbl > *, .tbl-mine *, .tbl-dock *, .tbl-acts *, .tbl-latest, .tbl-latest-clock')].filter((e) => !e.closest('.tile')).map(box).join('\n'),
              said: document.querySelector('.tbl-say').innerText,
              toasts: document.querySelectorAll('.ui-toast').length,
            };
          });
          await picture(page, 'wait-' + name);
        }
        await over(page, WAIT[callTime] + 3000);
        const [first] = waits(await log(page));
        took[name] = first.ms;
        check(near(first.ms, WAIT[callTime]) && first.clock, say(callTime + ', ' + name + ' discard waits ' + WAIT[callTime] / 1000 + ' s, with a clock'), seconds(first.ms));
        await leave(page);
      }
      check(Math.abs(took.callable - took.useless) < 120, say(callTime + ': both wait the same'), Math.round(Math.abs(took.callable - took.useless)) + ' ms apart');
    }
    check(looks.callable.bar === looks.useless.bar && looks.callable.boxes === looks.useless.boxes && looks.callable.toasts + looks.useless.toasts === 0, say('callable and useless look the same, place for place'));
    console.log('     ' + JSON.stringify([looks.callable.said, looks.useless.said]));

    // 2. No limit: it waits, without a clock, until Pass.
    {
      const page = await sit({ ...PAIR, by: 1, callTime: 'none' });
      await page.waitForTimeout(14_000);
      const [last] = (await log(page)).slice(-1);
      check(last.live && !last.clock && waits(await log(page)).length === 0, say('no limit: still waiting after 14 s, no clock'));
      await picture(page, 'no-limit');
      await button(page, 'claim-pass').tap();
      const at = await now(page);
      await page.waitForFunction((tile) => window.__log.at(-1).tile !== tile, last.tile);
      const next = (await log(page)).find((e) => e.tile !== last.tile && e.t > at - 100);
      check(next.t - at < 1300, say('Pass ends it: the next player has drawn and discarded'), seconds(next.t - at) + ' later');
      await leave(page);
    }

    // 3. Call, look, never mind.
    {
      const page = await sit({ ...PAIR, by: 1, callTime: 'normal' });
      await page.waitForTimeout(1000);
      await button(page, 'call').tap();
      await page.waitForSelector('.tbl-prompt');
      await page.waitForTimeout(4600);
      check((await log(page)).at(-1).choosing, say('Call stops the clock: still choosing after more than the wait'));
      check((await page.locator('.tbl-option[aria-checked="true"], [data-anchor="rack"] [aria-pressed="true"]').count()) === 0 && !(await button(page, 'call-confirm').isEnabled()), say('nothing is picked for the player'), (await page.locator('.tbl-option').allInnerTexts()).join(', '));
      await picture(page, 'choose');
      await button(page, 'call-cancel').tap();
      await page.waitForSelector('[data-anchor="claim-pass"]:enabled');
      check(await page.locator('.tbl-latest .is-latest').isVisible(), say('never mind: the tile is back on the table'));
      await over(page, 8000);
      let entries = await log(page);
      let [before, after] = waits(entries);
      check(near(before.ms + after.ms, 5000, 200, 350), say('and the wait goes on with what was left'), seconds(before.ms) + ' + ' + seconds(after.ms));
      await leave(page);

      const late = await sit({ ...PAIR, by: 1, callTime: 'normal' });
      await late.waitForTimeout(4200);
      await button(late, 'call').tap();
      await late.waitForTimeout(600);
      await button(late, 'call-cancel').tap();
      await late.waitForSelector('[data-anchor="claim-pass"]:enabled');
      await over(late, 8000);
      entries = await log(late);
      [before, after] = waits(entries);
      check(near(after.ms, 2000), say('late in the wait it still gets 2 s'), seconds(before.ms) + ', then ' + seconds(after.ms));
      await leave(late);
    }

    // 4. Call and confirm; then the player's own discard, which nobody waits for.
    {
      const page = await sit({ ...PAIR, by: 1, callTime: 'normal' });
      await page.waitForTimeout(500);
      await button(page, 'call').tap();
      await page.locator('.tbl-option').first().tap();
      await page.waitForTimeout(450);
      await picture(page, 'choose-picked');
      await button(page, 'call-confirm').tap();
      const at = await now(page);
      await page.waitForSelector('.tbl-mine.is-turn', { timeout: 6000 });
      const entry = (await log(page)).find((e) => e.shown.startsWith('3,'));
      check(!!entry && entry.t - at < 700, say('confirm: the pung is shown'), entry && seconds(entry.t - at) + ' later');
      await page.waitForTimeout(500);
      await picture(page, 'called');
      const own = (await log(page)).at(-1).tile;
      const tile = page.locator('[data-anchor="rack"] button[data-tile-id]').last();
      await tile.tap();
      await button(page, 'discard').tap();
      const thrown = await now(page);
      await page.waitForFunction(() => window.__log.some((e, i, all) => i && all[i - 1].mine && !e.mine));
      await page.waitForSelector('[data-anchor="claim-pass"]:enabled', { timeout: 4000 });
      const entries2 = (await log(page)).filter((e) => e.t > thrown - 100);
      const mineDown = entries2.find((e) => e.tile !== own);
      const next = entries2.find((e) => mineDown && e.t > mineDown.t && e.tile !== mineDown.tile);
      check(!!next && next.t - mineDown.t < 1500 && !entries2.some((e) => e.live && e.tile === mineDown.tile), say('no wait after the player’s own discard: the next one lands'), next && seconds(next.t - mineDown.t) + ' later');
      await leave(page);
    }

    // 5. Call with nothing possible.
    {
      const page = await sit({ ...NONE, by: 1, callTime: 'normal' });
      await page.waitForTimeout(800);
      await button(page, 'call').tap();
      await page.waitForSelector('.ui-toast');
      check(/can’t call that tile/.test((await log(page)).at(-1).toast) && (await page.locator('.tbl-prompt').count()) === 0, say('nothing possible: one plain line'), (await log(page)).at(-1).toast);
      await page.waitForTimeout(250);
      await picture(page, 'cannot');
      await over(page, 6000);
      const [first] = waits(await log(page));
      check(near(first.ms, 5000), say('and the wait goes on'), seconds(first.ms));
      await leave(page);
    }

    // 6. A bot wants the tile: nothing of it shows before the wait is over.
    {
      const page = await sit({ mine: ['5B', '5B'], tile: '6B', bot: { 3: without(EVENS, '6B') }, by: 1, callTime: 'normal' });
      await page.waitForFunction(() => window.__log.some((e) => e.over || /[1-9]/.test(e.shown)), null, { timeout: 12_000 });
      const entries = await log(page);
      const end = entries.find((e) => !e.live && e.t > entries.find((f) => f.live).t);
      const start = entries.find((e) => e.live);
      const seen = entries.find((e) => e.over || /[1-9]/.test(e.shown));
      check(near(end.t - start.t, 5000) && seen.t >= end.t, say('a bot’s Mahjong comes only after the wait'), seconds(seen.t - start.t));
      await leave(page);

      // One short of ready, and the pung brings it there: a call any bot makes.
      const two = await sit({ mine: ['5B', '5B'], tile: '6B', bot: { 2: without(EVENS, '6B', 'F') }, by: 1, callTime: 'normal' });
      await two.waitForFunction(() => /[1-9]/.test(window.__log.at(-1).shown) || window.__log.at(-1).tile !== window.__log[0].tile, null, { timeout: 12_000 });
      const all = await log(two);
      const begun = all.find((e) => e.live);
      const shown = all.find((e) => /[1-9]/.test(e.shown));
      check(!!shown && near(shown.t - begun.t, 5000, 120, 500), say('a bot’s pung comes only after the wait'), shown ? seconds(shown.t - begun.t) : 'no call was made');
      await two.waitForTimeout(300);
      await picture(two, 'bot-called');
      await leave(two);
    }

    // 7. Mahjong on a discard, through Call.
    {
      const page = await sit({ mine: without(EVENS, 'F'), tile: 'F', by: 2, callTime: 'fast' });
      check((await page.locator('[data-anchor="mahjong"]').count()) === 0, say('Mahjong is not offered before Call'));
      await page.waitForTimeout(400);
      await button(page, 'call').tap();
      await page.waitForTimeout(500);
      await picture(page, 'mahjong');
      await button(page, 'mahjong').tap();
      await page.getByRole('button', { name: 'Next game' }).waitFor({ timeout: 8000 });
      check(/You called Ruth’s Flower/.test(await page.locator('main').innerText()), say('Mahjong through Call wins'), (await page.locator('main').innerText()).split('\n').slice(0, 4).join(' / '));
      await leave(page);
    }

    // 8. Left alone: a stretch of play. Every wait the same, every bot at the same pace, the player's draw by itself.
    {
      const page = await sit({ mine: ['5B', '5B', '2D', '2D', '6C', '6C', 'F', 'F', 'J'], tile: '8D', by: 3, callTime: 'fast' });
      const until = Date.now() + 45_000;
      while (Date.now() < until) {
        const at = await page.evaluate(() => window.__log.at(-1));
        if (at.over) break;
        if (at.mine && !at.live) {
          const tiles = page.locator('[data-anchor="rack"] button[data-tile-id]:not([aria-label*="oker"])');
          await tiles.nth((at.tile * 7) % (await tiles.count())).tap().catch(() => {});
          await button(page, 'discard').tap({ timeout: 800 }).catch(() => {});
        }
        await page.waitForTimeout(120);
      }
      const entries = await log(page);
      const all = waits(entries);
      const sorted = { callable: [], useless: [] };
      for (const { tile, ms, rack } of all) {
        const ids = rack.split(',').map(Number);
        sorted[ids.filter((id) => kindOf(id) === kindOf(tile) || kindOf(id) === 'J').length >= 2 ? 'callable' : 'useless'].push(Math.round(ms));
      }
      const every = [...sorted.callable, ...sorted.useless];
      check(every.length >= 8 && every.every((ms) => near(ms, 2000)), say('in play every wait is 2 s'), 'callable ' + sorted.callable.join(' ') + ' | useless ' + sorted.useless.join(' '));
      // A bot's move: from the end of a wait to its own discard on the table (draw, then discard: two beats).
      const pace = [];
      for (const wait of all) {
        const next = entries.find((e) => e.t > wait.end && e.tile !== wait.tile);
        const between = entries.filter((e) => e.t >= wait.end && next && e.t <= next.t);
        if (next && !between.some((e) => e.mine) && between.every((e) => e.shown === between[0].shown)) pace.push(Math.round(next.t - wait.end));
      }
      check(pace.length > 3 && Math.max(...pace) - Math.min(...pace) < 200 && Math.max(...pace) < 1000, say('every bot draws and discards at one pace'), pace.join(' ') + ' ms');
      const draws = [];
      for (const wait of all) {
        const i = entries.findIndex((e) => e.t >= wait.end);
        const drawn = entries.slice(i).find((e) => e.mine);
        const thrown = entries.slice(i).find((e) => e.tile !== wait.tile);
        if (drawn && (!thrown || drawn.t < thrown.t)) draws.push(Math.round(drawn.t - wait.end));
      }
      check(draws.length > 0 && draws.every((ms) => ms < 600), say('when the player is next, the draw follows by itself'), draws.join(' ') + ' ms after the wait');
      await leave(page);
    }
  }
});
console.log(findings.length ? findings.length + ' findings' : 'clean');
process.exit(bad || failed(findings) ? 1 : 0);
