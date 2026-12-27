/** Hints are off until asked for, asked once per game, kept with the saved game and written into the result. */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '../session';
import { PARTY, advance, config, store, useMemoryStorage } from '../session/testing/helpers';
import { pilot } from '../session/testing/pilot';
import type { TableClient } from '../session/types';
import { STORAGE_KEYS, getSettings, loadStats, resetSettings } from '../shared';
import { AssistedContext, TableScreen } from '../ui';
import * as game from './game';
import { createGameHints, loadGameHints, requestHints } from './hints';
import type { HintsTable } from './hints';
import { buildSessionConfig, parseChoices } from './newGame';

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
  resetSettings();
  game.endGame();
});
afterEach(() => vi.useRealTimers());

const yes = () => Promise.resolve(true);
const no = () => Promise.resolve(false);

/** A solo game in the store, dealt and waiting for the human. */
async function deal(withHints = false, players = config().players): Promise<game.ActiveGame> {
  expect(game.startGame({ ...config({ players, speed: 'instant' }), seed: 'seed' }, withHints)).toEqual({ ok: true });
  const active = game.getActiveGame()!;
  active.start();
  await advance(1000);
  return active;
}

/** Play until the game is over (the pilot passes the phone along in pass-and-play). */
async function finish(client: TableClient): Promise<void> {
  for (let i = 0; i < 600 && client.getSnapshot().table.phase.type !== 'gameOver'; i++) {
    const { view, handoff, claimPrompt } = client.getSnapshot();
    const action = view && pilot(view);
    if (handoff) client.confirmHandoff();
    else if (claimPrompt) client.closeClaims();
    else if (action) await client.submit(action);
    await advance(20_000);
  }
  expect(client.getSnapshot().table.phase.type).toBe('gameOver');
}

const viewer = (table: HintsTable) => table.client.getSnapshot().viewer!;
const mine = (table: HintsTable) => table.hints.get(viewer(table), table.client.getSnapshot().gameNumber);
const split = (name = 'Ann') => loadStats().people[name]!.bots?.beginner;
const games = (n: number) => ({ games: n, wins: expect.any(Number) });

describe('off by default', () => {
  it('for a new player and for an install that had the coach on', () => {
    // What the app stored before hints were off by default.
    store.set(STORAGE_KEYS.settings, JSON.stringify({ coach: true, botSpeed: 'fast' }));
    store.set(STORAGE_KEYS.newGame, JSON.stringify({ coach: true, speed: 'fast' }));
    expect(getSettings()).not.toHaveProperty('coach');
    const choices = parseChoices(JSON.parse(store.get(STORAGE_KEYS.newGame)!), getSettings());
    expect(choices).not.toHaveProperty('coach');
    const setup = buildSessionConfig({ mode: 'bots', choices, card: config().card, settings: getSettings(), seed: 's' });
    game.startGame(setup);
    game.getActiveGame()!.start();
    expect(game.getActiveGame()!.hints.get(0, 1)).toEqual({ allowed: false, cardMarks: false, coach: false });
  });

  it('for a resumed game from before, which also counts as unknown', async () => {
    await deal();
    store.delete(STORAGE_KEYS.hints);
    game.endGame();
    expect(game.resumeGame()).toEqual({ ok: true });
    const active = game.getActiveGame()!;
    active.start();
    expect(active.hints.get(0, 1).allowed).toBe(false);
    expect(active.hints.assisted(1)).toEqual([null, null, null, null]);
    expect(active.hints.assisted(2)).toEqual([false, false, false, false]);
    await finish(active.client);
    expect(loadStats().people.Ann).toMatchObject({ games: 1 });
    expect(split()).toBeUndefined();
  });
});

