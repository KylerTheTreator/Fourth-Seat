import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSavedSession, createRemoteClient, createSession, loadSavedSession, restoreSession } from './index';
import { SAVE_DELAY_MS } from './localSession';
import type { SavedSession, TableUpdate } from './index';
import { bots, fallbackAction, preparing } from './testing/fakeBots';
import { resetScript } from './testing/fakeEngine';
import { PARTY, advance, config, play, store, useMemoryStorage } from './testing/helpers';

vi.mock('../engine', () => import('./testing/fakeEngine'));
vi.mock('../bots', () => import('./testing/fakeBots'));

const KEY = 'amj.game.v1';

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
  resetScript();
});
afterEach(() => vi.useRealTimers());

async function midGame(players = config().players) {
  const session = createSession(config({ players, firstDealer: 0 }));
  session.start();
  session.confirmHandoff();
  await play(session);
  await advance(2000);
  return session;
}

describe('save and resume', () => {
  it('round-trips an unfinished game', async () => {
    const first = await midGame();
    const saved = loadSavedSession()!;
    expect(saved).toEqual({ ...first.save(), savedAt: saved.savedAt });
    first.dispose();

    const second = restoreSession(saved);
    expect(second.getSnapshot().view).toEqual(first.getSnapshot().view);
    second.start();
    await play(second);
    await advance(2000);
    expect(second.getSnapshot().table.phase.type).toBe('turn');
    expect(loadSavedSession()?.game.phase.type).toBe('turn');
  });

  it('keeps the name of the game, which no other game has', async () => {
    const first = await midGame();
    const { gameId } = first.getSnapshot();
    const saved = loadSavedSession()!;
    first.dispose();
    expect(gameId).toMatch(/^[0-9a-z]+$/);
    expect(restoreSession(saved).getSnapshot().gameId).toBe(gameId);
    expect(restoreSession({ ...saved, gameNumber: 2 }).getSnapshot().gameId).not.toBe(gameId);
    expect(createSession(config({ seed: 'another' })).getSnapshot().gameId).not.toBe(gameId);
  });

  it('gets the bots ready for the saved card, with the temper they had', async () => {
    const tempers = new Set<string | undefined>();
    bots.choose = (ctx) => (tempers.add(ctx.temper), fallbackAction(ctx.view));
    try {
      (await midGame()).dispose();
      const before = [...tempers].sort();
      tempers.clear();
      preparing.length = 0;
      const saved = loadSavedSession()!;
      const second = restoreSession(saved);
      expect(preparing).toHaveLength(1);
      expect(preparing[0]).toBe(saved.config.card);
      second.start();
      for (let i = 0; i < 2; i++) {
        await play(second);
        await advance(20_000);
      }
      expect(before).toHaveLength(3);
      expect([...tempers].sort()).toEqual(before);
      second.dispose();
      expect(preparing).toEqual([]);
    } finally {
      bots.choose = (ctx) => fallbackAction(ctx.view);
    }
  });

  it('resumes pass-and-play on a cover screen', async () => {
    (await midGame(PARTY)).dispose();
    const session = restoreSession(loadSavedSession()!);
    session.start();
    expect(session.getSnapshot().view).toBeNull();
    expect(session.getSnapshot().handoff?.player).toBe(1);
    session.dispose();
  });

  it('writes moments after a move, and at once when the session goes', async () => {
    const session = createSession(config({ firstDealer: 0 }));
    session.start();
    expect(store.has(KEY)).toBe(false);
    await advance(SAVE_DELAY_MS);
    expect(store.has(KEY)).toBe(true);

    session.confirmHandoff();
    await play(session);
    const now = session.save().game;
    expect(loadSavedSession()!.game).not.toEqual(now);
    session.dispose();
    expect(loadSavedSession()!.game).toEqual(now);
  });

  it('keeps one copy of the card, and still reads a save that has two', async () => {
    const session = await midGame();
    const stored = JSON.parse(store.get(KEY)!);
    expect(stored.game.options.card).toBeUndefined();
    expect(loadSavedSession()!.game.options.card).toEqual(stored.config.card);
    store.set(KEY, JSON.stringify(session.save()));
    expect(loadSavedSession()).not.toBeNull();
    session.dispose();
  });

  it('reports a save the device will not take, once', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    });
    const onSaveFailed = vi.fn();
    const session = createSession(config({ firstDealer: 0 }), { onSaveFailed });
    session.start();
    session.confirmHandoff();
    await play(session);
    await advance(2000);
    expect(onSaveFailed).toHaveBeenCalledTimes(1);
    session.dispose();
  });

  it('writes nothing before start, after dispose, or when told not to', async () => {
    createSession(config()).dispose();
    expect(store.has(KEY)).toBe(false);
    const lesson = createSession(config(), { persist: false });
    lesson.start();
    await advance(2000);
    expect(store.has(KEY)).toBe(false);
  });

  it.each<[string, (s: SavedSession) => unknown]>([
    ['another version', (s) => ({ ...s, version: 2 })],
    ['an older game format', (s) => ({ ...s, game: { ...s.game, version: 0 } })],
    ['a missing tile', (s) => ({ ...s, game: { ...s.game, wall: s.game.wall.slice(1) } })],
    ['a doubled tile', (s) => ({ ...s, game: { ...s.game, wall: [s.game.seats[0].rack[0], ...s.game.wall.slice(1)] } })],
    ['an unknown phase', (s) => ({ ...s, game: { ...s.game, phase: { type: 'dance' } } })],
    ['a broken config', (s) => ({ ...s, config: { ...s.config, players: [] } })],
    ['a broken card', (s) => ({ ...s, config: { ...s.config, card: { id: 'x' } } })],
    ['not an object', () => 'hello'],
  ])('discards a save with %s', async (_name, spoil) => {
    (await midGame()).dispose();
    store.set(KEY, JSON.stringify(spoil(loadSavedSession()!)));
    expect(loadSavedSession()).toBeNull();
    expect(store.has(KEY)).toBe(false);
  });

  it('survives text that is not JSON, and clears on request', async () => {
    store.set(KEY, '{');
    expect(loadSavedSession()).toBeNull();
    (await midGame()).dispose();
    clearSavedSession();
    expect(loadSavedSession()).toBeNull();
    expect(() => restoreSession({} as SavedSession)).toThrow();
  });
});

