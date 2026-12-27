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
    await page.getByRole('button', { name: /Continue game/ }).click();
    await page.waitForSelector('[data-anchor="rack"]');
    await page.waitForTimeout(500);
    expect((await rack()) === before, 'the rack changed across a reload');
    await page.reload();
    await page.waitForTimeout(700);
    await check('resume-reload-on-table');
  },

  // The owner's way: leave the table from its menu, then look for the game again, on Home and behind "Play vs Bots".
  async leave({ page, url, check, expect }) {
    const rack = () => page.$$eval('[data-anchor="rack"] [data-tile-id]', (tiles) => tiles.map((t) => t.dataset.tileId).sort().join());
    const atTable = async () => {
      await page.waitForSelector('[data-anchor="rack"]');
      await page.waitForTimeout(500);
    };
    const leave = async () => {
      await page.getByRole('button', { name: 'Menu' }).click();
      await page.getByRole('button', { name: /Leave the table/ }).click();
      await page.waitForSelector('.app-home-menu');
    };
    const carryOn = page.getByRole('button', { name: /Continue game/ });
    const newDeal = async () => {
      await page.getByRole('link', { name: /Play vs Bots/ }).click();
      await page.getByRole('button', { name: 'Deal the tiles' }).click();
    };

    await startSolo(page, url);
    await atTable();
    const before = await rack();
    await leave();
    await check('leave-home');
    const first = await page.locator('.app-home-menu > *').first().innerText();
    expect(/Continue game/.test(first) && /vs 3 bots/.test(first), `Continue is not the first thing on Home: "${first}"`);
    const box = await carryOn.boundingBox();
    expect(box.y + box.height <= page.viewportSize().height && box.height >= 60, 'the Continue button is small or off screen');
    await carryOn.click();
    await atTable();
    expect((await rack()) === before, 'Continue on Home did not bring back the same rack');

    await leave();
    await newDeal();
    await check('leave-new-game-warning');
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect((await page.getByRole('button', { name: 'Deal the tiles' }).count()) === 1, 'Cancel left the setup screen');
    await page.getByRole('button', { name: 'Deal the tiles' }).click();
    await page.getByRole('button', { name: 'Continue that game' }).click();
    await atTable();
    expect((await rack()) === before, '"Continue that game" did not bring back the same rack');

    await leave();
    await newDeal();
    await page.getByRole('button', { name: 'Start a new one' }).click();
    await atTable();
    expect((await rack()) !== before, '"Start a new one" kept the old game');
  },

  async damaged({ page, url, check, expect }) {
    await page.goto(url);
    await page.evaluate((key) => localStorage.setItem(key, '{"version":1,"game":{'), SAVE_KEY);
    await page.reload();
    await check('damaged-save');
    expect((await page.getByRole('button', { name: /Continue game/ }).count()) === 0, 'a damaged save is offered');
    await page.goto(`${url}#/table`);
    await page.waitForTimeout(400);
    await check('table-without-a-game');
  },

  async party({ page, url, check, report, expect }) {
    await page.goto(`${url}#/new/party`);
    await page.getByLabel('Player 1 name').fill('Ada');
    await page.getByLabel('Player 2 name').fill('Bea');
    await page.locator('.app-seg label', { hasText: 'Instant' }).click();
    await check('party-setup');
    await page.getByRole('button', { name: 'Deal the tiles' }).click();
    // Part way through, leave from the table's menu: a pass-and-play game can be picked up again as well.
    await playGame(page, { report, label: 'party', stopWhen: (state, moves) => moves >= 3 && state.at === 'pass' });
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: /Leave the table/ }).click();
    const carryOn = page.getByRole('button', { name: /Continue game/ });
    expect((await carryOn.innerText()).includes('Pass & Play'), 'Home does not offer the pass-and-play game');
    await check('party-continue');
    await carryOn.click();
    const game = await playGame(page, { report, label: 'party', maxMoves: 400 });
    console.log(`  party: finished=${game.done} moves=${game.moves} states=${[...game.seen]}`);
  },

  async cards({ page, url, check, expect }) {
    const open = async () => {
      await page.goto(`${url}#/cards`);
      await page.reload();
      await page.locator('.cards-slab').first().click();
    };
    const row = (name) => page.getByRole('button', { name });
    await page.goto(`${url}#/cards`);
    await check('cards');
    await open();
    await check('cards-menu');
    await row(/^Look at the card/).click();
    await page.waitForTimeout(300);
    await check('card-view');
    await open();
    await row(/^Share$/).click();
    await row(/^Copy link/).waitFor();
    await page.waitForTimeout(500);
    await check('card-share');
    // Catch what would go to the clipboard.
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (text) => void (window.copied = text);
    });
    await row(/^Copy link/).click();
    await page.waitForTimeout(300);
    const link = (await page.evaluate(() => window.copied)) ?? '';
    await open();
    await row(/^Make a copy to edit/).click();
    await page.waitForTimeout(500);
    await check('card-editor');
    await page.goto(`${url}#/cards/edit/new`);
    await page.waitForTimeout(500);
    await check('card-new');
    expect(link.includes('#/import/'), 'copying the link did not give an import link');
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

  // Every lesson opens and its "Next" steps run without an error. The steps that ask for a tap are the unit tests' job.
  async tutorial({ page, url, check, expect }) {
    await page.goto(`${url}#/learn`);
    await page.waitForSelector('a.tut-item');
    const lessons = await page.$$eval('a.tut-item', (links) => links.map((a) => a.getAttribute('href')));
    expect(lessons.length >= 6, `only ${lessons.length} lessons listed`);
    const walked = [];
    for (const [i, lesson] of lessons.entries()) {
      await page.goto(url + lesson);
      await page.waitForSelector('.tut-bubble');
      const next = page.locator('.tut-actions button.is-primary');
      // While the lesson plays a scripted move, "Next" is off or says "One moment…".
      const settled = () => {
        const actions = document.querySelector('.tut-actions');
        return !actions?.querySelector('.tut-wait, button.is-primary:disabled');
      };
      let steps = 0;
      while (steps < 30) {
        try {
          await page.waitForFunction(settled, null, { timeout: 15_000 });
        } catch {
          await check(`lesson-stuck-${i + 1}`);
          expect(false, `${lesson}: stuck at "${await page.locator('.tut-count').innerText()}"`);
          break;
        }
        if (!(await next.isVisible())) break;
        await next.click();
        steps++;
        await page.waitForTimeout(450);
      }
      walked.push(steps);
      if (i < 2) await check(`lesson-${i + 1}`);
    }
    console.log(`  tutorial: ${lessons.length} lessons opened, steps taken ${walked}`);
    expect(walked.some((n) => n > 0), 'no lesson could be stepped through');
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
