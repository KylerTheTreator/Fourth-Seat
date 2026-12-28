// End-to-end check of online play: two Edge contexts (host and guest) over the public PeerJS service, two bots.
//   npx vite build && npx vite preview --port 4318
//   node src/net/testing/e2e.mjs http://localhost:4318/
// Needs playwright-core (not a dependency of the app): set PLAYWRIGHT_CORE to its folder. Screenshots: design/shots/net/.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = process.argv[2] ?? 'http://localhost:4318/';
const out = 'design/shots/net';
const BUDGET_MS = 200_000;
mkdirSync(out, { recursive: true });

const started = Date.now();
const log = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s ${text}`);
const problems = [];

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const watchdog = setTimeout(() => {
  log('TIMEOUT: closing the browser');
  void browser.close().then(() => process.exit(2));
}, BUDGET_MS + 30_000);

async function open(who) {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => problems.push(`${who} page error: ${e.message}`));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(`${who} console ${m.type()}: ${m.text()}`));
  return { who, context, page, passes: 0, discards: 0, calls: 0, windows: 0, looked: null };
}

const shot = (player, name) => player.page.screenshot({ path: `${out}/${name}.png` });
const shown = (locator) => locator.first().isVisible().catch(() => false);
const click = (locator) =>
  locator
    .first()
    .click({ timeout: 1500 })
    .then(() => true)
    .catch(() => false);

/** Do one thing if this player has something to do. */
async function step(player) {
  const { page } = player;
  const rack = page.locator('[data-anchor=rack] button[data-tile-id]:not([aria-label*="oker"])');

  const vote = page.locator('[data-anchor=vote-stop]');
  if (await shown(vote)) return click(vote);
  const courtesy = page.locator('[data-anchor=courtesy]');
  if (await shown(courtesy)) return click(courtesy);
  const pass = page.locator('[data-anchor=pass]');
  if (await shown(pass)) {
    for (let i = 0; i < 3 && !(await pass.isEnabled()); i++) await click(rack);
    if (!(await click(pass))) return false;
    player.passes++;
    return true;
  }

  const mahjong = page.locator('[data-anchor=mahjong]');
  if (await shown(mahjong)) {
    log(`${player.who} declares Mahjong`);
    return click(mahjong);
  }
  const cancel = page.locator('[data-anchor=call-cancel]');
  if (await shown(cancel)) {
    // The table ignores these for a moment after they appear.
    await page.waitForTimeout(450);
    const confirm = page.locator('[data-anchor=call-confirm]');
    if (player.calls < 2 && (await shown(confirm))) {
      if (!(await confirm.isEnabled())) await click(page.locator('.tbl-option'));
      await shot(player, `06-choosing-${player.who}`);
      const label = await confirm.innerText();
      if (await click(confirm)) {
        player.calls++;
        log(`${player.who}: ${label}`);
        await page.waitForTimeout(600);
        await shot(player, `07-after-call-${player.who}`);
        return true;
      }
    }
    return click(cancel);
  }
  // Every discard of somebody else waits for Call or Pass, whether or not it can be used.
  const claimPass = page.locator('[data-anchor=claim-pass]:enabled');
  if (await shown(claimPass)) {
    const tile = await page.locator('.tbl-latest [data-tile-id]').first().getAttribute('data-tile-id').catch(() => null);
    const looked = tile === player.looked;
    if (!looked) player.windows++;
    player.looked = tile;
    await page.waitForTimeout(300);
    return click(!looked && player.calls < 2 ? page.locator('[data-anchor=call]') : claimPass);
  }

  const discard = page.locator('[data-anchor=discard]');
  if ((await shown(page.locator('.tbl-mine.is-turn'))) && (await shown(discard))) {
    if (!(await discard.isEnabled())) await click(page.locator('[data-anchor=rack] button[data-tile-id]:not([aria-label*="oker"]) >> nth=-1'));
    if ((await discard.isEnabled()) && (await click(discard))) {
      player.discards++;
      return true;
    }
  }
  return false;
}

const over = (player) => shown(player.page.locator('.tbl-res-acts'));
/** Names of seats shown as away on this player's table. */
const away = (player) => player.page.getByText('Away', { exact: true }).count();

async function playUntil(players, done, label) {
  let idle = Date.now();
  while (!(await done())) {
    if (Date.now() - started > BUDGET_MS) throw new Error(`out of time while ${label}`);
    let moved = false;
    for (const player of players) if (await step(player)) moved = true;
    if (moved) idle = Date.now();
    else if (Date.now() - idle > 30_000) throw new Error(`nothing happened for 30 s while ${label}`);
    else await players[0].page.waitForTimeout(200);
  }
}

const host = await open('host');
const guest = await open('guest');
let ok = false;
try {
  await host.page.goto(`${base}#/online`);
  await host.page.getByLabel('Your name').fill('Hana');
  await shot(host, '01-menu');
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  await host.page.locator('.net-code').waitFor();
  const code = (await host.page.locator('.net-code').innerText()).trim();
  const link = await host.page.getByLabel('Invitation link').inputValue();
  log(`room ${code} created on the public PeerJS service; link ${link}`);

  // A code nobody has.
  await guest.page.goto(`${base}#/online`);
  await guest.page.getByLabel('Your name').fill('Ann');
  await guest.page.getByLabel('Room code').fill(code === 'BCDFG' ? 'HJKLM' : 'BCDFG');
  await guest.page.getByRole('button', { name: 'Join room' }).click();
  await guest.page.getByRole('alert').waitFor();
  log(`wrong code says: ${await guest.page.getByRole('alert').innerText()}`);

  // Join by typed code, then leave and come back through the link.
  await guest.page.getByLabel('Room code').fill(code.toLowerCase());
  await guest.page.getByRole('button', { name: 'Join room' }).click();
  await guest.page.getByText('Waiting for the host to start.').waitFor();
  await host.page.locator('.net-chairs').getByText('Ann').waitFor();
  log('joined by code');
  await guest.page.getByRole('button', { name: 'Leave room' }).click();
  await host.page.locator('.net-chairs').getByText('Ann').waitFor({ state: 'detached' });
  log('left the lobby; host chair is free again');
  await guest.page.goto('about:blank');
  await guest.page.goto(link);
  await guest.page.getByLabel('Room code').waitFor();
  await shot(guest, '02-invited');
  await guest.page.getByRole('button', { name: 'Join room' }).click();
  await guest.page.getByText('Waiting for the host to start.').waitFor();
  await host.page.locator('.net-chairs').getByText('Ann').waitFor();
  log('joined by invitation link');
  await shot(guest, '03-guest-lobby');

  await host.page.locator('.app-seg label', { hasText: 'Expert' }).click();
  await host.page.locator('.app-seg label', { hasText: '10 s' }).click();
  await shot(host, '04-host-lobby');
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await host.page.locator('.tbl-screen').waitFor();
  await guest.page.locator('.tbl-screen').waitFor();
  log('game dealt on both devices');
  await host.page.waitForTimeout(500);
  await shot(host, '05-charleston-host');
  await shot(guest, '05-charleston-guest');

  const both = [host, guest];
  await playUntil(both, async () => guest.discards >= 2 || (await over(host)), 'playing the first turns');
  log(`passes host ${host.passes} guest ${guest.passes}; discards host ${host.discards} guest ${guest.discards}`);

  // Rejoin 1: the guest's page is reloaded (as when a phone throws the tab away).
  if (!(await over(host))) {
    await guest.page.reload();
    await guest.page.goto(`${base}#/online`);
    await guest.page.getByRole('button', { name: `Rejoin room ${code}` }).click();
    await guest.page.locator('.tbl-screen').waitFor();
    log('rejoined after a page reload');
  }
  await playUntil(both, async () => guest.discards >= 4 || (await over(host)), 'playing after the reload');

  // Rejoin 2: the guest leaves on purpose from the menu.
  if (!(await over(host)) && (await shown(guest.page.getByRole('button', { name: 'Menu' })))) {
    await guest.page.getByRole('button', { name: 'Menu' }).click();
    await guest.page.getByText('Leave the table').click();
    await host.page.getByText('Away', { exact: true }).first().waitFor();
    log('guest left; host shows the chair as Away');
    await shot(host, '08-guest-away');
    // The computer plays the empty chair meanwhile.
    const before = host.discards;
    await playUntil([host], async () => host.discards >= before + 2 || (await over(host)), 'playing without the guest');
    await guest.page.goto(`${base}#/online`);
    await guest.page.getByRole('button', { name: `Rejoin room ${code}` }).click();
    await guest.page.locator('.tbl-screen').waitFor();
    await host.page.waitForTimeout(1000);
    log(`guest rejoined; host shows ${await away(host)} Away`);
    await shot(guest, '09-guest-back');
  }

  await playUntil(both, async () => (await over(host)) && (await over(guest)), 'finishing the game');
  log('game over on both devices');
  await shot(host, '10-results-host');
  await shot(guest, '10-results-guest');
  const headline = async (p) => (await p.page.locator('.tbl-win').innerText()).replace(/\s+/g, ' ').trim();
  log(`result host: ${await headline(host)}`);
  log(`result guest: ${await headline(guest)}`);

  await host.page.getByRole('button', { name: 'Next game' }).click();
  await guest.page.locator('.tbl-charleston').waitFor();
  log('next game dealt to the guest');

  // The host closing the page ends it for the guest.
  await host.page.close({ runBeforeUnload: true });
  await guest.page.getByRole('alertdialog').waitFor({ timeout: 40_000 });
  log(`host closed; guest sees: ${(await guest.page.getByRole('alertdialog').innerText()).replace(/\s+/g, ' ')}`);
  await shot(guest, '11-host-gone');
  await guest.page.getByRole('button', { name: 'Leave the table' }).click();
  await guest.page.getByRole('heading', { name: 'Play online' }).waitFor();
  log('guest is back at the online screen');
  ok = true;
} catch (error) {
  log(`FAILED: ${error.message.split('\n').slice(0, 8).join('\n')}`);
  for (const player of [host, guest]) await shot(player, `zz-failed-${player.who}`).catch(() => {});
} finally {
  log(`totals: passes ${host.passes}/${guest.passes}, discards ${host.discards}/${guest.discards}, ` +
    `claim windows ${host.windows}/${guest.windows}, calls ${host.calls}/${guest.calls} (host/guest)`);
  for (const problem of [...new Set(problems)].slice(0, 25)) console.log('PROBLEM', problem.slice(0, 400));
  clearTimeout(watchdog);
  await browser.close();
  process.exit(ok ? 0 : 1);
}
