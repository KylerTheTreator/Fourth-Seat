import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Seat } from '../core';
import type { GameState } from '../engine/types';
import { createSession } from './index';
import type { GameSession, SeatController, TableUpdate } from './index';
import { BEAT_MS, RESUME_MIN_MS } from './timing';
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
  it('gives every bot the same short beat, whatever it decides', async () => {
    open(config());
    const ready = () => events().filter((e) => e.type === 'submitted').length;
    await advance(BEAT_MS - 1);
    expect(ready()).toBe(0);
    await advance(1);
    expect(ready()).toBe(3);
    expect(BEAT_MS).toBeGreaterThanOrEqual(300);
    expect(BEAT_MS).toBeLessThanOrEqual(400);
  });

  it('counts the time a decision takes as part of the beat', async () => {
    bots.choose = (ctx) => {
      // As a slow phone would: the clock moves on while the bot decides.
      vi.setSystemTime(Date.now() + 40 * ctx.view.seat);
      return fallbackAction(ctx.view);
    };
    open(config());
    const from = Date.now();
    await advance(BEAT_MS);
    expect(events().filter((e) => e.type === 'submitted')).toHaveLength(3);
    expect(Date.now() - from).toBeLessThan(BEAT_MS * 2);
  });

  it('does not wait after the player’s own discard, whether or not a bot can use it', async () => {
    for (const eligible of [[], [2]] as const) {
      script.eligible = (by) => (by === 0 ? [...eligible] : []);
      open(config());
      await toFirstTurn();
      await play(session);
      expect(phase()).toMatchObject({ type: 'callWindow', discarder: 0 });
      expect(session.getSnapshot()).toMatchObject({ timer: null, callWait: null });
      await advance(BEAT_MS - 1);
      expect(phase().type).toBe('callWindow');
      await advance(1);
      expect(phase().type).toBe('draw');
      session.dispose();
    }
  });

  it('draws and discards one beat apart', async () => {
    open(config());
    await toFirstTurn();
    await play(session);
    await advance(BEAT_MS);
    expect(phase()).toMatchObject({ type: 'draw', seat: 1 });
    await advance(BEAT_MS);
    expect(phase()).toMatchObject({ type: 'turn', seat: 1 });
    await advance(BEAT_MS);
    expect(phase()).toMatchObject({ type: 'callWindow', discarder: 1 });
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

describe('the wait after another player’s discard', () => {
  /** A bot (seat 1) has just discarded; `eligible` can use the tile. */
  async function offered(patch = {}, eligible: Seat[] = [0]) {
    script.eligible = (by) => (by === 1 ? eligible : []);
    open(config(patch));
    await toFirstTurn();
    await play(session);
    await advance(BEAT_MS * 3);
    expect(phase()).toMatchObject({ type: 'callWindow', discarder: 1 });
  }
  const wait = () => session.getSnapshot().callWait;
  const left = () => session.getSnapshot().timer!.endsAt - Date.now();
  const waiting = () => {
    const now = phase();
    return now.type === 'callWindow' && now.discarder === 1;
  };
  /** What the discarded tile would make. */
  const pung = () => {
    const { discards } = session.getSnapshot().table;
    const tiles = view().rack.slice(0, 2);
    return { tile: discards[discards.length - 1].tile, claim: { type: 'expose' as const, tiles } };
  };

  /** The bots' answers take no time, but a few turns of the clock. */
  const SETTLE = 5;

  it.each([2000, 5000, 10_000])('lasts %i ms, whether or not the player can use the tile', async (callTimerMs) => {
    for (const eligible of [[], [0]] as Seat[][]) {
      await offered({ callTimerMs }, eligible);
      expect(session.getSnapshot().timer?.durationMs).toBe(callTimerMs);
      expect(left()).toBe(callTimerMs);
      await advance(callTimerMs - 1);
      expect(waiting()).toBe(true);
      await advance(SETTLE);
      expect(waiting()).toBe(false);
      session.dispose();
    }
  });

  it('looks the same on a tile the player can and cannot use, but for what Call would show', async () => {
    const look = async (eligible: Seat[]) => {
      await offered({}, eligible);
      const { view: mine, timer, ...rest } = session.getSnapshot();
      const seen = { ...rest, card: null, legal: mine!.legal.map((l) => l.type), mine: mine!.phase, durationMs: timer!.durationMs, left: left() };
      session.dispose();
      return seen;
    };
    expect(await look([0])).toEqual(await look([]));
  });

  it('ends at once when the player passes, also on a tile they cannot use', async () => {
    for (const eligible of [[], [0]] as Seat[][]) {
      await offered({}, eligible);
      await play(session, { type: 'claim', seat: 0, claim: { type: 'pass' } });
      expect(waiting()).toBe(false);
      session.dispose();
    }
  });

  it('with no limit lasts until the player passes', async () => {
    await offered({ callTimerMs: null }, []);
    expect(session.getSnapshot().timer).toBeNull();
    await advance(600_000);
    expect(waiting()).toBe(true);
    await play(session);
    expect(waiting()).toBe(false);
  });

  it('shows a bot’s call only when the wait is over', async () => {
    bots.choose = (ctx) =>
      ctx.view.phase.type === 'callWindow'
        ? { type: 'claim', seat: ctx.view.seat, claim: { type: 'expose', tiles: ctx.view.rack.slice(0, 2) } }
        : fallbackAction(ctx.view);
    await offered({}, [3]);
    await advance(4999);
    expect(events().some((e) => e.type === 'exposed')).toBe(false);
    await advance(SETTLE);
    expect(events().find((e) => e.type === 'exposed')).toMatchObject({ seat: 3 });
  });

  it('hears everyone out: a bot’s Mahjong beats the player’s pung', async () => {
    bots.choose = (ctx) =>
      ctx.view.phase.type === 'callWindow' ? { type: 'claim', seat: ctx.view.seat, claim: { type: 'mahjong' } } : fallbackAction(ctx.view);
    await offered({}, [0, 3]);
    session.startCall();
    await play(session, { type: 'claim', seat: 0, claim: pung().claim });
    await advance(0);
    expect(session.getSnapshot().history[0]).toMatchObject({ winner: 3 });
  });

  it('stands still while the player chooses, and goes on with what was left of it', async () => {
    await offered();
    await advance(1000);
    session.startCall();
    expect(session.getSnapshot()).toMatchObject({ timer: null, callWait: { choosing: true, held: true, spent: false } });
    await advance(600_000);
    expect(waiting()).toBe(true);
    session.cancelCall();
    expect(wait()).toEqual({ choosing: false, held: false, spent: false });
    expect(left()).toBe(4000);
    await advance(3999);
    expect(waiting()).toBe(true);
    await advance(SETTLE);
    expect(waiting()).toBe(false);
  });

  it('gives at least two seconds after "never mind"', async () => {
    await offered();
    await advance(4900);
    session.startCall();
    session.cancelCall();
    expect(left()).toBe(RESUME_MIN_MS);
    await advance(RESUME_MIN_MS - 1);
    expect(waiting()).toBe(true);
    await advance(SETTLE);
    expect(waiting()).toBe(false);
  });

  it('puts the tiles on the table as soon as the call is confirmed, for good', async () => {
    await offered();
    session.startCall();
    const { tile, claim } = pung();
    await play(session, { type: 'claim', seat: 0, claim });
    expect(events().find((e) => e.type === 'exposed')).toMatchObject({ seat: 0, exposure: { claimed: tile } });
    expect(phase()).toMatchObject({ type: 'turn', seat: 0, after: 'call' });
    session.cancelCall();
    expect(phase()).toMatchObject({ type: 'turn', seat: 0, after: 'call' });
  });

  it('lets Mahjong win', async () => {
    await offered();
    session.startCall();
    await play(session, { type: 'claim', seat: 0, claim: { type: 'mahjong' } });
    await advance(0);
    expect(phase().type).toBe('gameOver');
    expect(session.getSnapshot().history).toEqual([
      { gameNumber: 1, winner: 0, handId: 'evens-pungs', value: 25, deltas: [100, -50, -25, -25] },
    ]);
  });

  it('refuses a claim that is not possible and keeps waiting', async () => {
    await offered({}, []);
    session.startCall();
    expect(await session.submit({ type: 'claim', seat: 0, claim: { type: 'mahjong' } })).toMatchObject({ ok: false });
    expect(waiting()).toBe(true);
    expect(wait()).toMatchObject({ choosing: true });
  });

  it('takes a new time to call at once', async () => {
    await offered();
    await advance(2000);
    session.setCallTimer(null);
    expect(session.getSnapshot()).toMatchObject({ timer: null, callTimerMs: null });
    expect(session.save().config.callTimerMs).toBeNull();
    await advance(600_000);
    expect(waiting()).toBe(true);
    session.setCallTimer(10_000);
    expect(left()).toBe(10_000);
    await advance(9999);
    expect(waiting()).toBe(true);
    await advance(SETTLE);
    expect(waiting()).toBe(false);
  });

  it('does not start a new clock under a player who is choosing', async () => {
    await offered();
    session.startCall();
    session.setCallTimer(10_000);
    expect(session.getSnapshot().timer).toBeNull();
    await advance(600_000);
    expect(waiting()).toBe(true);
    session.cancelCall();
    expect(left()).toBe(10_000);
  });

  it('keeps the remaining time across a pause, also a pause while choosing', async () => {
    await offered();
    await advance(1000);
    session.setPaused(true);
    await advance(60_000);
    session.setPaused(false);
    expect(left()).toBe(4000);
    session.startCall();
    session.setPaused(true);
    await advance(60_000);
    session.setPaused(false);
    expect(wait()).toMatchObject({ choosing: true });
    session.cancelCall();
    expect(left()).toBe(4000);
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
    open(config({ beatMs: 0 }), { onAction: (_a, state) => actions.push(state) });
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
    open(config({ beatMs: 0 }));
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
    open(config({ beatMs: 0, rules: { ...config().rules, dealerStaysOnWallGame: true } }));
    await playOut();
    session.nextGame();
    expect(session.getSnapshot().playerAtSeat).toEqual([0, 1, 2, 3]);
  });

  it('draws for the player, or waits for a tap on the wall', async () => {
    script.wallSize = 8;
    open(config({ beatMs: 0, autoDraw: false }));
    await toFirstTurn();
    for (let i = 0; i < 20 && phase().type !== 'draw'; i++) {
      await play(session);
      await advance(10);
    }
    expect(view().legal).toEqual([{ type: 'draw' }]);
    await advance(60_000);
    expect(phase().type).toBe('draw');
    await play(session);
    expect(phase().type).toBe('turn');
  });
});
