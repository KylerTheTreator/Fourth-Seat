import { createServer } from 'vite';
import { chromium } from 'playwright-core';
// args: out.png WxH query query ...
const [, , out, size, ...queries] = process.argv;
const [width, height] = size.split('x').map(Number);
const server = await createServer({ logLevel: 'error', server: { port: 5231, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const images = [];
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  for (const query of queries) {
    await page.goto(base + 'design/gallery.html?state=' + query, { timeout: 90000 });
    await page.waitForSelector('.tile, .ui-btn');
    if (query.includes('tapcard')) { await page.waitForTimeout(300); await page.locator('[data-anchor=card]').tap(); }
    await page.waitForTimeout(900);
    const bad = await page.evaluate(() => {
      const o = [];
      const de = document.documentElement;
      if (de.scrollWidth > innerWidth || de.scrollHeight > innerHeight) o.push('OVERFLOW ' + de.scrollWidth + 'x' + de.scrollHeight);
      for (const b of document.querySelectorAll('.tbl button, .tbl .tbl-say, .tbl .tbl-latest')) {
        const r = b.getBoundingClientRect();
        if (!r.width) continue;
        const n = (b.getAttribute('aria-label') ?? b.textContent).slice(0, 24);
        if (b.tagName === 'BUTTON' && !b.closest('.tbl-rack') && (r.height < 43.5 || r.width < 43.5)) o.push('small ' + n + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) o.push('off ' + n);
      }
      return [...new Set(o)];
    });
    if (bad.length) console.log(query, bad.join(' | '));
    images.push((await page.screenshot()).toString('base64'));
  }
  const cols = width > height ? 2 : Math.min(4, queries.length);
  const rows = Math.ceil(queries.length / cols);
  await page.setViewportSize({ width: cols * (width + 8), height: rows * (height + 8) });
  await page.setContent('<body style="margin:0;background:#f0f;display:grid;gap:8px;grid-template-columns:repeat(' + cols + ',max-content)">' + images.map((i) => '<img src="data:image/png;base64,' + i + '">').join(''));
  await page.screenshot({ path: out });
} finally { await browser.close(); await server.close(); }
process.exit(0);
