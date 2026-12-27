/** Speed and call time set on the settings screen reach the game on the table, resumed ones too. Real session. */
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

/** A game saved with a slow speed and a 5 s countdown, as an older version of the app left it. */
function leaveASave(): void {
  const session = createSession(config({ speed: 'slow', callTimerMs: 5000 }), { persist: false });
  session.start();
  writeSavedSession(session.save());
  session.dispose();
}

describe('settings and the game in progress', () => {
  it('a changed speed and countdown apply at once', async () => {
    expect(game.startGame(config({ seed: 'live', callTimerMs: null }) as never, false)).toEqual({ ok: true });
    game.getActiveGame()!.start();
    updateSettings({ botSpeed: 'fast', callWait: false });
    expect(running().getSnapshot().speed).toBe('fast');
    await advance(1000);
    expect(saved()).toMatchObject({ speed: 'fast', callTimerMs: 6000 });
    updateSettings({ callWait: true });
    await advance(1000);
    expect(saved()).toMatchObject({ speed: 'fast', callTimerMs: null });
  });

  it('a resumed game takes the settings as they are now', async () => {
    leaveASave();
    updateSettings({ botSpeed: 'normal' });
    expect(game.resumeGame(false)).toEqual({ ok: true });
    game.getActiveGame()!.start();
    expect(running().getSnapshot().speed).toBe('normal');
    await advance(1000);
    expect(saved()).toMatchObject({ speed: 'normal', callTimerMs: null });
  });

  it.each(['fast', 'slow'] as const)('a resumed %s game counts down for as long as that speed says', async (botSpeed) => {
    leaveASave();
    updateSettings({ botSpeed, callWait: false });
    game.resumeGame(false);
    game.getActiveGame()!.start();
    await advance(1000);
    expect(saved()).toMatchObject({ speed: botSpeed, callTimerMs: botSpeed === 'fast' ? 6000 : 20_000 });
  });
});
