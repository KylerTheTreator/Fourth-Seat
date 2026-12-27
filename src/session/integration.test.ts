/** The session with the real engine, card and bots. */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fallbackAction } from '../bots';
import type { BotDifficulty } from '../bots/types';
import { BUNDLED_CARDS } from '../card';
import { createSession, loadSavedSession, restoreSession } from './index';
import type { GameSession, PlayerIndex, PlayerSetup, SeatController, SessionConfig, TableSnapshot } from './index';
import { advance, bot, config, human, useMemoryStorage } from './testing/helpers';
import { pilot } from './testing/pilot';

/** Every decision the real bots make, to catch refused ones (the session would quietly retry) and slow ones. */
const spy = vi.hoisted(() => ({
  now: performance.now.bind(performance),
  /** The last decision per seat, until it is accepted or the game moves on without it. */
  open: new Map<number, { at: string; action: unknown }>(),
  /** Answers after which the same seat was asked the same thing again. */
  refused: [] as unknown[],
  decisions: 0,
  slowestMs: 0,
}));
vi.mock('../bots', async (load) => {
  const real = await load<typeof import('../bots')>();
  return {
    ...real,
    decideBot: (ctx: Parameters<typeof real.decideBot>[0]) => {
      const start = spy.now();
      const decision = real.decideBot(ctx);
      spy.slowestMs = Math.max(spy.slowestMs, spy.now() - start);
      spy.decisions++;
      const { seat, eventCount, phase } = ctx.view;
      const at = `${eventCount}:${phase.type}`;
      const before = spy.open.get(seat);
      if (before?.at === at) spy.refused.push(before.action);
      spy.open.set(seat, { at, action: decision.action });
      return decision;
    },
  };
});

const card = BUNDLED_CARDS[0];
const level = (name: string, difficulty: BotDifficulty): PlayerSetup => ({ kind: 'bot', name, difficulty });
const BOTS: SessionConfig['players'] = [
  level('Al', 'beginner'), level('Bo', 'intermediate'), level('Cy', 'expert'), level('Di', 'expert'),
];
const accepted = (action: unknown): void => {
  for (const [seat, { action: waiting }] of spy.open) if (waiting === action) spy.open.delete(seat);
};
let session: GameSession;
let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
  spy.open.clear();
  spy.refused.length = 0;
  errors = vi.spyOn(console, 'error');
});
afterEach(() => {
  session.dispose();
  expect(errors).not.toHaveBeenCalled();
  expect(spy.refused, 'bot actions the engine refused').toEqual([]);
  errors.mockRestore();
  vi.useRealTimers();
});

const over = () => session.getSnapshot().table.phase.type === 'gameOver';

describe('four bots', () => {
  it.each(['bots-1', 'bots-2', 'bots-3'])('plays a match at instant speed without hanging (%s)', async (seed) => {
    session = createSession(config({ card, players: BOTS, speed: 'instant', seed }), { onAction: accepted });
    session.start();
    for (let game = 1; game <= 4; game++) {
      for (let i = 0; i < 100 && !over(); i++) await advance(1000);
      expect(over(), `game ${game} finished`).toBe(true);
      const snapshot = session.getSnapshot();
      expect(snapshot.history).toHaveLength(game);
      expect(snapshot.players.reduce((sum, p) => sum + p.score, 0)).toBe(0);
      session.nextGame();
    }
  }, 300_000);

  it('can be saved and resumed at any point', async () => {
    let moves = 0;
    let resumed = 0;
    const onAction = (action: unknown) => {
      accepted(action);
      moves++;
    };
    session = createSession(config({ card, players: BOTS, speed: 'normal', seed: 'resume' }), { onAction });
    session.start();
    for (let i = 0; i < 2000 && !over(); i++) {
      const before = moves;
      await advance(400);
      if (moves === before || i % 7 !== 0) continue;
      // Moves decided but not made yet, while the bots still seem to think, go with the old session.
      spy.open.clear();
      const saved = loadSavedSession();
      expect(saved, `save after ${moves} moves`).not.toBeNull();
      session.dispose();
      session = restoreSession(saved!, { onAction });
      session.start();
      resumed++;
    }
    expect(over()).toBe(true);
    expect(resumed).toBeGreaterThan(5);
    expect(loadSavedSession()?.history).toHaveLength(1);
  }, 300_000);

  it('manual dead hands and strict Mahjong do not stall', async () => {
    const rules = { ...config().rules, deadHandMode: 'manual' as const, mahjongMode: 'strict' as const };
    session = createSession(config({ card, players: BOTS, rules, speed: 'instant', seed: 'manual' }), {
      onAction: accepted,
    });
    session.start();
    for (let i = 0; i < 100 && !over(); i++) await advance(1000);
    expect(over()).toBe(true);
  }, 300_000);
});

