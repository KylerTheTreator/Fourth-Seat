// Plays the table through what a person can see and tap: data-anchor / data-tile-id hooks and button names.
import { layoutProblems, shot } from './harness.mjs';

/** What the screen is asking for. Runs in the page. */
function look() {
  const visible = (element) => !!element && element.getBoundingClientRect().width > 0;
  const q = (selector) => [...document.querySelectorAll(selector)].find(visible) ?? null;
  const anchor = (name) => q(`[data-anchor="${name}"]`);
  const button = (text) => [...document.querySelectorAll('button')].find((b) => visible(b) && b.textContent.trim() === text);
  const usable = (name) => {
    const element = anchor(name);
    return !!element && !element.disabled;
  };
  if (button('Next game')) return { at: 'results' };
  const dialog = q('[role="dialog"][aria-modal="true"], dialog[open]');
  if (dialog) return { at: 'dialog', title: dialog.querySelector('h1,h2')?.textContent ?? '' };
  if (q('.tbl-handoff')) return { at: 'handoff', who: q('.tbl-handoff h1')?.textContent };
  if (button('Back to the result')) return { at: 'finalBoard' };
  if (anchor('vote-stop')) return { at: 'vote' };
  if (anchor('courtesy')) return { at: 'courtesy' };
  if (anchor('pass')) return { at: 'pass', ready: usable('pass') };
  if (anchor('call-cancel')) return { at: 'call', mahjong: usable('mahjong'), group: !!anchor('call-confirm') };
  // Another player's discard waits. The table does not say whether it can be used: only pressing Call finds out.
  if (usable('claim-pass')) return { at: 'offer', tile: q('.tbl-latest [data-tile-id]')?.dataset.tileId };
  if (q('.tbl-claims')) return { at: 'claims' };
  if (usable('mahjong')) return { at: 'mahjong' };
  if (button('Draw')) return { at: 'draw' };
  if (anchor('discard') && q('.tbl-mine.is-turn')) return { at: usable('discard') ? 'discardReady' : 'discard' };
  return { at: 'waiting', table: q('.tbl-pool')?.textContent };
}

const RACK = '[data-anchor="rack"] button[data-tile-id]';

/** The table ignores a button for 400 ms after it appears (a double tap must not press it). */
export const settle = (page) => page.waitForTimeout(420);
const GUARDED = new Set(['handoff', 'vote', 'pass', 'offer', 'call', 'claims']);

/** Tap rack tiles, skipping those the table marks as unavailable, until `done()` or none are left. */
async function tapTiles(page, done, start = 0) {
  const ids = await page.$$eval(RACK, (tiles) =>
    tiles.filter((t) => !/dimmed|is-dim/.test(t.className) && !/joker/i.test(t.getAttribute('aria-label') ?? '') && t.getAttribute('aria-pressed') !== 'true')
      .map((t) => t.dataset.tileId),
  );
  for (let i = 0; i < ids.length; i++) {
    const id = ids[(i + start) % ids.length];
    await page.click(`[data-anchor="rack"] button[data-tile-id="${id}"]`);
    if (await done()) return true;
  }
  return false;
}

/**
 * Play until the result screen, or until `stopWhen(state, moves)` says so.
 * @returns {{ done: boolean, moves: number, seen: Set<string> }}
 */
