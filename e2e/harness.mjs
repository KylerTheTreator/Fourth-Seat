// Shared set-up for the browser tests: preview server, headless Edge, screenshots and layout checks.
//
// BROWSER_LOCK=<dir> [BROWSER_LOCK2=<dir>]  hold one of these folders as a lock while a browser is open (for machines
// that can only afford one or two at once).
import { mkdirSync, rmdirSync, statSync } from 'node:fs';
import { freemem } from 'node:os';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

export const SHOTS = 'design/shots/e2e';
export const VIEWPORTS = { small: { width: 360, height: 640 }, tall: { width: 390, height: 844 } };
/** A run is cut off here, so that a shared browser is never held for long. */
const RUN_LIMIT_MS = 480_000;
const MIN_FREE_MB = 700;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Wait until one of the slots is free, take it and say which. */
async function takeLock(slots) {
  for (;;) {
    for (const dir of slots) {
      try {
        mkdirSync(dir);
        return dir;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        // Older than any run may last: its holder crashed.
        try {
          if (Date.now() - statSync(dir).mtimeMs > 8 * 60_000) rmdirSync(dir);
        } catch {
          /* someone else got there first */
        }
      }
    }
    await sleep(20_000);
  }
}

async function previewServer(report, outDir) {
  const server = await preview({ logLevel: 'silent', build: { outDir }, preview: { port: 4317 } });
  return { url: server.resolvedUrls.local[0], close: () => server.close() };
}

/**
 * Run `scenario({ newPage, url, report })` with one browser and one server, and close both whatever happens.
 * `report` collects findings; page errors and console errors land there by themselves.
 * `launch` goes to the browser; `outDir` is the build to serve.
 * `serve` replaces the preview server: it gets `report` and returns `{ url, close }`.
 */
export async function withBrowser(scenario, { serve = previewServer, launch = {}, outDir = 'dist' } = {}) {
  const slots = [process.env.BROWSER_LOCK, process.env.BROWSER_LOCK2].filter(Boolean);
  const lock = slots.length ? await takeLock(slots) : null;
  let server;
  let browser;
  let timer;
  const findings = [];
  const report = (text) => {
    if (findings.includes(text)) return;
    findings.push(text);
    console.log(`  ! ${text}`);
  };
  try {
    const free = Math.round(freemem() / 1048576);
    if (lock && free < MIN_FREE_MB) throw new Error(`Only ${free} MB free; not starting a browser.`);
    mkdirSync(SHOTS, { recursive: true });
    server = await serve(report, outDir);
    const { url } = server;
    browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true, ...launch });
    const newPage = async (size = 'small', options = {}) => {
      const context = await browser.newContext({
        viewport: VIEWPORTS[size],
        hasTouch: true,
        isMobile: true,
        ...options,
      });
      context.setDefaultTimeout(5000);
      const page = await context.newPage();
      page.on('pageerror', (error) => report(`page error: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') report(`console error: ${message.text().slice(0, 200)}`);
      });
      return page;
    };
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Run limit reached.')), RUN_LIMIT_MS);
    });
    await Promise.race([scenario({ newPage, url, report }), limit]);
  } catch (error) {
    report(`run failed: ${error.message.split('\n').slice(0, 6).join(' | ')}`);
  } finally {
    clearTimeout(timer);
    await browser?.close().catch(() => {});
    await server?.close().catch(() => {});
    if (lock) rmdirSync(lock);
  }
  return findings;
}

/** Layout notes are for a person to judge; anything else (a crash, a stuck table, a failed check) fails the run. */
export const failed = (findings) => findings.some((f) => !/\] (covered|off-screen|page scrolls)/.test(f));

/** JPEG, to keep the committed pictures small. */
export const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 65 });

/**
 * Layout problems on the current screen: sideways scrolling, and controls that are off-screen or covered. Controls
 * inside something that scrolls are left alone.
 */
export async function layoutProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    if (document.documentElement.scrollWidth > width + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth}px)`);
    const scrolls = (element) => {
      for (let at = element.parentElement; at; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (/(auto|scroll)/.test(style.overflowY + style.overflowX) && (at.scrollHeight > at.clientHeight + 1 || at.scrollWidth > at.clientWidth + 1)) return true;
      }
      return document.documentElement.scrollHeight > height + 1;
    };
    const dialog = document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]');
    for (const element of (dialog ?? document).querySelectorAll('button, a[href], input, select, summary')) {
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height || element.disabled) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.pointerEvents === 'none' || Number(style.opacity) === 0) continue;
      if (scrolls(element)) continue;
      const name = (element.getAttribute('aria-label') ?? element.textContent ?? element.tagName).trim().slice(0, 30);
      if (box.right > width + 1 || box.bottom > height + 1 || box.left < -1 || box.top < -1) {
        out.push(`off-screen: "${name}" at ${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}x${Math.round(box.height)}`);
        continue;
      }
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      // A passing toast or called group, or the shade behind a prompt that must be answered first, covers things on purpose.
      if (top?.closest('.ui-toast, .tbl-called, .tbl-scrim')) continue;
      if (top && !element.contains(top) && !top.contains(element) && !top.closest('label')?.contains(element)) {
        out.push(`covered: "${name}" by .${String(top.className?.baseVal ?? top.className).split(' ')[0] || top.tagName}`);
      }
    }
    return out;
  });
}
