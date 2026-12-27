// The card open above the player's own tiles: checks and screenshots.  node design/card-rack-check.mjs <dev-server-url> [layout|live|app|lesson]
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
      for (const fixture of ['call', 'call-misfit']) {
        await push(page, fixture);
        await settle(page);
        check(`${size} ${fixture}: the card stays, the countdown runs`, (await page.locator('.tbl-card').count()) === 1 && (await page.locator('.tbl-prompt .tbl-timer').count()) === 1);
        await verify(page, `${size} ${fixture}`, 1);
        await shot(page, `${fixture}-${size}`);
      }
      await page.locator('.tbl-card .cv-hand').first().tap();
      check(`${size} turning to the card stops the countdown`, (await page.locator('.tbl-timer').count()) === 0);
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
  if (!only || only === 'live') {
    const page = await gallery('state=live&seed=pins&speed=instant', 360, 640);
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
      if (await page.locator('[data-anchor=claim-pass]').count()) {
        if (!calls++) await verify(page, 'live call', 1);
        await page.waitForTimeout(430);
        await page.locator('[data-anchor=claim-pass]').tap();
      } else if (now.phase === 'turn' && now.mine) {
        if (discards === 0) {
          const drop = await page.evaluate(() => window.client.getSnapshot().table.discards.length);
          const r = await page.locator('[data-slot="0"]').boundingBox();
          await drag({ x: r.x + 60, y: 120 });
          check('a drag onto the card discards nothing', (await page.evaluate(() => window.client.getSnapshot().table.discards.length)) === drop);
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
      check('the menu opens the same card, and the game goes on', (await page.locator('.tbl-card .cv-pins .cv-pin').count()) === 2 && (await page.locator('dialog[open]').count()) === 0);
      await page.context().close();
    }
  }
  if (!only || only === 'lesson') {
    for (const [w, h] of [[360, 640], [844, 390]]) {
      const page = await open('/#/learn', w, h);
      await page.evaluate(() => localStorage.setItem('amj.tutorial.v1', JSON.stringify({ version: 1, done: ['tiles', 'card', 'goal', 'charleston'], resume: { lesson: 'turns', step: 0 } })));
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