export async function playGame(page, { report, label, stopWhen, maxMoves = 500, call = true }) {
  const seen = new Set();
  let moves = 0;
  let waited = 0;
  let table = null; // while the others play on (a dead hand sits out), nothing is stuck
  let turn = 0;
  let refused = 0; // tries in a row where no tile could be discarded
  let declined = false; // the table warned that a call would kill the hand
  let looked = null; // the discard Call was last pressed for
  while (moves < maxMoves) {
    const state = await page.evaluate(look);
    if (stopWhen?.(state, moves)) return { done: false, stopped: true, moves, seen };
    if (!seen.has(state.at) && state.at !== 'waiting') {
      seen.add(state.at);
      await page.waitForTimeout(400); // let the motion finish
      await shot(page, `${label}-${state.at}`);
      for (const problem of await layoutProblems(page)) report(`[${label} ${state.at}] ${problem}`);
    }
    if (state.at === 'results') return { done: true, moves, seen };
    if (state.at === 'waiting') {
      if (state.table !== table) waited = 0;
      table = state.table;
      if ((waited += 150) > 15_000) {
        await shot(page, `${label}-stuck`);
        report(`[${label}] stuck: nothing to tap for 15 s`);
        return { done: false, moves, seen };
      }
      await page.waitForTimeout(150);
      continue;
    }
    waited = 0;
    moves++;
    try {
      if (GUARDED.has(state.at) && (state.at !== 'pass' || state.ready)) await settle(page);
      switch (state.at) {
        case 'dialog': {
          if (state.title === 'Call anyway?') {
            declined = true;
            await page.getByRole('button', { name: 'Go back' }).click();
            break;
          }
          const confirm = page.getByRole('button', { name: /^(Discard|Discard it|Mahjong!|Got it)$/ }).last();
          if (await confirm.isVisible()) await confirm.click();
          else await page.keyboard.press('Escape');
          break;
        }
        case 'handoff':
          await page.getByRole('button', { name: `I’m ${state.who}` }).click();
          break;
        case 'finalBoard':
          await page.getByRole('button', { name: 'Back to the result' }).click();
          break;
        case 'vote':
          await page.click('[data-anchor="vote-stop"]');
          break;
        case 'courtesy':
          await page.click('[data-anchor="courtesy"]');
          break;
        case 'pass':
          if (state.ready) await page.click('[data-anchor="pass"]');
          else if (!(await tapTiles(page, () => page.isEnabled('[data-anchor="pass"]')))) {
            report(`[${label}] cannot choose three tiles to pass`);
            return { done: false, moves, seen };
          }
          break;
        case 'call':
          if (state.mahjong) await page.click('[data-anchor="mahjong"]');
          else if (state.group && call && !declined) {
            // Nothing is picked for the player.
            if (!(await page.isEnabled('[data-anchor="call-confirm"]'))) await page.locator('.tbl-option').first().click();
            await page.click('[data-anchor="call-confirm"]');
          } else await page.click('[data-anchor="call-cancel"]');
          declined = false;
          break;
        case 'offer':
          await page.click(`[data-anchor="${call && state.tile !== looked ? 'call' : 'claim-pass'}"]`);
          looked = state.tile;
          break;
        case 'claims':
          await page.getByRole('button', { name: 'Nobody wants it' }).click();
          break;
        case 'mahjong':
          await page.click('[data-anchor="mahjong"]');
          break;
        case 'draw':
          await page.getByRole('button', { name: 'Draw', exact: true }).click();
          break;
        case 'discardReady':
          await page.click('[data-anchor="discard"]');
          break;
        case 'discard':
          // The table may move on at any moment: only a long refusal is a fault.
          if (await tapTiles(page, () => page.isEnabled('[data-anchor="discard"]', { timeout: 500 }).catch(() => false), turn++ * 5)) refused = 0;
          else if (++refused <= 20) await page.waitForTimeout(500);
          else {
            await shot(page, `${label}-blocked`);
            report(`[${label}] no tile can be chosen to discard`);
            return { done: false, moves, seen };
          }
          break;
      }
    } catch (error) {
      // The screen may have moved on between looking and tapping; only a tap that keeps failing matters.
      const now = await page.evaluate(look);
      if (now.at === state.at) {
        await shot(page, `${label}-blocked`);
        report(`[${label} ${state.at}] tap failed: ${error.message.split('\n').filter((l) => /intercepts|not (visible|enabled|stable)|outside|Timeout/.test(l)).slice(0, 3).join(' | ')}`);
        return { done: false, moves, seen };
      }
    }
    await page.waitForTimeout(60);
  }
  report(`[${label}] no result after ${maxMoves} moves`);
  return { done: false, moves, seen };
}

/** Home -> new game against bots, with the given time to call. */
export async function startSolo(page, url, { time = 'Fast', hints = false } = {}) {
  await page.goto(url);
  await page.getByRole('link', { name: /Play vs Bots/ }).click();
  await page.locator('.app-seg label', { hasText: time }).first().click();
  if (hints) {
    await page.getByRole('switch', { name: /Hints/ }).click();
    await page.getByRole('button', { name: 'Turn on hints' }).click();
  }
  await page.getByRole('button', { name: 'Deal the tiles' }).click();
  // It asks first when another game is not finished.
  const fresh = page.getByRole('button', { name: 'Start a new one' });
  await page.locator('[data-anchor="rack"]').or(fresh).first().waitFor();
  if (await fresh.isVisible()) await fresh.click();
  await page.waitForSelector('[data-anchor="rack"]');
}
