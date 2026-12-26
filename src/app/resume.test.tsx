/** A damaged or outdated save must never crash the app: it is removed, with a message. Real session and engine. */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '../session';
import { writeSavedSession } from '../session/persistence';
import { advance, config, store, useMemoryStorage } from '../session/testing/helpers';
import { pilot } from '../session/testing/pilot';
import { TableScreen } from '../ui';
import * as game from './game';

const KEY = 'amj.game.v1';
/** One save per phase reached. */
const saves = new Map<string, string>();

beforeAll(async () => {
  vi.useFakeTimers();
  useMemoryStorage();
  const session = createSession(config({ speed: 'instant' }));
  session.subscribe(() => {
    writeSavedSession(session.save()); // every phase, not only those the session gets round to writing
    const raw = store.get(KEY)!;
    saves.set(JSON.parse(raw).game.phase.type, raw);
  });
  session.start();
  for (let i = 0; i < 300 && !saves.has('gameOver'); i++) {
    await advance(20_000);
    const { view } = session.getSnapshot();
    const action = view && pilot(view);
    if (action) await session.submit(action);
  }
  session.dispose();
  vi.useRealTimers();
});

beforeEach(() => {
  game.endGame();
  game.clearNotice();
  useMemoryStorage();
});

/** The stored save for `phase` with one change. */
function damaged(phase: string, change: (save: any) => void): string {
  const save = JSON.parse(saves.get(phase)!);
  change(save);
  return JSON.stringify(save);
}

describe('resume', () => {
  it.each(['charleston', 'courtesy', 'turn', 'gameOver'])('continues an intact %s', (phase) => {
    store.set(KEY, saves.get(phase)!);
    expect(game.resumeSummary()).not.toBeNull();
    expect(game.resumeGame(false)).toEqual({ ok: true });
    game.getActiveGame()!.start();
    const client = game.getActiveGame()!.client;
    expect(renderToStaticMarkup(<TableScreen client={client} onExit={() => {}} />)).not.toBe('');
  });

  it.each<[string, () => string]>([
    ['cut-off text', () => '{"version":1,"config":'],
    ['an older version', () => damaged('turn', (s) => (s.version = 0))],
    ['a broken card in the settings', () => damaged('turn', (s) => (s.config.card.hands = null))],
    ['another card in the game', () => damaged('turn', (s) => (s.game.options.card = { ...s.config.card, hands: [] }))],
    ['a tile missing from a rack', () => damaged('turn', (s) => s.game.seats[1].rack.pop())],
    // Before play the wall is certainly not empty; a late turn's can be, and then there is nothing to take.
    ['a tile missing from the wall', () => damaged('courtesy', (s) => s.game.wall.pop())],
    ['a junk Charleston choice', () => damaged('charleston', (s) => (s.game.phase.submitted[1] = {}))],
    ['a junk courtesy offer', () => damaged('courtesy', (s) => (s.game.phase.offers[1] = 'x'))],
    ['a junk dead mark', () => damaged('turn', (s) => (s.game.seats[1].dead = {}))],
    ['a result with no score', () => damaged('gameOver', (s) => delete s.game.phase.result.racks)],
  ])('removes a save with %s and says so', (_name, make) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    store.set(KEY, make());
    expect(game.resumeSummary()).toBeNull();
    expect(store.has(KEY)).toBe(false);
    expect(game.getNotice()).toBe(game.SAVE_DISCARDED);
    expect(game.resumeGame(false)).toEqual({ ok: false, message: game.SAVE_DISCARDED });
  });

  it('says nothing when there is no save', () => {
    expect(game.resumeSummary()).toBeNull();
    expect(game.getNotice()).toBeNull();
  });
});
