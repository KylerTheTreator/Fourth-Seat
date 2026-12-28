import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession, loadSavedSession, playBack, replayOf, restoreSession } from './index';
import type { GameReplay, GameSession, PlayerIndex, ReplayDecision } from './index';
import { parseReplay } from './replay';
import { PARTY, SOLO, advance, config, useMemoryStorage, viewerAction } from './testing/helpers';
import type { SeatAction, SeatView } from '../engine/types';

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface Seen {
  view: SeatView;
  action: SeatAction;
}

/** Play the dullest game to its end, and note what the player saw at each of their moves. */
async function finish(session: GameSession, seen: Seen[], until = Infinity): Promise<void> {
  for (let i = 0; i < 4000; i++) {
    const { view, table } = session.getSnapshot();
    if (table.phase.type === 'gameOver' || seen.length >= until) return;
    const action = viewerAction(session);
    if (view && action && action.type !== 'draw') {
      // Everyone is asked about every discard, but passing on one they cannot use is no decision.
      const asked = view.legal.find((l) => l.type === 'claim');
      if (!asked || asked.exposures.length > 0 || asked.mahjong) seen.push({ view, action });
      await session.submit(action);
    }
    await advance(200);
  }
  throw new Error('The game does not end.');
}

function decisions(replay: GameReplay, player: PlayerIndex): ReplayDecision[] {
  return [...playBack(replay, player)].flatMap((s) => (s?.type === 'decision' ? [s.decision] : []));
}

const solo = () => createSession(config({ players: SOLO, beatMs: 0, callTimerMs: null }));

describe('records of finished games', () => {
  it('play back exactly what the player saw and did', async () => {
    const session = solo();
    session.start();
    const seen: Seen[] = [];
    await finish(session, seen);
    const replay = replayOf(session.save())!;
    const back = decisions(replay, 0);
    expect(back.map((d) => d.action)).toEqual(seen.map((s) => s.action));
    expect(back.map((d) => d.view)).toEqual(seen.map((s) => s.view));
    expect(seen.length).toBeGreaterThan(8);
    const steps = [...playBack(replay, 0)];
    const last = steps.at(-1);
    expect(last).toMatchObject({ type: 'over' });
    expect(last?.type === 'over' && last.view).toEqual(session.getSnapshot().view);
    session.dispose();
  });

  it('survive a reload in the middle of the game, and storage', async () => {
    const session = solo();
    session.start();
    const seen: Seen[] = [];
    await finish(session, seen, 6);
    await advance(1000);
    session.dispose();
    const resumed = restoreSession(loadSavedSession()!);
    resumed.start();
    await finish(resumed, seen);
    const replay = parseReplay(JSON.parse(JSON.stringify(replayOf(resumed.save()))))!;
    expect(decisions(replay, 0).map((d) => d.action)).toEqual(seen.map((s) => s.action));
    resumed.nextGame();
    expect(resumed.save().actions).toEqual([]);
    resumed.dispose();
  });

  it('there is none before the end, or when the first moves are unknown', async () => {
    const session = solo();
    session.start();
    expect(replayOf(session.save())).toBeNull();
    const { actions: _, ...old } = session.save();
    session.dispose();
    const resumed = restoreSession(old);
    resumed.start();
    await finish(resumed, []);
    expect(resumed.save().actions).toBeUndefined();
    expect(replayOf(resumed.save())).toBeNull();
    resumed.dispose();
  });

  it('a call window that ran out counts as a pass', async () => {
    const session = createSession(config({ beatMs: 0, callTimerMs: 3000, seed: 'timeout-2' }));
    session.start();
    for (let i = 0; i < 4000 && session.getSnapshot().table.phase.type !== 'gameOver'; i++) {
      const action = viewerAction(session);
      if (action && action.type !== 'draw' && action.type !== 'claim') await session.submit(action);
      await advance(500);
    }
    const back = decisions(replayOf(session.save())!, 0);
    const calls = back.filter((d) => d.view.phase.type === 'callWindow');
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toMatchObject({ timedOut: true, action: { type: 'claim', claim: { type: 'pass' } } });
    session.dispose();
  });

  it('show each player only their own view', async () => {
    const session = createSession(config({ players: PARTY, beatMs: 0, callTimerMs: null }));
    session.start();
    for (let i = 0; i < 4000 && session.getSnapshot().table.phase.type !== 'gameOver'; i++) {
      const { handoff, claimPrompt } = session.getSnapshot();
      if (handoff) session.confirmHandoff();
      else if (claimPrompt) session.closeClaims();
      else {
        const action = viewerAction(session);
        if (action) await session.submit(action);
      }
      await advance(200);
    }
    const replay = replayOf(session.save())!;
    for (const player of [0, 1] as const) {
      const back = decisions(replay, player);
      expect(back.length).toBeGreaterThan(5);
      expect(new Set(back.map((d) => d.view.seat)).size).toBe(1);
    }
    session.dispose();
  });

  it('refuse damaged data', () => {
    expect(parseReplay(null)).toBeNull();
    expect(parseReplay({ version: 1, id: 'x' })).toBeNull();
  });
});
