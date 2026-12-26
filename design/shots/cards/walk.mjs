// Walks the card screens in headless Edge and takes screenshots.
//   PLAYWRIGHT_CORE=<folder> node design/shots/cards/walk.mjs <base-url> <out-dir> <WxH> [dark] [legible] [only=a,b]
// Prints page errors, sideways overflow and touch targets under 44 px.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const [, , base, out, size, ...flags] = process.argv;
const [width, height] = size.split('x').map(Number);
const only = flags.find((f) => f.startsWith('only='))?.slice(5).split(',');
const settings = { theme: flags.includes('dark') ? 'dark' : 'light', largeTiles: flags.includes('legible') };
const suffix = [size, ...flags.filter((f) => !f.startsWith('only='))].join('-');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
page.setDefaultTimeout(8000);
page.on('pageerror', (e) => console.log('ERROR', e.message));
page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
await page.addInitScript((s) => {
  if (!localStorage.getItem('amj.settings.v1')) localStorage.setItem('amj.settings.v1', JSON.stringify(s));
}, settings);

const shot = async (name) => {
  await page.waitForTimeout(380);
  const found = await page.evaluate(() => {
    const top = document.querySelector('dialog[open]') ?? document;
    const small = [...top.querySelectorAll('button, select, a, input:not([type=checkbox]):not([type=radio]):not([hidden])')]
      .map((b) => [b.getAttribute('aria-label') ?? b.textContent, b.getBoundingClientRect(), b])
      .filter(([, r]) => r.width > 0 && (r.width < 43.5 || r.height < 43.5))
      .map(([n, r]) => `${n.slice(0, 24)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    const cut = [...document.querySelectorAll('.cards-key, .ui-btn, .cards-xc, .cards-chip')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent);
    return { small: [...new Set(small)], cut, wide: document.documentElement.scrollWidth, tall: document.documentElement.scrollHeight };
  });
  const notes = [];
  if (found.wide > width) notes.push(`OVERFLOW ${found.wide}`);
  if (found.cut.length) notes.push(`CUT ${found.cut.join('|')}`);
  if (found.small.length) notes.push(`SMALL ${found.small.slice(0, 12).join(' | ')}`);
  console.log(name, `tall=${found.tall}`, notes.join('  '));
  if (!only || only.includes(name)) await page.screenshot({ path: path.join(out, `${name}-${suffix}.png`) });
};
const tap = (name, exact = true) => page.getByRole('button', { name, exact }).first().click();
const keys = async (...names) => {
  for (const name of names) await tap(name);
};
/** From storage, which is written a moment after the last change. */
const handCount = async () => {
  await page.waitForTimeout(700);
  return page.evaluate(() => JSON.parse(localStorage.getItem('amj.cards.v1')).cards.map((c) => `${c.name}: ${c.hands.length}`).join(', '));
};
const check = (what, ok) => console.log(ok ? '  ok  ' : '  FAIL', what);

try {
  await page.goto(`${base}/#/cards`);
  await page.waitForSelector('.cards-slab');
  await shot('01-library');
  await tap('Practice Card', false);
  await shot('02-library-menu');
  await tap('Look at the card', false);
  await page.locator('.cv-hand').nth(1).click();
  await shot('03-card-sheet');
  await tap('Close');
  await tap('Practice Card', false);
  await tap('Make a copy to edit', false);
  await page.waitForSelector('.cards-section');
  await shot('04-editor');

  // Edit a hand
  await page.locator('.cards-section .cv-hand').nth(1).click();
  await shot('05-hand');
  await page.locator('.cards-group').nth(1).click();
  await tap('5');
  await shot('06-hand-group');
  await tap('Third suit');
  await tap('Done');
  await page.goBack();
  await page.waitForSelector('.cards-section');
  check('phone Back returns to the list', (await page.url()).includes('/cards/edit/'));
  await shot('07-editor-after-back');

  // Add a section and hands with the keys
  await tap('Add section');
  await page.getByLabel('Name on the card').fill('Consecutive Run 2');
  await shot('08-section');
  await tap('Close');
  await page.locator('.cards-section').last().getByRole('button', { name: 'Add hand' }).click();
  await shot('09-hand-new');
  await keys('2 Pair', 'Flower', '4 Kong', '1', '2', '3');
  await shot('10-hand-built');
  await tap('New hand');
  await shot('11-hand-next');
  await tap('Copy the hand above');
  await tap('Type it instead');
  await page.getByLabel('Hand as text').fill('NEWS DDDD DDDDb');
  await shot('12-hand-typing-short');
  await page.getByLabel('Hand as text').fill('NEWS DDDDQ');
  await shot('13-hand-typing-bad');
  await page.getByLabel('Hand as text').fill('NEWS DDDDD DDDDDb C 45');
  await page.keyboard.press('Enter');
  await page.getByLabel('Hand as text').fill('FF 222b 444 666c 8b X 30');
  await tap('Use the tile keys');
  await tap('More for this hand');
  await shot('14-hand-menu');
  await tap('Close');
  await tap('Back');
  await page.waitForSelector('.cards-section');
  await shot('15-editor-errors');
  console.log('  hands', await handCount());

  // Text
  await tap('Card menu');
  await shot('16-card-menu');
  await tap('Edit as text', false);
  const box = page.getByLabel('Card text');
  await box.fill((await box.inputValue()).replace('# 2468\n', '# 2468\nFF 2222 44 6666 88 X 25\nFF 2222 44Q X 25\n'));
  await shot('17-text');
  await tap('How to type');
  await shot('18-help');
  await page.locator('.cards-help').getByRole('button', { name: 'Close' }).click();
  await tap('Save without', false);
  await shot('19-text-saved');
  console.log('  hands', await handCount());
  await tap('Undo');
  console.log('  after undo', await handCount());

  // Default, share, open the link, import
  await tap('Back');
  await page.waitForSelector('.cards-slab');
  check('Back leaves the editor for the library', page.url().endsWith('#/cards'));
  await tap('Practice Card copy', false);
  await tap('Use in new games', false);
  await shot('20-library-default');
  await tap('Practice Card copy', false);
  await tap('Share', false);
  await tap('Copy link', false);
  await shot('21-share');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  console.log('  link length', link.length);
  await tap('Copy as text', false);
  await page.waitForTimeout(100);
  const cardText = await page.evaluate(() => navigator.clipboard.readText());
  await tap('Close');
  await page.goto(`${base}/design/none`);
  await page.goto(link);
  await page.waitForSelector('.cv-card');
  await shot('22-import-link');
  await tap('Add to my cards');
  await page.waitForSelector('.cards-slab');
  await shot('23-library-imported');
  await tap('Import');
  await shot('24-import');
  await page.locator('textarea').fill('hello there');
  await tap('Check card');
  await shot('25-import-bad');
  await page.locator('textarea').fill(`${cardText}\n# Extra\nFF 22Q X 25`);
  await tap('Check card');
  await shot('26-import-text');
  await tap('Add to my cards');
  console.log('  hands', await handCount());

  // A new card from nothing
  await tap('Type in a card');
  await page.waitForSelector('.cards-section');
  await shot('27-new-card');
  await tap('Add hand to', false);
  await shot('28-first-hand');
  await tap('Go to 2468', false);
  check('next section opens', await page.getByRole('heading', { name: 'Hand 1 · 2468' }).isVisible());
  await keys('4 Kong', 'Flower', '2 Pair', '2', '4', '6', '8', 'Second suit', 'Dragon of this suit');
  await shot('29-first-hand-done');
  await tap('New hand');
  await tap('Copy the hand above');
  await tap('Concealed', false).catch(() => {});
  await tap('More points');
  await tap('New hand');
  await page.reload();
  await page.waitForSelector('.cards-screen');
  check('reload comes back to the open hand', await page.getByRole('heading', { name: 'Hand 3 · 2468' }).isVisible());
  await page.goBack();
  await page.waitForSelector('.cards-section');
  check('empty hand is dropped', (await handCount()).endsWith(': 2'));
  await tap('Edit section 2468');
  await tap('Change the order of its hands', false);
  await shot('30-arrange');
  await tap('Move hand 1 down');
  await tap('Done');
  await page.locator('.cards-section .cv-hand').first().click();
  await tap('More for this hand');
  await tap('Delete hand');
  await page.waitForSelector('.cards-section');
  await shot('31-deleted');
  check('delete', (await handCount()).endsWith(': 1'));
  await page.locator('.cards-toast-action').click();
  check('undo delete', (await handCount()).endsWith(': 2'));

  // Speed on a slow phone: a key press in a 57-hand card
  await tap('Back');
  await tap('Practice Card copy', false);
  await tap('Edit hands');
  await page.locator('.cards-section .cv-hand').nth(1).click();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const ms = await page.evaluate(async () => {
    const key = [...document.querySelectorAll('.cards-key')].find((b) => b.textContent === 'F');
    const times = [];
    for (let i = 0; i < 8; i++) {
      const t = performance.now();
      key.click();
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      times.push(Math.round(performance.now() - t));
    }
    return times;
  });
  console.log('  ms per key press at 4x slowdown', ms.join(' '));
} catch (error) {
  console.log('STOPPED', error.message.split('\n').slice(0, 3).join(' '));
  await page.screenshot({ path: path.join(out, `stopped-${suffix}.png`) });
} finally {
  await browser.close();
}
