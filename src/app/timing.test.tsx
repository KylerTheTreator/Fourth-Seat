/** The time to call set on the settings screen reach the game on the table, resumed ones too. Real session. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeSavedSession } from '../session/persistence';
import { createSession } from '../session';
import { advance, config, store, useMemoryStorage } from '../session/testing/helpers';
import { resetSettings, updateSettings } from '../shared';
import * as game from './game';

const saved = () => JSON.parse(store.get('amj.game.v1')!).config;
const running = () => game.getActiveGame()!.client;

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
  resetSettings();
});
afterEach(() => {
  game.endGame();
  vi.useRealTimers();
});

/** A game saved with a 6 s countdown and a bot speed, as an older version of the app left it. */
function leaveASave(): void {
  const session = createSession(config({ callTimerMs: 6000 }), { persist: false });
  session.start();
  const saved = session.save();
  writeSavedSession({ ...saved, config: { ...saved.config, speed: 'slow' } as typeof saved.config });
  session.dispose();
}

describe('settings and the game in progress', () => {
  it('a changed time to call applies at once', async () => {
    expect(game.startGame(config({ seed: 'live', callTimerMs: 5000 }) as never, false)).toEqual({ ok: true });
    game.getActiveGame()!.start();
    updateSettings({ callTime: 'fast' });
    expect(running().getSnapshot().callTimerMs).toBe(2000);
    await advance(1000);
    expect(saved()).toMatchObject({ callTimerMs: 2000 });
    updateSettings({ callTime: 'none' });
    await advance(1000);
    expect(saved()).toMatchObject({ callTimerMs: null });
  });

  it.each([['fast', 2000], ['slow', 10_000], ['none', null]] as const)('a resumed game takes the setting as it is now: %s', async (callTime, ms) => {
    leaveASave();
    updateSettings({ callTime });
    expect(game.resumeGame()).toEqual({ ok: true });
    game.getActiveGame()!.start();
    expect(running().getSnapshot().callTimerMs).toBe(ms);
    await advance(1000);
    expect(saved()).toMatchObject({ callTimerMs: ms });
  });
});
