// The popup for a called group: over everything, in nobody's way, gone by itself.  node design/called-check.mjs <dev-server-url>
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://localhost:5188';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let bad = 0;
const check = (name, ok, extra = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
};
/** Another player shows `n` tiles, two of them jokers. */
const call = (page, { n = 4, fixture, own = false } = {}) =>
  page.evaluate(async ({ n, fixture, own }) => {
    const { FIXTURES } = await import('/src/ui/dev/fixtures.ts');
    const { idsOfKind } = await import('/src/core/index.ts');
    const snapshot = fixture ? { ...FIXTURES[fixture](), card: window.client.getSnapshot().card } : window.client.getSnapshot();
    const me = snapshot.view?.seat ?? 0;
    const tiles = [idsOfKind('J')[0], ...idsOfKind(n > 5 ? 'F' : '6D').slice(0, n - 2), idsOfKind('J')[1]];
    const exposure = { id: 99, kind: n > 5 ? 'F' : '6D', tiles, claimed: tiles[1], from: me };
    window.client.push(snapshot, [{ seq: (window.seq = (window.seq ?? 900) + 1), type: 'exposed', seat: own ? me : (me + 1) % 4, exposure }]);
  }, { n, fixture, own });
/** Every corner and the middle of the popup must be on the screen with nothing over it (an inert one has no hits to test). */
const look = (page) =>
  page.evaluate(() => {
    const popup = document.querySelector('.tbl-called');
    if (!popup) return null;
    const b = popup.getBoundingClientRect();
    const spots = [[b.left + 20, b.top + 20], [b.right - 20, b.top + 20], [b.left + 20, b.bottom - 20], [b.right - 20, b.bottom - 20], [b.left + b.width / 2, b.top + b.height / 2]];
    const hides = (q) => [...document.querySelectorAll(q)].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
    }).length;
    return {
      inside: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && popup.scrollWidth <= popup.clientWidth + 1,
      onTop: spots.every(([x, y]) => popup.contains(document.elementFromPoint(x, y))),
      topLayer: popup.matches(':popover-open'), tiles: popup.querySelectorAll('.tile').length,
      hides: { buttons: hides('.tbl-acts button'), rack: hides('.tbl-rack .tile'), latest: hides('.tbl-latest .tile') },
      size: `${Math.round(b.width)}x${Math.round(b.height)}`, text: popup.innerText.replace(/\n+/g, ' / '),
    };
  });
try {
  for (const [w, h] of [[360, 640], [390, 844], [844, 390], [640, 360], [1280, 800]]) {
    const size = `${w}x${h}`;
    const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, deviceScaleFactor: 2 });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    page.on('pageerror', (e) => check('no page error', false, e.message));
    await page.goto(`${base}/design/gallery.html?state=wait`, { timeout: 90000 });
    await page.locator('.tbl-rack').waitFor();
    const verify = async (name, modal = false) => {
      await page.waitForTimeout(450);
      const seen = await look(page);
      check(`${size} ${name}`, !!seen && seen.inside && seen.topLayer && (modal || seen.onTop) && !seen.hides.buttons && !seen.hides.rack, JSON.stringify(seen));
      await page.screenshot({ path: `design/shots/called-${name.replace(/ /g, '-')}-${size}.png` });
    };
    await call(page);
    await verify('table');
    await page.locator('.tbl-called').tap();
    check(`${size} a tap puts it away`, (await page.locator('.tbl-called').count()) === 0);
    await call(page, { n: 6 });
    await verify('sextet');
    await page.locator('[data-anchor="card"]').tap();
    await verify('card open');
    await call(page, { n: 3 });
    await verify('pung over card');
    await page.waitForTimeout(4000);
    check(`${size} it goes by itself, the card stays`, (await page.locator('.tbl-called').count()) === 0 && (await page.locator('.tbl-card').count()) === 1);
    await page.locator('[data-anchor="swap"]').tap();
    await page.locator('dialog[open]').waitFor();
    await call(page);
    await verify('over a sheet', true);
    await call(page, { fixture: 'handoff' });
    await page.waitForTimeout(200);
    check(`${size} not on a handoff screen`, (await page.locator('.tbl-called').count()) === 0);
    await call(page, { fixture: 'turn', own: true });
    await page.waitForTimeout(200);
    check(`${size} not for the player's own call`, (await page.locator('.tbl-called').count()) === 0);
    await context.close();
  }
} catch (error) {
  check('the run', false, error.message);
} finally {
  await browser.close();
}
process.exit(bad ? 1 : 0);
