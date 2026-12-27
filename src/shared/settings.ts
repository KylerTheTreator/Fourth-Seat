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
  /** Starting choices on the new-game screen. Same values as BotDifficulty and GameSpeed. */
  botDifficulty: 'beginner' | 'intermediate' | 'expert';
  botSpeed: 'slow' | 'normal' | 'fast' | 'instant';
  /** Time to answer a call window; null = wait for me. R6.19 */
  callTimerMs: number | null;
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
  botSpeed: 'normal',
  callTimerMs: 5000,
  playerName: 'You',
};

export const CALL_TIMER_CHOICES: readonly (number | null)[] = [3000, 5000, 10000, null];

const ALLOWED = {
  theme: ['system', 'light', 'dark'],
  animationSpeed: ['normal', 'fast'],
  botDifficulty: ['beginner', 'intermediate', 'expert'],
  botSpeed: ['slow', 'normal', 'fast', 'instant'],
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
  // null is a real value here, so the typeof test above cannot handle it.
  const timer = source.callTimerMs as number | null;
  merged.callTimerMs = CALL_TIMER_CHOICES.includes(timer) ? timer : DEFAULT_SETTINGS.callTimerMs;
  return merged;
}

let current: Settings | null = null;
const listeners = new Set<() => void>();

export const getSettings = (): Settings => (current ??= parseSettings(loadJson(STORAGE_KEYS.settings)));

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