describe('remote client', () => {
  it('shows what the host sends and forwards actions', async () => {
    const host = createSession(config());
    host.start();
    const snapshot = host.getSnapshot();
    const update = (patch: object = {}): TableUpdate => ({
      seat: 1,
      recap: false,
      events: [],
      snapshot: { ...snapshot, timer: { endsAt: 1, durationMs: 5000 }, ...patch },
    });
    const link = { send: vi.fn(async () => ({ ok: true as const })), startCall: vi.fn(), cancelCall: vi.fn(), leave: vi.fn(), now: () => 1000 };
    const client = createRemoteClient(link, update(), 4000);
    expect(client.getSnapshot().timer).toEqual({ endsAt: 5000, durationMs: 5000 });
    expect(client.getSnapshot().canStartNextGame).toBe(false);

    const changed = vi.fn();
    client.subscribe(changed);
    client.receive(update({ card: undefined, gameNumber: 2 }), null);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(client.getSnapshot()).toMatchObject({ gameNumber: 2, timer: null, card: { id: 'bundled:example' } });

    client.receive(update(), 100);
    client.startCall();
    expect(link.startCall).not.toHaveBeenCalled(); // no discard is waiting
    client.receive(update({ callWait: { choosing: false, held: false, spent: false } }), 100);
    client.startCall();
    client.startCall();
    expect(link.startCall).toHaveBeenCalledTimes(1);
    expect(client.getSnapshot()).toMatchObject({ callWait: { choosing: true }, timer: null }); // shown at once
    client.cancelCall();
    client.cancelCall();
    expect(link.cancelCall).toHaveBeenCalledTimes(1);

    await client.submit({ type: 'draw', seat: 1 });
    expect(link.send).toHaveBeenCalledWith({ type: 'draw', seat: 1 });
    client.dispose();
    expect(link.leave).toHaveBeenCalled();
    host.dispose();
  });
});
