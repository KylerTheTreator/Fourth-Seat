// Pinned hands on the in-game card: checks and screenshots.  node design/pins-check.mjs <dev-server-url>
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://localhost:5188';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let bad = 0;
const check = (name, ok, extra = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
};
const open = async (query, width = 360, height = 640, hash) => {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  page.on('pageerror', (e) => check('no page error', false, e.message));
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && check('no console error', false, m.text().slice(0, 300)));
  await page.goto(hash ?? `${base}/design/gallery.html?state=live&seed=pins&${query}`, { timeout: 90000 });
  return page;
};
const card = async (page) => {
  await page.locator('[data-anchor="card"], .tbl-tool:has-text("Card")').first().click();
  await page.locator('.cv-card').waitFor();
  await page.waitForTimeout(500);
};
/** On a short screen the hint controls are folded away. */
const unfold = (page) => page.getByRole('button', { name: 'Hints for the card' }).tap();
const shut = (page) => page.getByRole('button', { name: 'Close the card' }).click();
const shot = (page, name) => page.screenshot({ path: `design/shots/pins-${name}.png` });
const inCard = (page, n) => page.locator('.cv-section .cv-pin').nth(n);
const pinned = (page) => page.locator('.cv-pins .cv-pin').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
const sideways = (page) => page.evaluate(() => {
  const body = document.querySelector('.ui-sheet-body');
  return body.scrollWidth > body.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1;
});
try {
  if (!process.argv[3] || process.argv[3] === 'gallery') {
    const page = await open('');
    await card(page);
    check('tip shown', await page.locator('.tbl-card-tip').isVisible());
    check('no marks without hints', (await page.locator('.cv-dead, .cv-away').count()) === 0);
    await shot(page, 'tip-360x640');
    const size = await inCard(page, 0).boundingBox();
    check('pin is 44 px', size.width >= 44 && size.height >= 44, `${size.width}x${size.height}`);
    for (const n of [9, 21, 4]) {
      await inCard(page, n).scrollIntoViewIfNeeded();
      const before = (await inCard(page, n).boundingBox()).y;
      await inCard(page, n).tap();
      await page.waitForTimeout(200);
      const after = (await inCard(page, n).boundingBox()).y;
      check(`card stays put when hand ${n} is pinned`, Math.abs(after - before) < 1.5, `${before} -> ${after}`);
    }
    await shot(page, 'marked-in-section-360x640');
    const order = await pinned(page);
    check('three pinned', order.length === 3, order.join(' | '));
    await shut(page);
    await card(page);
    check('same pins after closing the sheet', (await pinned(page)).join() === order.join());
    check('tip gone', (await page.locator('.tbl-card-tip').count()) === 0);
    await shot(page, '360x640');
    check('no sideways scroll', !(await sideways(page)));
    await page.locator('.cv-chip').nth(2).tap();
    check('pinned hands stay with a section filter on', (await pinned(page)).join() === order.join() && (await page.locator('.cv-section').count()) === 1);
    await shot(page, 'filter-360x640');
    await page.locator('.cv-chip').first().tap();
    await page.locator('.cv-pins .cv-hand').first().tap();
    check('only the tapped copy opens', (await page.locator('.cv-detail').count()) === 1);
    await shot(page, 'open-hand-360x640');
    await page.locator('.cv-pins .cv-hand').first().tap();
    await page.getByRole('button', { name: 'Unpin all' }).tap();
    check('unpin all', (await pinned(page)).length === 0);
    await page.waitForTimeout(100);
    await shot(page, 'unpinned-360x640');
    await page.getByRole('button', { name: 'Undo' }).tap();
    check('undo', (await pinned(page)).join() === order.join());
    // Hints
    await unfold(page);
    await page.getByRole('button', { name: 'Pin the closest' }).tap();
    await page.getByRole('button', { name: 'Cancel' }).tap();
    check('cancel pins nothing', (await pinned(page)).length === 3);
    await page.locator('.tbl-card-hints .ui-switch').tap();
    await page.getByRole('button', { name: 'Cancel' }).tap();
    check('cancel shows no marks', (await page.locator('.cv-away').count()) === 0);
    await page.getByRole('button', { name: 'Unpin all' }).tap();
    await page.getByRole('button', { name: 'Pin the closest' }).tap();
    await page.getByRole('button', { name: 'Turn on' }).tap();
    await page.locator('.cv-pins').waitFor();
    const n = (await pinned(page)).length;
    check('three to five closest pinned', n >= 3 && n <= 5, String(n));
    check('still no marks', (await page.locator('.cv-away').count()) === 0);
    await page.waitForTimeout(100);
    await shot(page, 'closest-360x640');
    await page.locator('.tbl-card-hints .ui-switch').tap();
    check('marks shown', (await page.locator('.cv-away').count()) > 20);
    await shot(page, 'closest-marks-360x640');
    await page.locator('.tbl-card-hints .ui-switch').tap();
    check('marks off again', (await page.locator('.cv-away').count()) === 0);
    await page.context().close();
    for (const [query, name, w, h] of [['theme=dark', 'dark-360x640', 360, 640], ['legible', 'legible-360x640', 360, 640], ['', 'landscape-640x360', 640, 360], ['theme=dark&hints&legible', 'dark-legible-marks-360x640', 360, 640]]) {
      const p = await open(query, w, h);
      await card(p);
      for (const i of [9, 21, 4]) await inCard(p, i).tap();
      await p.locator('.ui-sheet-body').evaluate((b) => b.scrollTo(0, 0));
      await p.waitForTimeout(150);
      check(`${name}: no sideways scroll`, !(await sideways(p)));
      await shot(p, name);
      await p.context().close();
    }
    // Pass-and-play: nobody sees another player's pins.
    const two = await open('people=2');
    const ready = async () => {
      await two.waitForTimeout(500);
      await two.locator('.tbl-handoff .ui-btn').first().tap();
      await two.waitForTimeout(500);
    };
    const pass = async () => {
      for (const i of [0, 2, 4]) await two.locator('.tbl-slot button:not(.is-dim)').nth(i).tap();
      await two.waitForTimeout(450);
      await two.locator('[data-anchor=pass]').tap();
      await two.locator('.tbl-handoff').waitFor();
    };
    const who = () => two.evaluate(() => window.client.getSnapshot().viewer);
    await ready();
    const first = await who();
    await card(two);
    await inCard(two, 2).tap();
    await shut(two);
    await pass();
    await ready();
    await card(two);
    check('the other player has no pins', (await who()) !== first && (await pinned(two)).length === 0);
    await inCard(two, 7).tap();
    await shut(two);
    await pass();
    await ready();
    await card(two);
    check('each player has their own', (await pinned(two)).length === 1, `viewer ${await who()}: ${await pinned(two)}`);
  }
  if (!process.argv[3] || process.argv[3] === 'app') {
    // The real app: reload, resume, next deal.
    const page = await open('', 360, 640, `${base}/#/new`);
    await page.getByRole('button', { name: /^(Deal|Start)/ }).first().click();
    await page.locator('[data-anchor="rack"]').waitFor();
    await card(page);
    await inCard(page, 3).tap();
    await inCard(page, 12).tap();
    const pins = (await pinned(page)).join();
    await page.waitForTimeout(600);
    await page.reload();
    await page.locator('[data-anchor="rack"]').waitFor();
    await card(page);
    check('pins survive a reload', pins.length > 0 && (await pinned(page)).join() === pins, pins);
    // The app's own question, asked once per game; the answer outlives a reload.
    await unfold(page);
    const marks = page.locator('.tbl-card-hints .ui-switch');
    await marks.tap();
    await shot(page, 'app-question-360x640');
    await page.getByRole('button', { name: 'Turn on hints' }).tap();
    await page.locator('.cv-away').first().waitFor();
    await page.getByRole('button', { name: 'Pin the closest' }).tap();
    await page.waitForTimeout(300);
    const more = await pinned(page);
    check('closest pinned after the player\'s own, without a second question', more.length > 2 && more.join().startsWith(pins) && (await page.locator('dialog[open]').count()) === 0, String(more.length));
    await page.waitForTimeout(600);
    await page.reload();
    await page.locator('[data-anchor="rack"]').waitFor();
    await card(page);
    check('pins and marks after a reload', (await pinned(page)).join() === more.join() && (await page.locator('.cv-away').count()) > 20);
    await page.goto(`${base}/#/new`);
    await page.getByRole('button', { name: /^(Deal|Start)/ }).first().click();
    const yes = page.locator('dialog[open]').getByRole('button').last();
    await yes.click({ timeout: 2000 }).catch(() => {});
    await page.locator('[data-anchor="rack"]').waitFor();
    await card(page);
    check('a new game starts without pins or marks', (await pinned(page)).length === 0 && (await page.locator('.cv-away').count()) === 0);
  }
} catch (error) {
  check('run', false, error.message.split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
}
process.exit(bad ? 1 : 0);