describe('asking', () => {
  it('holds the bots while the question is open, and asks once per game', async () => {
    const active = await deal();
    const confirm = vi.fn(no);
    let paused = false;
    confirm.mockImplementationOnce(() => {
      paused = active.client.getSnapshot().paused;
      return no();
    });
    expect(await requestHints(active, confirm)).toBe(false);
    expect(paused).toBe(true);
    expect(active.client.getSnapshot().paused).toBe(false);
    expect(mine(active).allowed).toBe(false);

    confirm.mockImplementation(yes);
    expect(await requestHints(active, confirm)).toBe(true);
    expect(await requestHints(active, confirm)).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(2);

    await finish(active.client);
    active.client.nextGame();
    expect(active.client.getSnapshot().gameNumber).toBe(2);
    expect(mine(active).allowed).toBe(false);
    await requestHints(active, confirm);
    expect(confirm).toHaveBeenCalledTimes(3);
  });

  it('switches nothing on for somebody who has not agreed, and never takes agreement back', async () => {
    const active = await deal();
    active.hints.update(0, 1, { cardMarks: true, coach: true });
    expect(mine(active)).toEqual({ allowed: false, cardMarks: false, coach: false });
    await requestHints(active, yes);
    active.hints.update(0, 1, { cardMarks: true });
    active.hints.update(0, 1, { allowed: false, cardMarks: false });
    expect(mine(active)).toEqual({ allowed: true, cardMarks: false, coach: false });
  });

  it('does not ask about a game that is over', async () => {
    const active = await deal();
    await finish(active.client);
    const confirm = vi.fn(yes);
    expect(await requestHints(active, confirm)).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
    expect(active.hints.assisted(1)[0]).toBe(false);
  });

  it('is per player in pass-and-play, and the question goes when the phone changes hands', async () => {
    const active = await deal(false, PARTY);
    active.client.confirmHandoff();
    const first = viewer(active);
    // The rack is put away while the question is up, as when the app goes to the background.
    let aborted = false;
    const answer = await requestHints(active, (signal) => {
      signal.addEventListener('abort', () => (aborted = true));
      active.client.onUpdate(() => {})();
      return yes();
    });
    expect([answer, aborted]).toEqual([false, true]);
    expect(active.hints.get(first, 1).allowed).toBe(false);

    active.client.confirmHandoff();
    const player = viewer(active);
    expect(await requestHints(active, yes)).toBe(true);
    expect(active.hints.assisted(1)).toEqual([0, 1, 2, 3].map((p) => p === player));
  });
});

describe('the record', () => {
  it('survives a reload, goes into the stats once and shows on the result screen', async () => {
    let active = await deal();
    await requestHints(active, yes);
    active.hints.update(0, 1, { coach: true });
    game.endGame();
    expect(game.resumeGame()).toEqual({ ok: true });
    active = game.getActiveGame()!;
    active.start();
    expect(active.hints.get(0, 1)).toEqual({ allowed: true, cardMarks: false, coach: true });
    await finish(active.client);
    expect(split()).toEqual({ clean: games(0), assisted: games(1) });
    expect(loadStats().sessions[0]).toMatchObject({ games: 1, assisted: 1 });

    active.client.nextGame();
    await finish(active.client);
    expect(split()).toEqual({ clean: games(1), assisted: games(1) });
    expect(loadStats().sessions[0]).toMatchObject({ games: 2, assisted: 1 });
  });

  it('starts allowed for every person when hints were agreed to on the new-game screen', async () => {
    const active = await deal(true, PARTY);
    expect(active.hints.assisted(1)).toEqual([true, true, false, false]);
    expect(active.hints.get(1, 1)).toEqual({ allowed: true, cardMarks: true, coach: true });
    expect(active.hints.assisted(2)).toEqual([false, false, false, false]);
  });

  it('ignores a damaged or foreign record', () => {
    const kept = createGameHints('a', { on: [0] });
    kept.save();
    expect(loadGameHints('a', 1).assisted(1)).toEqual([true, false, false, false]);
    expect(loadGameHints('b', 1).assisted(1)).toEqual([null, null, null, null]);
    for (const junk of ['{', '3', '{"sessionId":"a","since":"x"}']) {
      store.set(STORAGE_KEYS.hints, junk);
      expect(loadGameHints('a', 1).assisted(1)).toEqual([null, null, null, null]);
    }
  });

  it('is printed beside the player on the result screen', async () => {
    const session = createSession(config({ speed: 'instant' }), { persist: false });
    session.start();
    await finish(session);
    const results = (assisted: number[]) =>
      renderToStaticMarkup(
        <AssistedContext.Provider value={assisted}>
          <TableScreen client={session} onExit={() => {}} />
        </AssistedContext.Provider>,
      );
    expect(results([])).not.toContain('with hints');
    expect(results([0])).toContain('with hints');
  });
});
