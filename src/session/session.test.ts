import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../engine/types';
import { BOT_DELAY_MS, DISCARD_BEAT_MS, createSession } from './index';
import type { GameSession, SeatController, TableUpdate } from './index';
import { bots, fallbackAction, preparing } from './testing/fakeBots';
import { resetScript, script } from './testing/fakeEngine';
import { advance, bot, config, human, play, useMemoryStorage } from './testing/helpers';

vi.mock('../engine', () => import('./testing/fakeEngine'));
vi.mock('../bots', () => import('./testing/fakeBots'));

let session: GameSession;
let updates: TableUpdate[];
const open = (...args: Parameters<typeof createSession>) => {
  session = createSession(...args);
  updates = [];
  session.onUpdate((u) => updates.push(u));
  session.start();
  return session;
};
const events = () => updates.flatMap((u) => u.events);
const phase = () => session.getSnapshot().table.phase;
const view = () => session.getSnapshot().view!;

/** Charleston and courtesy, leaving East (the human, player 0) to discard. */
async function toFirstTurn() {
  await play(session);
  await advance(2000);
  await play(session);
  await advance(2000);
  expect(phase().type).toBe('turn');
}

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
  resetScript();
  bots.choose = (ctx) => fallbackAction(ctx.view);
  preparing.length = 0;
});
afterEach(() => {
  session?.dispose();
  vi.useRealTimers();
});

describe('start', () => {
  it('has a snapshot before starting and deals on start', () => {
    session = createSession(config());
    const before = session.getSnapshot();
    expect(before.view?.rack).toHaveLength(14);
    expect(session.getSnapshot()).toBe(before);
    updates = [];
    session.onUpdate((u) => updates.push(u));
    session.start();
    const [dealt] = events();
    expect(dealt.type).toBe('dealt');
    // Only our own tiles are in our copy of the deal.
    expect(dealt.type === 'dealt' && dealt.racks.filter(Boolean)).toHaveLength(1);
  });

  it('still announces the deal if paused and resumed before starting', () => {
    session = createSession(config());
    updates = [];
    session.onUpdate((u) => updates.push(u));
    session.setPaused(true);
    session.setPaused(false);
    expect(events()).toEqual([]);
    session.start();
    expect(events().map((e) => e.type)).toEqual(['dealt']);
  });

  it('rejects actions for another seat, or a host-only action', async () => {
    open(config());
    const tiles = view().rack.slice(0, 3);
    expect(await session.submit({ type: 'pass', seat: 1, tiles, blind: 0 })).toMatchObject({ ok: false });
    expect(await session.submit({ type: 'closeCallWindow', tile: 1 } as never)).toMatchObject({ ok: false });
    expect(view().phase.type).toBe('charleston');
  });
});

describe('bots', () => {
  it('get ready for the card in play, until the session is disposed', () => {
    const settings = config();
    session = createSession(settings);
    expect(preparing).toHaveLength(1);
    expect(preparing[0]).toBe(settings.card);
    session.dispose();
    expect(preparing).toEqual([]);
  });

  it('do not get ready for a table of local humans', () => {
    session = createSession(config({ players: [human('Ann'), human('Bea'), human('Cat'), human('Dee')] }));
    expect(preparing).toEqual([]);
  });
});

describe('pacing', () => {
  it.each(['fast', 'normal', 'slow'] as const)('bots think at %s speed, with some jitter', async (speed) => {
    open(config({ speed }));
    const ready = () => events().filter((e) => e.type === 'submitted').length;
    const delay = BOT_DELAY_MS[speed] * 0.6;
    await advance(delay * 0.7);
    expect(ready()).toBe(0);
    await advance(delay * 0.6);
    expect(ready()).toBe(3);
  });

  it('takes about half a second, a second and a half and three and a half to move', () => {
    expect([BOT_DELAY_MS.fast, BOT_DELAY_MS.normal, BOT_DELAY_MS.slow]).toEqual([500, 1500, 3500]);
  });

  it.each(['fast', 'normal', 'slow'] as const)('rests on a discard at %s speed before the game moves on', async (speed) => {
    open(config({ speed }));
    for (let i = 0; i < 2; i++) {
      await play(session);
      await advance(10_000);
    }
    await play(session); // nobody can use it
    await advance(DISCARD_BEAT_MS[speed] * 0.7);
    expect(phase().type).toBe('callWindow');
    await advance(DISCARD_BEAT_MS[speed] * 0.6);
    expect(phase().type).not.toBe('callWindow');
  });

  it('takes a new speed in mid-game from the next move on', async () => {
    open(config({ speed: 'slow' }));
    session.setSpeed('fast');
    await play(session);
    expect(session.getSnapshot().speed).toBe('fast');
    expect(session.save().config.speed).toBe('fast');
  });

  it('needs no waiting at instant speed', async () => {
    open(config({ speed: 'instant' }));
    await advance(1);
    expect(events().filter((e) => e.type === 'submitted')).toHaveLength(3);
  });

  it('stops while paused and carries on afterwards', async () => {
    open(config());
    session.setPaused(true);
    await advance(60_000);
    expect(events().filter((e) => e.type === 'submitted')).toHaveLength(0);
    expect(await session.submit({ type: 'pass', seat: 0, tiles: view().rack.slice(0, 3), blind: 0 })).toMatchObject({
      ok: false,
    });
    session.setPaused(false);
    await advance(2000);
    expect(events().filter((e) => e.type === 'submitted')).toHaveLength(3);
  });
});

