/** The session with the real engine, card and bots. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUNDLED_CARDS } from '../card';
import { createSession, loadSavedSession, restoreSession } from './index';
import type { GameSession, SessionConfig, TableSnapshot } from './index';
import { advance, bot, config, human, useMemoryStorage } from './testing/helpers';
import { pilot } from './testing/pilot';

// Until bots land.
vi.mock('../bots', async () => {
  const { pilot } = await import('./testing/pilot');
  return { chooseBotAction: (ctx: { view: never }) => pilot(ctx.view), fallbackAction: pilot };
});

const card = BUNDLED_CARDS[0];
const BOTS: SessionConfig['players'] = [bot('Al'), bot('Bo'), bot('Cy'), bot('Di')];
let session: GameSession;
let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
  errors = vi.spyOn(console, 'error');
});
afterEach(() => {
  session.dispose();
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
  vi.useRealTimers();
});

const over = () => session.getSnapshot().table.phase.type === 'gameOver';

describe('four bots', () => {
  it('plays match after match at instant speed without hanging', async () => {
    session = createSession(config({ card, players: BOTS, speed: 'instant', seed: 'bots' }));
    session.start();
    for (let game = 1; game <= 6; game++) {
      for (let i = 0; i < 100 && !over(); i++) await advance(1000);
      expect(over(), `game ${game} finished`).toBe(true);
      const snapshot = session.getSnapshot();
      expect(snapshot.history).toHaveLength(game);
      expect(snapshot.players.reduce((sum, p) => sum + p.score, 0)).toBe(0);
      session.nextGame();
    }
  }, 60_000);

  it('can be saved and resumed at any point', async () => {
    let moves = 0;
    let resumed = 0;
    session = createSession(config({ card, players: BOTS, speed: 'normal', seed: 'resume' }), {
      onAction: () => moves++,
    });
    session.start();
    for (let i = 0; i < 2000 && !over(); i++) {
      const before = moves;
      await advance(400);
      if (moves === before || i % 7 !== 0) continue;
      const saved = loadSavedSession();
      expect(saved, `save after ${moves} moves`).not.toBeNull();
      session.dispose();
      session = restoreSession(saved!, { onAction: () => moves++ });
      session.start();
      resumed++;
    }
    expect(over()).toBe(true);
    expect(resumed).toBeGreaterThan(5);
    expect(loadSavedSession()?.history).toHaveLength(1);
  }, 60_000);
});

describe('pass-and-play with scripted humans', () => {
  const players: SessionConfig['players'] = [human('Ann'), human('Bea'), bot('Cy'), human('Dee')];

  function expectNoRack(snapshot: TableSnapshot) {
    expect(snapshot.view).toBeNull();
    if (snapshot.table.phase.type !== 'gameOver') expect(JSON.stringify(snapshot)).not.toContain('"rack":');
  }

  it.each(['party-1', 'party-2', 'party-3'])('finishes a game (%s), showing one rack at a time', async (seed) => {
    session = createSession(config({ card, players, seed }));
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
  }, 60_000);
});
