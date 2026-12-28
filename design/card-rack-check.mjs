// The card open above the player's own tiles: checks and screenshots.  node design/card-rack-check.mjs <dev-server-url> [layout|slide|live|app|lesson]
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://localhost:5188';
const only = process.argv[3];
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let bad = 0;
const check = (name, ok, extra = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
};
const open = async (url, width, height) => {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  page.on('pageerror', (e) => check('no page error', false, e.message));
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && check('no console error', false, m.text().slice(0, 300)));
  await page.goto(`${base}${url}`, { timeout: 90000 });
  return page;
};
const gallery = (query, w, h) => open(`/design/gallery.html?${query}`, w, h);
/** Show a fixture, with a card of real length. */
const push = (page, name) =>
  page.evaluate(async (fixture) => {
    const { FIXTURES } = await import('/src/ui/dev/fixtures.ts');
    const { BUNDLED_CARDS } = await import('/src/card/index.ts');
    window.client.push({ ...FIXTURES[fixture](), card: BUNDLED_CARDS[0], gameId: 'check' });
  }, name);
const cardButton = (page) => page.locator('[data-anchor="card"]');
const shot = (page, name) => page.screenshot({ path: `design/shots/card-rack-${name}.png` });
const settle = (page) => page.waitForTimeout(550);
/** What is wrong with the arrangement, and how many hands can be read without scrolling. */
const look = (page) =>
  page.evaluate(() => {
    const wrong = [];
    const card = document.querySelector('.tbl-card');
    if (!card) return { wrong: ['no card'] };
    const seen = (e, what) => {
      if (!e.getBoundingClientRect().width) return;
      const b = e.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      if (b.left < -1 || b.right > innerWidth + 1 || b.top < -1 || b.bottom > innerHeight + 1) wrong.push(`${what} off screen`);
      else if (!top || !(e.contains(top) || top.contains(e))) wrong.push(`${what} covered by ${top?.className}`);
    };
    for (const tile of document.querySelectorAll('.tbl-rack .tile')) seen(tile, `rack ${tile.getAttribute('aria-label')}`);
    for (const tile of document.querySelectorAll('.tbl-mine .tile')) seen(tile, `mine ${tile.getAttribute('aria-label')}`);
    for (const b of document.querySelectorAll('.tbl-acts button, .tbl-prompt button, .tbl-card-corner button')) seen(b, `button ${b.textContent || b.getAttribute('aria-label')}`);
    const c = card.getBoundingClientRect();
    const body = card.querySelector('.ui-sheet-body');
    if (body.scrollWidth > body.clientWidth + 1) wrong.push('card scrolls sideways');
    if (document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1) wrong.push('page scrolls');
    const chips = card.querySelector('.cv-filters')?.getBoundingClientRect().bottom ?? c.top;
    const hands = [...card.querySelectorAll('.cv-hand')].filter((h) => {
      const b = h.getBoundingClientRect();
      return b.top >= chips - 1 && b.bottom <= c.bottom + 1 && b.right <= c.right + 1;
    }).length;
    return { wrong, hands, size: `${Math.round(c.width)}x${Math.round(c.height)}` };
  });
