/** Sound and vibration for the whole app, following the player's settings. */
import { getSettings, subscribeSettings, updateSettings } from '../shared';
import type { Settings, SoundVolume } from '../shared';
import { SoundEngine } from './sound/engine';
import { MUSIC_LOOP } from './sound/musicLoop';
import { SOUND_FILES, SOUND_NAMES } from './sound/sounds';
import type { SoundName } from './sound/sounds';

export type { SoundName };

const LEVEL: Record<SoundVolume, number> = { off: 0, quiet: 0.4, normal: 1 };

async function bytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

declare global {
  interface Window {
    /** How often each sound was started, for the browser tests. */
    __sounds?: Partial<Record<SoundName | 'music', number>>;
  }
}

function createEngine(): SoundEngine<SoundName> | null {
  if (typeof document === 'undefined' || typeof AudioContext === 'undefined') return null;
  const counts: NonNullable<Window['__sounds']> = (window.__sounds = {});
  const engine = new SoundEngine<SoundName>({
    createContext: () => new AudioContext(),
    names: SOUND_NAMES,
    load: (name) => bytes(SOUND_FILES[name]),
    loadMusic: async () => {
      const { default: url } = await import('../assets/sounds/music.mp3');
      return { data: await bytes(url), ...MUSIC_LOOP };
    },
    isHidden: () => document.visibilityState === 'hidden',
    onPlay: (name) => {
      counts[name] = (counts[name] ?? 0) + 1;
    },
  });

  const follow = () => {
    const { soundVolume, musicVolume } = getSettings();
    engine.setLevels(LEVEL[soundVolume], LEVEL[musicVolume]);
  };
  follow();
  subscribeSettings(() => {
    follow();
    // Sound is switched on by a tap, whose own events came too early.
    if (navigator.userActivation?.isActive !== false) engine.gesture();
  });

  // Which of these counts as "the user did something" differs per browser, and iOS wants the end of the touch.
  for (const type of ['touchend', 'pointerup', 'mousedown', 'click', 'keydown']) {
    document.addEventListener(type, () => engine.gesture(), { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? engine.sleep() : engine.wake()));
  window.addEventListener('pagehide', () => engine.sleep());
  // An app on the Home Screen does not always report that it is visible again.
  window.addEventListener('pageshow', () => engine.wake());
  window.addEventListener('focus', () => engine.wake());
  return engine;
}

const engine = createEngine();

/** Play a sound at the volume the player chose. Silently does nothing where audio is unavailable. */
export function playSound(name: SoundName): void {
  engine?.play(name);
}

/** Choices for both volume settings. */
export const VOLUMES: readonly { value: SoundVolume; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'quiet', label: 'Quiet' },
  { value: 'normal', label: 'Normal' },
];

/** Store a volume the player picked, and let them hear what they picked. */
export function changeVolume(patch: Partial<Pick<Settings, 'soundVolume' | 'musicVolume'>>): void {
  updateSettings(patch);
  if (patch.soundVolume) playSound('discard');
}

/** Short vibration if the player has it on (Android only; iOS browsers offer none). */
export function vibrate(pattern: number | number[]): void {
  if (getSettings().haptics && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}