describe('call window', () => {
  const discardFirst = () => play(session);

  it('closes after a short pause, with no countdown, when nobody can use the tile', async () => {
    open(config());
    await toFirstTurn();
    await discardFirst();
    expect(phase().type).toBe('callWindow');
    expect(session.getSnapshot().timer).toBeNull();
    await advance(BOT_DELAY_MS.normal * 0.7);
    expect(phase().type).toBe('callWindow');
    await advance(BOT_DELAY_MS.normal * 0.6);
    expect(phase().type).not.toBe('callWindow');
  });

  /** A bot (seat 1) discards and the human may claim it. */
  async function offered(patch = {}) {
    script.eligible = (by) => (by === 1 ? [0] : []);
    open(config(patch));
    await toFirstTurn();
    await discardFirst();
    for (let i = 0; i < 100 && !session.getSnapshot().view?.legal.some((l) => l.type === 'claim'); i++) {
      await advance(100);
    }
    expect(phase()).toMatchObject({ type: 'callWindow', discarder: 1 });
  }

  it('counts a timeout as a pass', async () => {
    await offered();
    const { timer } = session.getSnapshot();
    expect(timer?.durationMs).toBe(5000);
    await advance(timer!.endsAt - Date.now() - 1);
    expect(phase().type).toBe('callWindow');
    await advance(2);
    expect(phase().type).not.toBe('callWindow');
  });

  it('waits for ever with no timer', async () => {
    await offered({ callTimerMs: null });
    expect(session.getSnapshot().timer).toBeNull();
    await advance(600_000);
    expect(phase().type).toBe('callWindow');
    await play(session);
    expect(phase().type).not.toBe('callWindow');
  });

  it('stops an open countdown when the player asks to be waited for, and starts one when they stop asking', async () => {
    await offered();
    await advance(2000);
    session.setCallTimer(null);
    expect(session.getSnapshot().timer).toBeNull();
    expect(session.save().config.callTimerMs).toBeNull();
    await advance(600_000);
    expect(phase().type).toBe('callWindow');
    session.setCallTimer(20_000);
    const { timer } = session.getSnapshot();
    expect(timer?.durationMs).toBe(20_000);
    await advance(19_999);
    expect(phase().type).toBe('callWindow');
    await advance(2);
    expect(phase().type).not.toBe('callWindow');
  });

  it('keeps the clock stopped for a player who is building a claim', async () => {
    await offered();
    session.holdTimer();
    session.setCallTimer(20_000);
    expect(session.getSnapshot().timer).toBeNull();
    await advance(600_000);
    expect(phase().type).toBe('callWindow');
  });

  it('stops counting down once the player starts to call', async () => {
    await offered();
    session.holdTimer();
    expect(session.getSnapshot().timer).toBeNull();
    await advance(600_000);
    expect(phase().type).toBe('callWindow');
  });

  it('keeps the remaining time across a pause', async () => {
    await offered();
    await advance(2000);
    session.setPaused(true);
    await advance(60_000);
    session.setPaused(false);
    const left = session.getSnapshot().timer!.endsAt - Date.now();
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(3000);
    await advance(left + 1);
    expect(phase().type).not.toBe('callWindow');
  });

  it('lets the claim win', async () => {
    await offered();
    await play(session, { type: 'claim', seat: 0, claim: { type: 'mahjong' } });
    await advance(0);
    expect(phase().type).toBe('gameOver');
    expect(session.getSnapshot().history).toEqual([
      { gameNumber: 1, winner: 0, handId: 'evens-pungs', value: 25, deltas: [100, -50, -25, -25] },
    ]);
  });
});

