// Home -> new game -> Charleston -> play -> results -> next game, at 360x640 (or `node e2e/solo.mjs tall`).
import { failed, layoutProblems, shot, withBrowser } from './harness.mjs';
import { playGame, settle, startSolo } from './player.mjs';

const size = process.argv[2] ?? 'small';

const findings = await withBrowser(async ({ newPage, url, report }) => {
  const page = await newPage(size);
  await page.goto(url);
  await shot(page, `${size}-home`);
  for (const problem of await layoutProblems(page)) report(`[home] ${problem}`);
  await startSolo(page, url);
  const game = await playGame(page, { report, label: size });
  console.log(`first game: finished=${game.done} moves=${game.moves} states=${[...game.seen]}`);
  if (!game.done) return;
  console.log((await page.locator('main').innerText()).split('\n').slice(0, 8).join(' / '));
  await settle(page);
  await page.getByRole('button', { name: 'Next game' }).click();
  await page.getByRole('button', { name: 'Next game' }).waitFor({ state: 'hidden' });
  await page.waitForSelector('[data-anchor="rack"]');
  console.log('next game dealt');
});
console.log(findings.length ? `${findings.length} findings` : 'clean');
process.exit(failed(findings) ? 1 : 0);
