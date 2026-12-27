import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, href, loadJson, parseHash, parseSettings, saveJson, STORAGE_KEYS } from './index';
import type { Route } from './index';

describe('routes', () => {
  it('round-trips every route', () => {
    const routes: Route[] = [
      { name: 'home' }, { name: 'newGame' }, { name: 'newGame', mode: 'party' }, { name: 'stats' }, { name: 'rules' },
      { name: 'table' }, { name: 'cards' },
      { name: 'cardEditor', cardId: 'user:a/b c' }, { name: 'importCard', code: 'x+/=' },
      { name: 'tutorial' }, { name: 'tutorial', lessonId: 'tiles' }, { name: 'settings' },
      { name: 'online' }, { name: 'online', room: 'ABCD' },
    ];
    for (const route of routes) expect(parseHash(href(route))).toEqual(route);
  });
  it('reads both forms of an invitation link', () => {
    for (const hash of ['#/join/KTRMN', '#/online/KTRMN']) expect(parseHash(hash)).toEqual({ name: 'online', room: 'KTRMN' });
  });
  it('falls back to home', () => {
    for (const hash of ['', '#', '#/nope', '#/%E0%A4%A']) expect(parseHash(hash)).toEqual({ name: 'home' });
  });
});

describe('settings', () => {
  it('ignores bad stored values', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ soundVolume: 'loud', musicVolume: true, theme: 'pink', haptics: false, extra: 1 })).toEqual({
      ...DEFAULT_SETTINGS,
      haptics: false,
    });
  });
  it('keeps sound off for whoever had switched it off', () => {
    expect(parseSettings({ sound: false }).soundVolume).toBe('off');
    expect(parseSettings({ sound: true }).soundVolume).toBe('normal');
    expect(parseSettings({ sound: false, soundVolume: 'quiet' }).soundVolume).toBe('quiet');
    expect(DEFAULT_SETTINGS.musicVolume).toBe('off');
  });
  it('waits for a lone player unless they chose a countdown, also with settings from before that switch', () => {
    const wait = (stored: unknown) => {
      const { callWait, partyCallWait } = parseSettings(stored);
      return [callWait, partyCallWait];
    };
    expect(wait({})).toEqual([true, false]);
    // 5 s was the default, saved along with anything else the player changed.
    expect(wait({ callTimerMs: 5000 })).toEqual([true, false]);
    expect(wait({ callTimerMs: 3000 })).toEqual([false, false]);
    expect(wait({ callTimerMs: 10_000 })).toEqual([false, false]);
    expect(wait({ callTimerMs: null })).toEqual([true, true]);
    // Once the new switch is stored, the old value says nothing.
    expect(wait({ callTimerMs: 3000, callWait: true, partyCallWait: false })).toEqual([true, false]);
  });
  it('drops unknown choices', () => {
    expect(parseSettings({ botSpeed: 'ludicrous', botDifficulty: 'expert', animationSpeed: 4 })).toEqual({
      ...DEFAULT_SETTINGS,
      botDifficulty: 'expert',
    });
  });
});

describe('the speed the new-game screen used to keep', () => {
  const stored = new Map<string, string>();
  const load = async (settings: object | null, newGame: object | null) => {
    stored.clear();
    if (settings) stored.set(STORAGE_KEYS.settings, JSON.stringify(settings));
    if (newGame) stored.set(STORAGE_KEYS.newGame, JSON.stringify(newGame));
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
    vi.resetModules();
    const { getSettings } = await import('./settings');
    const speed = getSettings().botSpeed;
    vi.unstubAllGlobals();
    return speed;
  };

  it('is taken over once', async () => {
    expect(await load(null, { speed: 'slow' })).toBe('slow');
    expect(JSON.parse(stored.get(STORAGE_KEYS.settings)!).botSpeed).toBe('slow');
    expect(await load({ botSpeed: 'normal', callTimerMs: 5000 }, { speed: 'fast' })).toBe('fast');
    expect(await load({ botSpeed: 'normal', callWait: true }, { speed: 'fast' })).toBe('normal');
    expect(await load(null, { speed: 'warp' })).toBe('normal');
  });
});

describe('storage', () => {
  it('never throws when localStorage is unusable', () => {
    expect(loadJson(STORAGE_KEYS.stats)).toBeNull();
    expect(() => saveJson(STORAGE_KEYS.stats, {})).not.toThrow();
  });
});
