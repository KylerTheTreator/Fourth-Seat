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
  /** Solo games: no countdown on a discard, the game waits for my tap. false = countdown, as long as the speed says. R6.19 */
  callWait: boolean;
  /** The same in Pass & Play. Off unless asked for, since other people are waiting. */
  partyCallWait: boolean;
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
  callWait: true,
  partyCallWait: false,
  playerName: 'You',
};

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
  // Before callWait there was callTimerMs. Its old default (5000) was saved along with every other setting, so only
  // the other values show that the player chose a countdown, or chose to be waited for.
  if (typeof source.callWait !== 'boolean') {
    if (source.callTimerMs === 3000 || source.callTimerMs === 10_000) merged.callWait = false;
    if (source.callTimerMs === null) merged.partyCallWait = true;
  }
  return merged;
}

let current: Settings | null = null;
const listeners = new Set<() => void>();

/**
 * The new-game screen used to keep a speed of its own. Take that one over, once: it is the speed the player last saw.
 */
function loadSettings(): Settings {
  const stored = loadJson(STORAGE_KEYS.settings);
  const settings = parseSettings(stored);
  if (typeof stored === 'object' && stored !== null && 'callWait' in stored) return settings;
  const speed = (loadJson(STORAGE_KEYS.newGame) as { speed?: unknown } | null)?.speed;
  if (!(ALLOWED.botSpeed as readonly unknown[]).includes(speed)) return settings;
  settings.botSpeed = speed as Settings['botSpeed'];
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
