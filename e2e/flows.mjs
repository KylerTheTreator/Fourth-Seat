// Everything around a game, at 360x640: themes and settings, resume after a reload, a damaged save, pass-and-play,
// the card library and a shared link, the other screens, and playing with no connection.
// `node e2e/flows.mjs [name...]` runs only the named parts.
import { failed, layoutProblems, shot, withBrowser } from './harness.mjs';
import { playGame, startSolo } from './player.mjs';

const SAVE_KEY = 'amj.game.v1';
const only = process.argv.slice(2);

const flows = {
  async settings({ page, url, check, expect }) {
    await page.goto(`${url}#/settings`);
    await page.locator('.app-seg label', { hasText: 'Dark' }).click();
    await check('dark-settings');
    await page.getByRole('switch', { name: /Large tiles/ }).click();
    await page.getByRole('switch', { name: /Corner labels/ }).click();
    await page.goto(url);
    await check('dark-home');
    await page.reload();
    expect((await page.getAttribute('html', 'data-theme')) === 'dark', 'the theme is not kept after a reload');
    await startSolo(page, url);
    await check('dark-large-table');
  },

  async resume({ page, url, check, expect, report }) {
    await startSolo(page, url);
    await playGame(page, { report, label: 'resume', stopWhen: (_state, moves) => moves >= 7 });
    const rack = () => page.$$eval('[data-anchor="rack"] [data-tile-id]', (tiles) => tiles.map((t) => t.dataset.tileId).sort().join());
    await page.waitForTimeout(500);
    const before = await rack();
    await page.goto(url);
    await page.reload();
    await check('resume-home');
    await page.getByRole('button', { name: /Resume your game/ }).click();
    await page.waitForSelector('[data-anchor="rack"]');
    await page.waitForTimeout(500);
    expect((await rack()) === before, 'the rack changed across a reload');
    await page.reload();
    await page.waitForTimeout(700);
    await check('resume-reload-on-table');
  },

  async damaged({ page, url, check, expect }) {
    await page.goto(url);
    await page.evaluate((key) => localStorage.setItem(key, '{"version":1,"game":{'), SAVE_KEY);
    await page.reload();
    await check('damaged-save');
    expect((await page.getByRole('button', { name: /Resume your game/ }).count()) === 0, 'a damaged save is offered');
    await page.goto(`${url}#/table`);
    await page.waitForTimeout(400);
    await check('table-without-a-game');
  },

  async party({ page, url, check, report }) {
    await page.goto(`${url}#/new/party`);
    await page.getByLabel('Player 1 name').fill('Ada');
    await page.getByLabel('Player 2 name').fill('Bea');
    await page.locator('.app-seg label', { hasText: 'Instant' }).click();
    await check('party-setup');
    await page.getByRole('button', { name: 'Deal the tiles' }).click();
    const game = await playGame(page, { report, label: 'party', maxMoves: 400 });
    console.log(`  party: finished=${game.done} moves=${game.moves} states=${[...game.seen]}`);
  },

  async cards({ page, url, check, expect }) {
    await page.goto(`${url}#/cards`);
    await check('cards');
    await page.locator('.cards-item-main').first().click();
    await check('cards-open');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.waitForTimeout(300);
    await check('card-view');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.getByRole('button', { name: 'Copy link' }).waitFor();
    await page.waitForTimeout(500);
    await check('card-share');
    const link = await page.evaluate(
      () => [...document.querySelectorAll('textarea, input')].map((e) => e.value).find((v) => v.includes('#/import/')) ?? '',
    );
    await page.goto(`${url}#/cards`);
    await page.reload();
    await page.locator('.cards-item-main').first().click();
    await page.getByRole('button', { name: 'Copy & edit' }).click();
    await page.waitForTimeout(500);
    await check('card-editor');
    await page.goto(`${url}#/cards/edit/new`);
    await page.waitForTimeout(500);
    await check('card-new');
    expect(!!link, 'no share link found in the share dialog');
    if (!link) return;
    await page.goto(link);
    await page.waitForTimeout(800);
    await check('card-import');
  },

  async screens({ page, url, check }) {
    for (const [name, hash] of [['rules', '#/rules'], ['stats', '#/stats'], ['new-game', '#/new'], ['lessons', '#/learn'], ['online', '#/online']]) {
      await page.goto(url + hash);
      await page.waitForTimeout(700);
      await check(name);
    }
    await page.goto(`${url}#/learn`);
    await page.locator('a.tut-item').first().click();
    await page.waitForTimeout(800);
    await check('lesson');
  },

  async offline({ page, url, check, report }) {
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForTimeout(1000);
    await page.context().setOffline(true);
    await page.reload();
    await check('offline-home');
    for (const [name, hash] of [['offline-cards', '#/cards'], ['offline-lessons', '#/learn'], ['offline-online', '#/online']]) {
      await page.goto(url + hash);
      await page.waitForTimeout(700);
      await check(name);
    }
    await startSolo(page, url);
    await playGame(page, { report, label: 'offline', stopWhen: (_state, moves) => moves >= 5 });
  },
};

const findings = await withBrowser(async ({ newPage, url, report }) => {
  for (const [name, flow] of Object.entries(flows)) {
    if (only.length && !only.includes(name)) continue;
    console.log(name);
    const page = await newPage('small');
    page.on('dialog', (dialog) => dialog.accept());
    const check = async (label) => {
      await page.waitForTimeout(300);
      await shot(page, `flow-${label}`);
      for (const problem of await layoutProblems(page)) report(`[${label}] ${problem}`);
    };
    const expect = (ok, problem) => ok || report(`[${name}] ${problem}`);
    try {
      await flow({ page, url, report, check, expect });
    } catch (error) {
      await shot(page, `flow-${name}-failed`).catch(() => {});
      report(`[${name}] ${error.message.split('\n').slice(0, 4).join(' | ')}`);
    }
    await page.context().close();
  }
});
console.log(findings.length ? `${findings.length} findings` : 'clean');
process.exit(failed(findings) ? 1 : 0);