const verify = async (page, name, atLeast) => {
  const { wrong, hands, size } = await look(page);
  check(name, wrong.length === 0 && hands >= atLeast, `card ${size}, ${hands} hands in view ${[...new Set(wrong)].join('; ')}`);
};
const slideShot = (page, name) => page.screenshot({ path: `design/shots/card-slide-${name}.png` });
const state = (page) =>
  page.evaluate(() => {
    const box = (q) => document.querySelector(q)?.getBoundingClientRect();
    const card = box('.tbl-card');
    const sideways = matchMedia('(orientation: landscape) and (max-height: 560px)').matches;
    // Every corner of the latest discard and its text: on the screen, with nothing of the card or the player's side over it.
    const parts = [...document.querySelectorAll('.tbl-latest .tile, .tbl-latest p, .tbl-latest .tbl-timer')].map((e) => e.getBoundingClientRect());
    const free = (x, y) => {
      const top = document.elementFromPoint(x, y);
      return !!top?.closest('.tbl-pool') && getComputedStyle(document.querySelector('.tbl-pool')).visibility === 'visible';
    };
    const discard = parts.length > 1 && parts.every((b) => [[b.left + 1, b.top + 1], [b.right - 1, b.top + 1], [b.left + 1, b.bottom - 1], [b.right - 1, b.bottom - 1]].every(([x, y]) => free(x, y)));
    const covered = [...document.querySelectorAll('.tbl-acts button')].filter((b) => {
      const r = b.getBoundingClientRect();
      return ![[r.left + 2, r.top + r.height / 2], [r.right - 2, r.top + r.height / 2], [r.left + r.width / 2, r.top + 2], [r.left + r.width / 2, r.bottom - 2], [r.left + r.width / 2, r.top + r.height / 2]].every(([x, y]) => b.contains(document.elementFromPoint(x, y)));
    }).length;
    const grip = box('.tbl-card-grip');
    return { size: Math.round(sideways ? card.width : card.height), discard, covered, sideways, x: grip.left + grip.width / 2, y: grip.top + grip.height / 2, now: document.querySelector('.tbl-card-grip').getAttribute('aria-valuetext'), stored: localStorage.getItem('amj.cardPanel.v1') };
  });
