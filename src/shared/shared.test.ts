import { describe, expect, it } from 'vitest';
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
  it('keeps "wait for me" and drops unknown choices', () => {
    expect(parseSettings({ callTimerMs: null }).callTimerMs).toBeNull();
    expect(parseSettings({ callTimerMs: 3000 }).callTimerMs).toBe(3000);
    expect(parseSettings({ callTimerMs: 17 }).callTimerMs).toBe(DEFAULT_SETTINGS.callTimerMs);
    expect(parseSettings({ botSpeed: 'ludicrous', botDifficulty: 'expert', animationSpeed: 4 })).toEqual({
      ...DEFAULT_SETTINGS,
      botDifficulty: 'expert',
    });
  });
});

describe('storage', () => {
  it('never throws when localStorage is unusable', () => {
    expect(loadJson(STORAGE_KEYS.stats)).toBeNull();
    expect(() => saveJson(STORAGE_KEYS.stats, {})).not.toThrow();
  });
});