describe('EC-47: after a wall game', () => {
  /** Nobody ever calls, so the wall runs out. */
  const quiet: SeatController = { kind: 'bot', requestAction: async ({ view }) => fallbackAction(view) };
  const controllers: Record<PlayerIndex, SeatController> = { 0: quiet, 1: quiet, 2: quiet, 3: quiet };

  it.each([
    [false, [1, 2, 3, 0]],
    [true, [0, 1, 2, 3]],
  ])('nobody pays and East moves on (dealerStaysOnWallGame: %s)', async (dealerStaysOnWallGame, seats) => {
    const rules = { ...config().rules, dealerStaysOnWallGame };
    session = createSession(config({ card, players: BOTS, rules, speed: 'instant' }), { controllers });
    session.start();
    for (let i = 0; i < 100 && !over(); i++) await advance(1000);
    expect(session.getSnapshot().table.phase).toMatchObject({ type: 'gameOver', result: { type: 'wall' } });
    expect(session.getSnapshot().history).toEqual([
      { gameNumber: 1, winner: null, handId: null, value: 0, deltas: [0, 0, 0, 0] },
    ]);
    session.nextGame();
    expect(session.getSnapshot().playerAtSeat).toEqual(seats);
    expect(session.getSnapshot().gameNumber).toBe(2);
  });
});

describe('pass-and-play with scripted humans', () => {
  const two: SessionConfig['players'] = [human('Ann'), level('Cy', 'expert'), human('Bea'), bot('Di')];
  const three: SessionConfig['players'] = [human('Ann'), human('Bea'), bot('Cy'), human('Dee')];

  function expectNoRack(snapshot: TableSnapshot) {
    expect(snapshot.view).toBeNull();
    if (snapshot.table.phase.type !== 'gameOver') expect(JSON.stringify(snapshot)).not.toContain('"rack":');
  }

  it.each([
    ['party-1', two],
    ['party-2', two],
    ['party-3', three],
  ])('finishes a game (%s), showing one rack at a time', async (seed, players) => {
    session = createSession(config({ card, players, seed }), { onAction: accepted });
    const seen = new Set<string>();
    session.subscribe(() => {
      const snapshot = session.getSnapshot();
      if (snapshot.view === null) expectNoRack(snapshot);
      else expect(snapshot.players[snapshot.viewer!].seat).toBe(snapshot.view.seat);
    });
    session.onUpdate(({ seat, events }) => {
      for (const e of events) {
        if (e.type === 'dealt') expect(e.racks.filter((r, s) => r && s !== seat)).toEqual([]);
        if (e.type === 'drew' && e.seat !== seat) expect(e.tile).toBeNull();
      }
    });
    session.start();

    let taps = 0;
    for (let i = 0; i < 3000 && !over(); i++) {
      const snapshot = session.getSnapshot();
      if (snapshot.handoff) {
        seen.add(snapshot.handoff.reason);
        session.confirmHandoff();
      } else if (snapshot.view) {
        const action = pilot(snapshot.view);
        if (action) expect(await session.submit(action)).toEqual({ ok: true });
        else session.hideRack();
      } else if (snapshot.claimPrompt) {
        // Everyone takes turns at saying "I want it"; otherwise let the clock run.
        if (taps++ % 3 === 0) session.requestClaim(snapshot.claimPrompt.players[0]);
        else await advance(6000);
      }
      await advance(100);
    }
    expect(over()).toBe(true);
    expect(seen).toContain('charleston');
    expect(seen).toContain('turn');
  }, 300_000);
});

afterAll(() => console.info(`${spy.decisions} bot decisions, slowest ${spy.slowestMs.toFixed(1)} ms`));
