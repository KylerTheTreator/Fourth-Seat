// Screenshots of the gallery:  node design/shots.mjs <base-url> <out-dir> <WxH[@scale]> <query> [query...]
// Needs playwright-core (not a dependency of the app): set PLAYWRIGHT_CORE to its folder. Uses installed Edge.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const [, , base, out, size, ...queries] = process.argv;
const [wh, scale = '1'] = size.split('@');
const [width, height] = wh.split('x').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const query of queries) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(scale), hasTouch: true });
    page.setDefaultNavigationTimeout(90000);
    page.on('pageerror', (e) => console.log('ERROR', query, e.message));
    page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', query, m.text()));
    await page.goto(`${base}/design/gallery.html?state=${query}`);
    await page.waitForSelector('.tile, .ui-btn');
    await page.waitForTimeout(700);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .map((b) => [b.getAttribute('aria-label') ?? b.textContent, b.getBoundingClientRect()])
        .filter(([, r]) => r.width > 0 && (r.width < 43.5 || r.height < 43.5))
        .map(([name, r]) => `${name.slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`),
    );
    const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    const file = path.join(out, `${query.replace(/\W+/g, '-')}-${width}x${height}.png`);
    await page.screenshot({ path: file });
    if (scroll[0] > width || scroll[1] > height) console.log('OVERFLOW', query, scroll.join('x'));
    if (small.length) console.log('SMALL', query, [...new Set(small)].join(' | '));
    await page.close();
  }
} finally {
  await browser.close();
}
