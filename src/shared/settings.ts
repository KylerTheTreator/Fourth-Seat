/** Device-wide preferences, readable from any UI module. Owner: App team (settings screen and theme application). */
import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS, loadJson, removeKey, saveJson } from './storage';

export type SoundVolume = 'off' | 'quiet' | 'normal';

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  /** Larger tiles with bold numerals. */
  largeTiles: boolean;
  /** Show small number/letter marks in tile corners. */
  tileLabels: boolean;
  soundVolume: SoundVolume;
  /** Background music. */
  musicVolume: SoundVolume;
  haptics: boolean;
  /** true = no animation. Also respects the system prefers-reduced-motion setting. */
  reducedMotion: boolean;
  /** How fast tiles move when animation is on. The shell mirrors it as data-anim on <html>. */
  animationSpeed: 'normal' | 'fast';
  /** Starting choice on the new-game screen. Same values as BotDifficulty. */
  botDifficulty: 'beginner' | 'intermediate' | 'expert';
  /** Time to call: how long a discard waits before the next player's turn. 'none' = until I call or pass. R6.19 */
  callTime: 'fast' | 'normal' | 'slow' | 'none';
  playerName: string;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  theme: 'system',
  largeTiles: false,
  tileLabels: true,
  soundVolume: 'normal',
  musicVolume: 'off',
  haptics: true,
  reducedMotion: false,
  animationSpeed: 'normal',
  botDifficulty: 'beginner',
  callTime: 'normal',
  playerName: 'You',
};

const ALLOWED = {
  theme: ['system', 'light', 'dark'],
  animationSpeed: ['normal', 'fast'],
  botDifficulty: ['beginner', 'intermediate', 'expert'],
  callTime: ['fast', 'normal', 'slow', 'none'],
  soundVolume: ['off', 'quiet', 'normal'],
  musicVolume: ['off', 'quiet', 'normal'],
} as const;

/** Defaults overlaid with those stored values whose type is right. */
export function parseSettings(stored: unknown): Settings {
  const merged: Settings = { ...DEFAULT_SETTINGS };
  if (typeof stored !== 'object' || stored === null) return merged;
  const source = stored as Record<string, unknown>;
  const target = merged as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof source[key] === typeof target[key]) target[key] = source[key];
  }
  for (const [key, values] of Object.entries(ALLOWED)) {
    if (!(values as readonly unknown[]).includes(target[key])) target[key] = DEFAULT_SETTINGS[key as keyof Settings];
  }
  // Before there were volumes, sound was a switch.
  if (source.sound === false && source.soundVolume === undefined) merged.soundVolume = 'off';
  // Before the time to call there was a speed for the bots. "Wait for me" (callWait) is not carried over: it only held
  // up the discards one could call, while no limit holds up every one.
  if (source.callTime === undefined) merged.callTime = callTimeOf(source.botSpeed) ?? merged.callTime;
  return merged;
}

function callTimeOf(botSpeed: unknown): Settings['callTime'] | null {
  if (botSpeed === 'instant') return 'fast';
  return botSpeed === 'fast' || botSpeed === 'normal' || botSpeed === 'slow' ? botSpeed : null;
}

let current: Settings | null = null;
const listeners = new Set<() => void>();

/**
 * The new-game screen used to keep a speed of its own. Take that one over, once: it is the speed the player last saw.
 */
function loadSettings(): Settings {
  const stored = loadJson(STORAGE_KEYS.settings);
  const settings = parseSettings(stored);
  if (typeof stored === 'object' && stored !== null && ('callWait' in stored || 'callTime' in stored)) return settings;
  const callTime = callTimeOf((loadJson(STORAGE_KEYS.newGame) as { speed?: unknown } | null)?.speed);
  if (callTime === null) return settings;
  settings.callTime = callTime;
  saveJson(STORAGE_KEYS.settings, settings);
  return settings;
}

export const getSettings = (): Settings => (current ??= loadSettings());

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...getSettings(), ...patch };
  saveJson(STORAGE_KEYS.settings, current);
  for (const listener of [...listeners]) listener();
}

/** Forget stored settings and go back to the defaults. */
export function resetSettings(): void {
  removeKey(STORAGE_KEYS.settings);
  current = null;
  for (const listener of [...listeners]) listener();
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useSettings = (): Settings => useSyncExternalStore(subscribeSettings, getSettings, getSettings);
