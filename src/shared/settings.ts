/** Device-wide preferences, readable from any UI module. Owner: App team (settings screen and theme application). */
import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS, loadJson, saveJson } from './storage';

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  /** Larger tiles with bold numerals. */
  largeTiles: boolean;
  /** Show small number/letter marks in tile corners. */
  tileLabels: boolean;
  sound: boolean;
  haptics: boolean;
  /** Also respects the system prefers-reduced-motion setting. */
  reducedMotion: boolean;
  /** In-game hints available. */
  coach: boolean;
  playerName: string;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  theme: 'system',
  largeTiles: false,
  tileLabels: true,
  sound: true,
  haptics: true,
  reducedMotion: false,
  coach: true,
  playerName: 'You',
};

/** Defaults overlaid with those stored values whose type is right. */
export function parseSettings(stored: unknown): Settings {
  const merged: Settings = { ...DEFAULT_SETTINGS };
  if (typeof stored !== 'object' || stored === null) return merged;
  const source = stored as Record<string, unknown>;
  const target = merged as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof source[key] === typeof target[key]) target[key] = source[key];
  }
  if (!['system', 'light', 'dark'].includes(merged.theme)) merged.theme = DEFAULT_SETTINGS.theme;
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

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useSettings = (): Settings => useSyncExternalStore(subscribeSettings, getSettings, getSettings);
