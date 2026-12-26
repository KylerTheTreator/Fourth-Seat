// The built site served the way GitHub Pages serves a project site: under /<repository>/, nothing outside it. Checks
// the service worker's scope, the manifest and icons, and that the app reloads and plays with the server gone.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { failed, shot, withBrowser } from './harness.mjs';
import { playGame, startSolo } from './player.mjs';

const BASE = '/fourth-seat/';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

let stop = async () => {};

async function pagesServer(report) {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://x').pathname;
    try {
      if (!path.startsWith(BASE)) throw new Error('outside the site');
      const file = normalize(path.slice(BASE.length) || 'index.html');
      if (file.startsWith('..')) throw new Error('outside the site');
      const body = await readFile(join('dist', file));
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' });
      response.end(body);
    } catch {
      report(`[subpath] 404: ${path}`);
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(4318, '127.0.0.1', resolve));
  stop = async () => {
    if (!server.listening) return;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  return { url: `http://localhost:4318${BASE}`, close: () => stop() };
}

const findings = await withBrowser(
  async ({ newPage, url, report }) => {
    const expect = (ok, problem) => ok || report(`[subpath] ${problem}`);
    const page = await newPage('small');
    await page.goto(url);
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(scope === url, `service worker scope is ${scope}`);
    await page.reload();
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the page is not controlled after a reload');
    const missing = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]').href;
      const manifest = await (await fetch(link)).json();
      const wanted = [manifest.start_url, ...manifest.icons.map((i) => i.src)].map((src) => new URL(src, link).href);
      const out = [];
      for (const href of wanted) if (!(await fetch(href)).ok) out.push(href);
      return out;
    });
    expect(missing.length === 0, `manifest points at missing files: ${missing}`);

    // Really offline: no server, and the browser says so.
    await stop();
    await page.context().setOffline(true);
    await page.reload();
    await page.getByRole('link', { name: /Play vs Bots/ }).waitFor();
    await shot(page, 'subpath-offline-home');
    for (const [hash, selector] of [['#/cards', '.cards-slab'], ['#/learn', 'a.tut-item'], ['#/rules', 'h1'], ['#/online', 'h1']]) {
      await page.goto(url + hash);
      await page.reload();
      await page.locator(selector).first().waitFor();
    }
    await startSolo(page, url);
    const game = await playGame(page, { report, label: 'subpath', stopWhen: (_state, moves) => moves >= 5 });
    expect(game.stopped || game.done, 'could not play offline');
    console.log(`  subpath: scope ${scope}; offline screens and ${game.moves} moves`);
  },
  { serve: pagesServer },
);
console.log(findings.length ? `${findings.length} findings` : 'clean');
process.exit(failed(findings) ? 1 : 0);
