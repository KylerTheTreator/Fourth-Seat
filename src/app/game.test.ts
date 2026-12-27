import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_CARD } from '../card/fixtures';
import type { GameRecord, SavedSession, SessionConfig, TableSnapshot } from '../session/types';
import { DEFAULT_SETTINGS } from '../shared';
import { defaultChoices, buildSessionConfig } from './newGame';

const session = vi.hoisted(() => ({
  createSession: vi.fn(),
  restoreSession: vi.fn(),
  loadSavedSession: vi.fn(),
  clearSavedSession: vi.fn(),
  replayOf: vi.fn(() => null),
}));
vi.mock('../session', async (original) => ({ ...(await original<object>()), ...session }));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
  removeItem: (key: string) => store.delete(key),
});

const config = buildSessionConfig({
  mode: 'bots',
  choices: defaultChoices(DEFAULT_SETTINGS),
  card: EXAMPLE_CARD,
  settings: DEFAULT_SETTINGS,
  seed: 'seed-1',
});

function fakeSession(setup: SessionConfig, history: GameRecord[] = []) {
  const listeners: (() => void)[] = [];
  const state = {
    history,
    paused: false,
    gameNumber: 1,
    card: setup.card,
    table: { phase: { type: 'charleston' }, wallCount: 99 },
    players: setup.players.map((p) => ({ name: p.name, kind: p.kind, ...(p.kind === 'bot' && { difficulty: p.difficulty }) })),
  };
  return {
    state,
    finish(record: GameRecord) {
      state.history = [...state.history, record];
      listeners.forEach((l) => l());
    },
    getSnapshot: () => state as unknown as TableSnapshot,
    subscribe: (listener: () => void) => listeners.push(listener),
    save: vi.fn(),
    start: vi.fn(),
    dispose: vi.fn(),
    setPaused: vi.fn((paused: boolean) => (state.paused = paused)),
  };
}

const record = (gameNumber: number): GameRecord => ({
  gameNumber,
  winner: 0,
  handId: 'evens-pungs',
  value: 25,
  deltas: [100, -50, -25, -25],
});
const stats = () => JSON.parse(store.get('amj.stats.v1') ?? 'null');

const game = await import('./game');

beforeEach(() => {
  game.endGame();
  store.clear();
  vi.clearAllMocks();
});

describe('game wiring', () => {
  it('clears the old save and deals once, only when the table starts it', () => {
    const fake = fakeSession(config);
    session.createSession.mockReturnValue(fake);
    expect(game.startGame(config, true)).toEqual({ ok: true });
    expect(session.clearSavedSession).not.toHaveBeenCalled();
    game.getActiveGame()!.start();
    game.getActiveGame()!.start();
    expect(fake.start).toHaveBeenCalledTimes(1);
    expect(session.clearSavedSession).toHaveBeenCalledTimes(1);
    expect(game.resumeSummary()).toEqual({ line: 'vs 3 bots · in the Charleston' });
  });

  it('keeps the save and reports a message when the session cannot be created', () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    session.createSession.mockImplementation(() => {
      throw new Error('TODO');
    });
    expect(game.startGame(config, false)).toMatchObject({ ok: false });
    expect(game.getActiveGame()).toBeNull();
    expect(session.clearSavedSession).not.toHaveBeenCalled();
  });

  it('records each finished game once, skipping those from before a restore', () => {
    const fake = fakeSession(config, [record(1)]);
    const intact = { options: { card: EXAMPLE_CARD }, phase: { type: 'turn' }, seats: [] };
    session.loadSavedSession.mockReturnValue({ seed: 'seed-1', config, history: [record(1)], game: intact } as unknown as SavedSession);
    session.restoreSession.mockReturnValue(fake);
    expect(game.resumeGame()).toEqual({ ok: true });
    fake.finish(record(2));
    fake.finish(record(3));
    expect(stats()).toMatchObject({ gamesPlayed: 2, gamesWon: 2, sessions: [{ id: 'seed-1', games: 2 }] });
    expect(stats().people).toEqual({ You: { games: 2, wins: 2, points: 200 } });
  });

  it('pauses while off screen without undoing a pause the player chose', () => {
    const fake = fakeSession(config);
    session.createSession.mockReturnValue(fake);
    game.startGame(config, false);
    const active = game.getActiveGame()!;
    active.suspend();
    active.unsuspend();
    expect(fake.setPaused.mock.calls).toEqual([[true], [false]]);
    fake.state.paused = true;
    active.suspend();
    active.unsuspend();
    expect(fake.setPaused).toHaveBeenCalledTimes(2);
    game.endGame();
    expect(fake.dispose).toHaveBeenCalled();
  });
});