/** The tip about pins, which goes away by itself, takes a line of the card. */
const noTip = async (page) => {
  await page.evaluate(() => localStorage.setItem('amj.pins.v1', JSON.stringify({ version: 1, games: [], tips: 9 })));
  await page.reload();
  await page.locator('.tbl-rack').waitFor();
};
/** A finger on the handle: `by` px, reporting the panel's size on the way. */
const slide = async (page, by, during) => {
  const touch = await page.context().newCDPSession(page);
  const from = await state(page);
  const point = (d) => [{ x: from.x + (from.sideways ? d : 3), y: from.y + (from.sideways ? 3 : d) }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) });
  const sizes = [];
  for (let i = 1; i <= 10; i++) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point((by * i) / 10) });
    await page.waitForTimeout(20);
    sizes.push((await state(page)).size);
  }
  await during?.();
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(350);
  return { from: from.size, sizes, ...(await state(page)) };
};
const tapGrip = async (page) => {
  const { x, y } = await state(page);
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(350);
  return state(page);
};
const SIZES = { '360x640': [360, 640, 3], '390x844': [390, 844, 5], '844x390': [844, 390, 4], '640x360': [640, 360, 1] };
try {
  if (!only || only === 'layout') {
    for (const [size, [w, h, hands]] of Object.entries(SIZES)) {
      const page = await gallery('state=turn', w, h);
      await page.locator('.tbl-rack').waitFor();
      for (const fixture of ['turn', 'deal', 'turn-mahjong', 'two-groups', 'endgame', 'other-turn', 'charleston', 'charleston-blind', 'vote', 'courtesy']) {
        await push(page, fixture);
        await page.waitForTimeout(60);
        if (!(await page.locator('.tbl-card').count())) await cardButton(page).tap();
        await settle(page);
        await verify(page, `${size} ${fixture}`, hands);
        if (['turn', 'two-groups', 'charleston', 'vote'].includes(fixture)) await shot(page, `${fixture}-${size}`);
      }
      // A call comes in while the card is open.
      await push(page, 'turn');
      for (const fixture of ['wait', 'call', 'call-misfit']) {
        await push(page, fixture);
        await settle(page);
        check(`${size} ${fixture}: the card stays, the countdown runs until Call`, (await page.locator('.tbl-card').count()) === 1 && (await page.locator('.tbl-timer:visible').count()) === (fixture === 'wait' ? 1 : 0));
        await verify(page, `${size} ${fixture}`, 1);
        await shot(page, `${fixture}-${size}`);
      }
      await page.context().close();
    }
    for (const [query, name] of [['theme=dark', 'dark'], ['legible', 'legible'], ['theme=dark&legible&hints', 'dark-legible-marks']]) {
      for (const [w, h] of [[360, 640], [844, 390]]) {
        const page = await gallery(`state=turn&${query}`, w, h);
        await page.locator('.tbl-rack').waitFor();
        await push(page, 'turn');
        await cardButton(page).tap();
        for (const n of [4, 9]) await page.locator('.cv-section .cv-pin').nth(n).tap();
        await page.locator('.tbl-card .ui-sheet-body').evaluate((b) => b.scrollTo(0, 0));
        await settle(page);
        await verify(page, `${name} ${w}x${h}`, 2);
        await shot(page, `${name}-${w}x${h}`);
        await page.context().close();
      }
    }
  }
  if (!only || only === 'slide') {
    // The handle of the card panel: drag, tap, keys, the size this device remembers, and the discard behind it.
    for (const [w, h] of [[360, 640], [390, 844], [844, 390], [640, 360]]) {
      const size = `${w}x${h}`;
      const page = await gallery('state=other-turn', w, h);
      await noTip(page);
      await push(page, 'other-turn');
      await cardButton(page).tap();
      await settle(page);
      const full = await state(page);
      check(`${size} opens at its full size`, full.now === 'Full size' && full.covered === 0, JSON.stringify(full));
      await slideShot(page, `full-${size}`);

      // The full size is what the player's groups leave, no more and no less.
      const room = () => page.evaluate(() => [document.querySelector('.tbl-screen').style.getPropertyValue('--card-size'), document.querySelector('.tbl-card-room').getBoundingClientRect()].map((v) => (typeof v === 'string' ? parseFloat(v) : v)));
      for (const fixture of ['endgame', 'turn', 'other-turn']) {
        await push(page, fixture);
        await settle(page);
        const [px, box] = await room();
        check(`${size} full follows the room: ${fixture}`, Math.abs(px - (full.sideways ? box.width : box.height)) <= 1, `${px}`);
      }
      const short = await tapGrip(page);
      check(`${size} a tap makes it short, with the latest discard in view`, /Short/.test(short.now) && short.size < full.size && short.discard && short.covered === 0, JSON.stringify(short));
      await verify(page, `${size} short`, h > 700 ? 4 : 2);
      await slideShot(page, `short-${size}`);
      check(`${size} a tap makes it full again`, (await tapGrip(page)).size === full.size);

      const up = await slide(page, -full.size, () => slideShot(page, `smallest-${size}`));
      const passed = new Set(up.sizes.filter((s) => s < full.size && s > up.size));
      check(`${size} it follows the finger to its smallest size`, up.sizes.every((s, i) => !i || s <= up.sizes[i - 1]) && passed.size >= 2 && up.size <= short.size && up.discard, JSON.stringify(up.sizes));
      await verify(page, `${size} smallest`, 2);
      const between = Math.round((up.size + short.size) / 2);
      const half = between - up.size > 15 ? await slide(page, between - up.size) : up;
      if (short.size - up.size > 40) check(`${size} and stays where it is let go`, Math.abs(half.size - between) <= 2 && half.discard, `${between} ${JSON.stringify(half)}`);
      const near = short.size - half.size > 30 ? await slide(page, short.size - half.size + 9) : await state(page);
      if (short.size - up.size > 40) check(`${size} close to the short size it settles there`, Math.abs(near.size - short.size) <= 1, `${near.size} for ${short.size}`);
      const cut = await slide(page, full.size - near.size - 62);
      check(`${size} it never rests on half a discard`, cut.discard && cut.size < full.size, JSON.stringify(cut));
      check(`${size} the rest of the way it settles at full`, (await slide(page, full.size - cut.size - 15)).size === full.size);

      const grip = page.locator('.tbl-card-grip');
      const press = async (key) => {
        await grip.press(key);
        await page.waitForTimeout(300);
        return state(page);
      };
      const [smaller, larger] = full.sideways ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
      const one = await press(smaller);
      const home = await press('Home');
      const back = await press(larger);
      check(`${size} the keys resize it`, one.size < full.size && one.discard && home.size === up.size && back.size > home.size && (await press('End')).size === full.size && (await press('Enter')).size === short.size, [one.size, home.size, back.size].join());

      // Reading the card at the short size: scroll, filter, pin.
      const body = page.locator('.tbl-card .ui-sheet-body');
      await body.evaluate((b) => b.scrollTo(0, 600));
      check(`${size} short: scrolls`, (await body.evaluate((b) => b.scrollTop)) > 300);
      const first = () => page.evaluate(() => {
        const top = document.querySelector('.tbl-card .cv-filters').getBoundingClientRect().bottom;
        return [...document.querySelectorAll('.tbl-card .cv-hand')].find((e) => e.getBoundingClientRect().bottom > top + 8)?.textContent;
      });
      const reading = await first();
      await tapGrip(page);
      const after = await first();
      check(`${size} the same hands stay at the top when it grows`, full.sideways ? !!after : after === reading, `${reading} | ${after}`);
      await tapGrip(page);
      await page.locator('.tbl-card .cv-chip').nth(2).tap();
      await page.locator('.tbl-card .cv-section .cv-pin').first().tap();
      check(`${size} short: filters and pins`, (await page.locator('.tbl-card .cv-pins .cv-pin').count()) === 1);
      await body.evaluate((b) => b.scrollTo(0, 0));

      // Closed and opened, and after a reload.
      await cardButton(page).tap();
      check(`${size} closed, nothing of it is left`, await page.evaluate(() => !document.querySelector('.tbl-screen').style.length && !document.querySelector('.tbl-screen').dataset.card && getComputedStyle(document.querySelector('.tbl-pool')).position === 'relative'));
      await page.reload();
      await page.locator('.tbl-rack').waitFor();
      await push(page, 'other-turn');
      await cardButton(page).tap();
      await settle(page);
      check(`${size} the size is remembered`, (await state(page)).size === short.size && (await state(page)).discard, JSON.stringify(await state(page)));

      // Every stage of a game at the short size; the room changes with the player's groups.
      for (const fixture of ['turn', 'two-groups', 'endgame', 'turn-mahjong', 'other-turn']) {
        await push(page, fixture);
        await settle(page);
        const s = await state(page);
        const latest = await page.locator('.tbl-latest').count();
        // With a pinned hand on top.
        await verify(page, `${size} short ${fixture}`, h > 700 ? 2 : 1);
        check(`${size} short ${fixture}: discard and buttons`, (s.discard || !latest) && s.covered === 0, JSON.stringify(s));
        if (fixture === 'endgame') await slideShot(page, `${fixture}-${size}`);
      }
      // A discard waiting for calls, with its countdown: beside it, or in the player's strip when the card covers it.
      for (const [name, key] of [['smallest', 'Home'], ['middle', larger], ['full', 'End'], ['short', 'Enter']]) {
        await push(page, 'other-turn');
        await settle(page);
        const before = await press(key);
        await push(page, 'wait');
        await settle(page);
        const s = await state(page);
        const clock = page.locator('.tbl-timer:visible');
        const beside = await page.locator('.tbl-latest .tbl-timer:visible').count();
        check(`${size} ${name}: the waiting discard and its one countdown`, (name === 'full' || (s.discard && beside === 1)) && s.covered === 0 && (await clock.count()) === 1, JSON.stringify(s));
        check(`${size} ${name}: the card keeps its size when the wait begins`, Math.abs(s.size - before.size) <= 1, `${before.size} ${s.size}`);
        if (name !== 'full') {
          const [tile, ring, panel] = await Promise.all(['.tbl-latest .tile', '.tbl-latest .tbl-timer', '.tbl-card'].map((e) => page.locator(e).boundingBox()));
          const clear = (b) => (full.sideways ? b.x >= panel.x + panel.width - 1 : b.y >= panel.y + panel.height - 1) && b.x + b.width <= w && b.y + b.height <= h;
          check(`${size} ${name}: tile and clock are clear of the card`, clear(tile) && clear(ring), JSON.stringify([tile, ring, panel]));
        }
      }
      await push(page, 'call');
      await settle(page);
      await verify(page, `${size} short, then a call`, size === '640x360' ? 0 : 1);
      await push(page, 'other-turn');
      await settle(page);
      check(`${size} after a call it is back at its size`, (await state(page)).size === short.size && (await state(page)).discard, JSON.stringify(await state(page)));
      for (const fixture of ['charleston', 'vote']) {
        await push(page, fixture);
        if (!(await page.locator('.tbl-card').count())) await cardButton(page).tap();
        await settle(page);
        check(`${size} ${fixture}: full, and no handle`, (await page.locator('.tbl-card-grip').count()) === 0);
        await verify(page, `${size} ${fixture}`, 1);
      }
      // A message, at the foot of the card.
      await push(page, 'turn');
      if (!(await page.locator('.tbl-card').count())) await cardButton(page).tap();
      await settle(page);
      await page.locator('[data-anchor="sort"]').tap();
      await page.waitForTimeout(200);
      const [toast, panel] = [await page.locator('.ui-toast').first().boundingBox(), await page.locator('.tbl-card').boundingBox()];
      check(`${size} short: a message stays on the card, off the discard`, toast.y > panel.y + 44 && toast.y + toast.height <= panel.y + panel.height && toast.x + toast.width <= panel.x + panel.width + 1, JSON.stringify([toast, panel]));
      await page.context().close();
    }
    for (const [query, name] of [['theme=dark', 'dark'], ['legible', 'legible'], ['theme=dark&legible&hints', 'dark-legible-marks']]) {
      for (const [w, h] of [[360, 640], [844, 390]]) {
        const page = await gallery(`state=other-turn&${query}`, w, h);
        await noTip(page);
        await push(page, 'other-turn');
        await cardButton(page).tap();
        await settle(page);
        const s = await tapGrip(page);
        check(`${name} ${w}x${h} short`, s.discard && s.covered === 0, JSON.stringify(s));
        await verify(page, `${name} ${w}x${h} short`, name === 'dark-legible-marks' ? 1 : 2);
        await page.locator('.tbl-card-grip').press('Shift');
        await slideShot(page, `${name}-${w}x${h}`);
        await page.context().close();
      }
    }
    // With a mouse, and with motion reduced.
    const page = await gallery('state=other-turn', 360, 640);
    await page.locator('.tbl-rack').waitFor();
    await push(page, 'other-turn');
    await cardButton(page).tap();
    await settle(page);
    const at = await state(page);
    check('it moves to its place', (await page.evaluate(() => { document.querySelector('.tbl-card-grip').click(); return getComputedStyle(document.querySelector('.tbl-card')).transitionDuration; })) !== '0s');
    await page.waitForTimeout(350);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    check('but not with reduced motion', (await page.evaluate(() => { document.querySelector('.tbl-card-grip').click(); return getComputedStyle(document.querySelector('.tbl-card')).transitionDuration; })) === '0s');
    await page.waitForTimeout(350);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y - 60, { steps: 5 });
    await page.mouse.move(at.x, at.y - 90, { steps: 5 });
    await page.waitForTimeout(50);
    const held = (await state(page)).size;
    await page.mouse.up();
    await page.waitForTimeout(350);
    check('the mouse drags it too, without a tap at the end', Math.abs(held - (at.size - 90)) <= 2 && Math.abs((await state(page)).size - held) <= 19, `${held} ${(await state(page)).size}`);
    await page.context().close();
  }
  if (!only || only === 'live') {
    const page = await gallery('state=live&seed=pins&time=fast', 360, 640);
    const snap = () => page.evaluate(() => { const s = window.client.getSnapshot(); return { phase: (s.view ?? s.table).phase.type, mine: s.view?.phase.seat === s.view?.seat, rack: s.view?.rack.length }; });
    const rack = () => page.$$eval('.tbl-slot', (all) => all.map((s) => s.querySelector('.tile')?.getAttribute('aria-label') ?? '-').join());
    await page.locator('.tbl-rack').waitFor();
    await cardButton(page).tap();
    await settle(page);
    const before = await rack();
    await page.locator('[data-anchor="sort"]').tap();
    await page.waitForTimeout(400);
    check('Sort works with the card open', (await rack()) !== before);
    await shot(page, 'live-sort-360x640');
    const a = await page.locator('[data-slot="0"]').boundingBox();
    const b = await page.locator('[data-slot="9"]').boundingBox();
    const sorted = await rack();
    const drag = async (to) => {
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + 40, a.y + 20, { steps: 4 });
      await page.mouse.move(to.x, to.y, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(300);
    };
    await drag({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
    check('dragging rearranges', (await rack()) !== sorted);
    // The Charleston, start to end, without closing the card.
    for (let i = 0; i < 40; i++) {
      const { phase } = await snap();
      if (phase === 'charleston') {
        const free = page.locator('.tbl-slot button:not(.is-dim):not([aria-pressed="true"])');
        while ((await page.locator('.tbl-slot button[aria-pressed="true"]').count()) < 3) await free.first().tap();
        if (i === 0) {
          check('chosen tiles stay on the rack, lifted', (await page.locator('.tbl-slot.is-away').count()) === 0);
          await shot(page, 'live-pass-360x640');
        }
        await page.waitForTimeout(430);
        await page.locator('[data-anchor=pass]').tap();
      } else if (phase === 'charlestonVote') {
        await page.waitForTimeout(430);
        await page.locator('[data-anchor=vote-stop]').tap();
      } else if (phase === 'courtesy') {
        await page.waitForTimeout(430);
        await page.locator('[data-anchor=courtesy]').tap();
      } else break;
      await page.waitForTimeout(150);
      if (await page.locator('[data-anchor=pass], [data-anchor=courtesy], [data-anchor=vote-stop]').count()) check('the card stays open between passes', (await page.locator('.tbl-card').count()) === 1);
    }
    let discards = 0;
    let calls = 0;
    for (let i = 0; i < 120 && discards < 4; i++) {
      const now = await snap();
      if (now.phase === 'gameOver') break;
      if (await page.locator('[data-anchor=claim-pass]:enabled').count()) {
        if (!calls++) await verify(page, 'live wait', 1);
        await page.waitForTimeout(430);
        await page.locator('[data-anchor=claim-pass]').tap().catch(() => {});
      } else if (now.phase === 'turn' && now.mine) {
        if (discards === 0) {
          const drop = await page.evaluate(() => window.client.getSnapshot().table.discards.length);
          const r = await page.locator('[data-slot="0"]').boundingBox();
          await drag({ x: r.x + 60, y: 120 });
          check('a drag onto the card discards nothing', (await page.evaluate(() => window.client.getSnapshot().table.discards.length)) === drop);
        }
        if (discards === 1) {
          // Slid up, the discards it leaves in view are a place to throw a tile.
          await tapGrip(page);
          const thrown = () => page.evaluate(() => window.client.getSnapshot().table.discards.filter((d) => d.by === window.client.getSnapshot().view.seat).length);
          const own = await thrown();
          const r = await page.locator('.tbl-slot button[aria-label]:not([aria-label*="oker"])').first().boundingBox();
          const felt = await page.locator('.tbl-pool').boundingBox();
          await page.mouse.move(r.x + 20, r.y + 20);
          await page.mouse.down();
          await page.mouse.move(r.x + 40, r.y - 10, { steps: 4 });
          await page.mouse.move(180, felt.y + felt.height - 30, { steps: 6 });
          await page.mouse.up();
          await page.waitForTimeout(300);
          check('a drag onto the discards beside the card discards', (await thrown()) === own + 1);
          await tapGrip(page);
          discards++;
          continue;
        }
        await page.locator('.tbl-slot button[aria-label]:not([aria-label*="oker"])').last().tap();
        if (!(await page.locator('[data-anchor=discard]').isEnabled())) await page.locator('.tbl-slot button').first().tap();
        await page.locator('[data-anchor=discard]').tap();
        discards++;
      }
      await page.waitForTimeout(150);
    }
    check('turns played with the card open', discards >= 3 && (await page.locator('.tbl-card').count()) === 1, `${discards} discards, ${calls} calls`);
    // Another sheet on top, and back to the card.
    await page.locator('[data-anchor="swap"]').tap().catch(() => {});
    if (await page.locator('dialog[open]').count()) {
      await page.locator('dialog[open]').getByRole('button', { name: 'Close', exact: true }).tap();
      check('the card is still there after another sheet', (await page.locator('.tbl-card').count()) === 1);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    check('Escape closes the card', (await page.locator('.tbl-card').count()) === 0);
    await page.context().close();

    // Pass-and-play: nothing of it outlives the player's turn with the phone.
    const two = await gallery('state=live&seed=pins&people=2', 360, 640);
    const ready = async () => {
      await two.waitForTimeout(500);
      await two.locator('.tbl-handoff .ui-btn').first().tap();
      await two.waitForTimeout(500);
    };
    await ready();
    await cardButton(two).tap();
    for (let n = 0; n < 3; n++) await two.locator('.tbl-slot button:not(.is-dim):not([aria-pressed="true"])').first().tap();
    await two.waitForTimeout(430);
    await two.evaluate(() => {
      window.__leaks = 0;
      new MutationObserver(() => {
        if (document.querySelector('.tbl-handoff') && document.querySelector('.tbl-rack .tile, .tbl-card')) window.__leaks++;
      }).observe(document.body, { subtree: true, childList: true });
    });
    await two.locator('[data-anchor=pass]').tap();
    await two.locator('.tbl-handoff').waitFor();
    check('no rack and no card on the handoff screen', (await two.locator('.tbl-rack .tile, .tbl-card, dialog[open]').count()) === 0);
    await ready();
    check('the next player starts with the card closed', (await two.locator('.tbl-card').count()) === 0 && (await two.evaluate(() => window.__leaks)) === 0);
    await two.context().close();
  }
  if (!only || only === 'app') {
    // The real app, with its shell around the table: pins, reload, the menu's way to the card, and the result.
    for (const [w, h] of [[360, 640], [390, 844], [844, 390]]) {
      const page = await open('/#/new', w, h);
      await page.getByRole('button', { name: 'Deal the tiles' }).click();
      await page.locator('[data-anchor="rack"]').waitFor();
      await cardButton(page).tap();
      for (const n of [4, 9]) await page.locator('.cv-section .cv-pin').nth(n).tap();
      await page.locator('.tbl-card .ui-sheet-body').evaluate((b) => b.scrollTo(0, 0));
      await settle(page);
      await verify(page, `app ${w}x${h}`, 3);
      await shot(page, `app-${w}x${h}`);
      await page.locator('[data-anchor="sort"]').tap();
      const toast = await page.locator('.ui-toast').first().boundingBox();
      const panel = await page.locator('.tbl-card').boundingBox();
      check('a message is small, and clear of the filters and the rack', toast.height < 70 && toast.y > 60 && toast.y + toast.height <= panel.y + panel.height, JSON.stringify(toast));
      await cardButton(page).tap();
      check('the Card button closes it too', (await page.locator('.tbl-card').count()) === 0);
      await page.getByRole('button', { name: 'Menu' }).tap();
      await page.locator('.ui-row', { hasText: 'The card' }).tap();
      await settle(page);
      const slid = () => page.evaluate(() => { const b = document.querySelector('.tbl-card').getBoundingClientRect(); return [b.width, b.height].map(Math.round).join('x'); });
      const large = await slid();
      await page.locator('[data-anchor="rack"]').waitFor();
      if (await page.locator('.tbl-card-grip').count()) check('the handle is only at the table', false);
      check('the Charleston has the card at its full size', large === `${Math.round(panel.width)}x${Math.round(panel.height)}`, large);
      check('the menu opens the same card, and the game goes on', (await page.locator('.tbl-card .cv-pins .cv-pin').count()) === 2 && (await page.locator('dialog[open]').count()) === 0);

      // On to the main phase, up to a turn of ours with a discard on the table: slide the card there, and come back to it.
      const table = page.locator('[data-anchor=discard]');
      const any = (name) => page.locator(`[data-anchor=${name}]`);
      const free = page.locator('.tbl-slot button:not(.is-dim):not([aria-pressed="true"]):not([aria-label*="oker"])');
      for (let i = 0; i < 400; i++) {
        const [vote, courtesy, pass, claim] = await Promise.all(['vote-stop', 'courtesy', 'pass', 'claim-pass'].map((name) => page.locator(`[data-anchor=${name}]${name === 'claim-pass' ? ':enabled' : ''}`).count()));
        if (vote || courtesy || claim) await any(vote ? 'vote-stop' : courtesy ? 'courtesy' : 'claim-pass').tap({ timeout: 1000 }).catch(() => {});
        else if (pass) await ((await any('pass').isEnabled()) ? any('pass') : free.first()).tap({ timeout: 1000 }).catch(() => {});
        else if (await page.locator('.tbl-mine.is-turn').count()) {
          if (await page.locator('.tbl-latest').count()) break;
          await free.last().tap();
          await table.tap();
        }
        await page.waitForTimeout(150);
      }
      if (!(await page.locator('.tbl-card').count())) await cardButton(page).tap();
      await settle(page);
      const start = await state(page);
      const moved = await slide(page, -Math.round(start.size * 0.3));
      check(`app ${w}x${h}: slid up, the discard, the card and the rack are all in view`, moved.size < start.size && moved.discard && moved.covered === 0, JSON.stringify(moved));
      await verify(page, `app ${w}x${h} slid`, 2);
      await slideShot(page, `app-${w}x${h}`);
      const lift = page.locator('.tbl-slot button:not([aria-label*="oker"])').last();
      await lift.tap();
      check(`app ${w}x${h}: a tile can be chosen to discard`, await table.isEnabled());
      await page.reload();
      await page.getByRole('button', { name: /Resume|Continue/ }).or(page.locator('[data-anchor="rack"]')).first().waitFor();
      if (!(await page.locator('[data-anchor="rack"]').count())) await page.getByRole('button', { name: /Resume|Continue/ }).first().tap();
      await page.locator('[data-anchor="rack"]').waitFor();
      await cardButton(page).tap();
      await settle(page);
      check(`app ${w}x${h}: the size is remembered after a reload`, Math.abs((await state(page)).size - moved.size) <= 1, `${(await state(page)).size} for ${moved.size}`);
      await page.context().close();
    }
  }
  if (!only || only === 'lesson') {
    for (const [w, h] of [[360, 640], [844, 390]]) {
      const page = await open('/#/learn', w, h);
      await page.evaluate(() => localStorage.setItem('amj.tutorial.v1', JSON.stringify({ version: 1, done: ['tiles', 'card', 'goal', 'charleston'], resume: { lesson: 'turns', step: 0 } })));
      // The lesson waits behind the short card as well.
      await page.evaluate(() => localStorage.setItem('amj.cardPanel.v1', JSON.stringify({ version: 1, size: 'short' })));
      await page.goto(`${base}/#/learn/turns`);
      await page.reload();
      const at = page.locator('.tut-text', { hasText: 'opens the card at any time' });
      for (let i = 0; i < 40 && !(await at.count()); i++) {
        const next = page.locator('.tut-actions').getByRole('button', { name: 'Next', exact: true });
        if ((await next.count()) && (await next.isEnabled())) await next.tap();
        else if (await page.locator('.tut-your-turn').count()) {
          const ring = await page.locator('.tut-ring-act').first().boundingBox();
          if (ring) await page.touchscreen.tap(ring.x + ring.width / 2, ring.y + ring.height / 2);
        }
        await page.waitForTimeout(500);
      }
      await cardButton(page).tap();
      await settle(page);
      await verify(page, `lesson ${w}x${h}`, 1);
      check('the lesson waits behind the card', !(await page.locator('.tut-bubble').isVisible()));
      await shot(page, `lesson-${w}x${h}`);
      await page.locator('[data-anchor="sort"]').tap();
      await page.getByRole('button', { name: 'Close the card' }).tap();
      check('and goes on when it is closed', /Drag/.test(await page.locator('.tut-text').innerText()), await page.locator('.tut-text').innerText());
      await page.context().close();
    }
  }
} catch (error) {
  check('run', false, error.message.split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
}
process.exit(bad ? 1 : 0);
