// Plays a game against bots, then goes over it: result screen -> review -> every move -> back, and from the stats.
//   node e2e/review.mjs          after `vite build`; pictures land in design/shots/review-*.png
import { failed, layoutProblems, withBrowser } from './harness.mjs';
import { playGame, settle, startSolo } from './player.mjs';

const picture = (page, name) => page.screenshot({ path: `design/shots/review-${name}.png` });
const THEMES = { light: {}, dark: { theme: 'dark' }, legible: { largeTiles: true } };

const findings = await withBrowser(async ({ newPage, url, report }) => {
  const page = await newPage('small');
  const check = async (label) => {
    for (const problem of await layoutProblems(page)) report(`[${label}] ${problem}`);
  };
  await startSolo(page, url);
  const { done } = await playGame(page, { report, label: 'review-game' });
  if (!done) return;
  await picture(page, 'result');
  await settle(page);
  await page.getByRole('button', { name: 'Review my game' }).click();
  const start = Date.now();
  await page.waitForSelector('.rev-accuracy', { timeout: 60_000 });
  console.log(`  analysis took ${Date.now() - start} ms, score ${await page.textContent('.rev-accuracy b')}, ${await page.textContent('.rev-counts')}`);
  await page.waitForTimeout(300);
  await check('review summary');
  await picture(page, 'summary');
  await page.screenshot({ path: 'design/shots/review-summary-full.png', fullPage: true });

  const step = (name) => page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Step through the game' }).click();
  await check('review first move');
  await picture(page, 'charleston');
  const total = Number((await page.textContent('h1')).match(/of (\d+)/)[1]);
  for (let i = 1; i < total; i++) {
    await step('Next');
    const words = await page.textContent('.rev-said');
    if (/undefined|NaN|null/.test(words)) report(`[review move ${i + 1}] ${words}`);
  }
  await check('review last move');
  await step('Done');
  await page.waitForSelector('.rev-accuracy');
  await page.locator('.rev-key button').last().click();
  await page.waitForTimeout(200);
  await check('review key moment');
  await picture(page, 'move');
  for (const [name, patch] of Object.entries(THEMES).slice(1)) {
    // The same settings the app reads at the start; set on the page here, so that the move stays on screen.
    await page.evaluate((p) => {
      document.documentElement.dataset.theme = p.theme ?? 'light';
      document.documentElement.dataset.legible = p.largeTiles ? 'on' : 'off';
    }, patch);
    await picture(page, `move-${name}`);
  }
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
    document.documentElement.dataset.legible = 'off';
  });
  await page.getByRole('button', { name: 'Back', exact: true }).first().click();
  await picture(page, 'summary-dark');
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
  await page.setViewportSize({ width: 740, height: 360 });
  await check('review summary sideways');
  await picture(page, 'summary-740x360');
  await page.locator('.rev-key button').last().click();
  await page.waitForTimeout(200);
  await check('review move sideways');
  await picture(page, 'move-740x360');
  await page.setViewportSize({ width: 360, height: 640 });

  // Back at the table the result is still there; after a reload the record is found again.
  await page.getByRole('button', { name: 'Back', exact: true }).first().click();
  const hash = await page.evaluate(() => location.hash);
  // A slow phone, and a card nobody has worked out yet: the screen must stay alive while the game is gone over.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    window.longest = 0;
    let last = 0;
    const tick = (now) => {
      if (document.querySelector('.rev-progress') && last) window.longest = Math.max(window.longest, now - last);
      last = document.querySelector('.rev-progress') ? now : 0;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const again = Date.now();
  await page.reload();
  await page.waitForSelector('.rev-progress', { timeout: 20_000 });
  await picture(page, 'working');
  await page.waitForSelector('.rev-accuracy', { timeout: 60_000 });
  const longest = Math.round(await page.evaluate(() => window.longest));
  console.log(`  four times slower: ${Date.now() - again} ms with the reload, longest pause ${longest} ms`);
  console.log(`  stored: ${await page.evaluate(() => localStorage.getItem('amj.replays.v1').length)} characters for one game and its card`);
  if (longest > 700) report(`[review] the screen stood still for ${longest} ms`);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.waitForSelector('.tbl-results', { timeout: 10_000 }).catch(() => report('[review] Back did not lead to the result'));
  await page.goto(`${url}#/stats`);
  await page.waitForSelector('text=Review a game');
  await page.waitForTimeout(300);
  await picture(page, 'stats');
  await page.locator('.ui-row', { hasText: 'With' }).first().click();
  await page.waitForSelector('.rev-accuracy', { timeout: 60_000 });
  if ((await page.evaluate(() => location.hash)) !== hash) report('[review] the stats lead to another game');

  // Two people at one phone: each can have their own review. The record is the same but for who sat there.
  await page.evaluate(() => {
    const shelf = JSON.parse(localStorage.getItem('amj.replays.v1'));
    shelf.games[0].players[1] = { kind: 'human', name: 'Rose' };
    localStorage.setItem('amj.replays.v1', JSON.stringify(shelf));
  });
  await page.reload();
  await page.waitForSelector('.rev-accuracy', { timeout: 60_000 });
  await page.locator('.rev .ui-seg label', { hasText: 'Rose' }).click();
  await page.waitForSelector('.rev-accuracy', { timeout: 60_000 });
  await page.waitForTimeout(200);
  await check('review of the second player');
  await picture(page, 'two-players');
});
console.log(findings.length ? findings.join('\n') : 'Review: no findings.');
process.exitCode = failed(findings) ? 1 : 0;