describe('controllers', () => {
  const answering = (make: SeatController['requestAction']): SeatController => ({ kind: 'bot', requestAction: make });

  it('asks again after an illegal answer and then plays the fallback', async () => {
    const asked = vi.fn(async () => ({ type: 'draw' as const, seat: 1 as const }));
    open(config(), { controllers: { 1: answering(asked) } });
    await advance(0);
    expect(asked).toHaveBeenCalledTimes(3);
    expect(events().filter((e) => e.type === 'submitted' && e.seat === 1)).toHaveLength(1);
  });

  it('survives a controller that fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open(config(), {
      controllers: {
        1: answering(() => Promise.reject(new Error('no'))),
        2: answering(() => {
          throw new Error('no');
        }),
      },
    });
    await advance(2000);
    expect(events().filter((e) => e.type === 'submitted')).toHaveLength(3);
  });

  it('plays for a remote player who dropped out, and sends them only their own view', async () => {
    const seen: TableUpdate[] = [];
    let aborted = false;
    const remote: SeatController = {
      kind: 'remote',
      requestAction: (_request, signal) =>
        new Promise(() => signal.addEventListener('abort', () => (aborted = true))),
      onUpdate: (u) => seen.push(u),
    };
    open(config({ players: [config().players[0], { kind: 'remote', name: 'Rae' }, bot('Cy'), bot('Di')] }), {
      controllers: { 1: remote },
    });
    await advance(10_000);
    expect(events().filter((e) => e.type === 'submitted')).toHaveLength(2);
    session.setConnected(1, false);
    await advance(2000);
    expect(aborted).toBe(true);
    expect(events().filter((e) => e.type === 'submitted')).toHaveLength(3);
    expect(session.getSnapshot().players[1].connected).toBe(false);
    for (const update of seen) {
      expect(update.snapshot.viewer).toBe(1);
      expect(update.snapshot.view?.seat).toBe(1);
      for (const e of update.events) if (e.type === 'dealt') expect(e.racks.filter(Boolean)).toHaveLength(1);
    }
    // Remote games are never saved.
    expect(localStorage.getItem('amj.game.v1')).toBeNull();
  });

  it('needs a controller for every remote player', () => {
    expect(() => createSession(config({ players: [bot('a'), { kind: 'remote', name: 'r' }, bot('c'), bot('d')] }))).toThrow();
  });
});

describe('match', () => {
  async function playOut() {
    for (let i = 0; i < 200 && phase().type !== 'gameOver'; i++) {
      const legal = session.getSnapshot().view?.legal ?? [];
      if (legal.length) await play(session);
      await advance(2000);
    }
    expect(phase().type).toBe('gameOver');
  }

  it('rotates the dealer and keeps the tally', async () => {
    const actions: GameState[] = [];
    open(config({ speed: 'instant' }), { onAction: (_a, state) => actions.push(state) });
    await playOut();
    expect(actions.length).toBeGreaterThan(10);
    expect(session.getSnapshot().history).toHaveLength(1);
    session.nextGame();
    const snapshot = session.getSnapshot();
    expect(snapshot.gameNumber).toBe(2);
    expect(snapshot.playerAtSeat).toEqual([1, 2, 3, 0]);
    expect(snapshot.players[0].seat).toBe(3);
    expect(snapshot.view?.seat).toBe(3);
    expect(snapshot.history).toHaveLength(1);
    await playOut();
    expect(session.getSnapshot().history).toHaveLength(2);
  });

  it('gives each bot one temper per game', async () => {
    const seen = new Set<string | undefined>();
    bots.choose = (ctx) => (seen.add(ctx.temper), fallbackAction(ctx.view));
    open(config({ speed: 'instant' }));
    await playOut();
    expect([...seen].sort()).toEqual(['test:1:bot:1', 'test:1:bot:2', 'test:1:bot:3']);
    // Nothing a screen receives gives it away.
    expect(JSON.stringify([session.getSnapshot(), updates])).not.toContain(':bot:');
    seen.clear();
    session.nextGame();
    await playOut();
    expect([...seen].sort()).toEqual(['test:2:bot:1', 'test:2:bot:2', 'test:2:bot:3']);
  });

  it('lets East stay after a wall game if the house says so', async () => {
    open(config({ speed: 'instant', rules: { ...config().rules, dealerStaysOnWallGame: true } }));
    await playOut();
    session.nextGame();
    expect(session.getSnapshot().playerAtSeat).toEqual([0, 1, 2, 3]);
  });

  it('draws for the player, or waits for a tap on the wall', async () => {
    script.wallSize = 8;
    open(config({ speed: 'instant', autoDraw: false }));
    await toFirstTurn();
    await play(session);
    for (let i = 0; i < 20 && !session.getSnapshot().view?.legal.length; i++) await advance(10);
    expect(view().legal).toEqual([{ type: 'draw' }]);
    await advance(60_000);
    expect(phase().type).toBe('draw');
    await play(session);
    expect(phase().type).toBe('turn');
  });
});
