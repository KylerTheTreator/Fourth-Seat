/** Mirrors the settings onto <html> as data attributes, which CSS (ours and the table's) keys off. */
import { getSettings, subscribeSettings } from '../shared';
import type { Settings } from '../shared';

export const resolveTheme = (theme: Settings['theme'], prefersDark: boolean): 'light' | 'dark' =>
  theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;

export function rootAttributes(settings: Settings, prefersDark: boolean): Record<string, string> {
  return {
    'data-theme': resolveTheme(settings.theme, prefersDark),
    'data-legible': settings.largeTiles ? 'on' : 'off',
    'data-labels': settings.tileLabels ? 'on' : 'off',
    'data-anim': settings.reducedMotion ? 'off' : settings.animationSpeed,
  };
}

/** Apply now and on every change of the settings or the system colour scheme. */
export function initTheme(): void {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(rootAttributes(getSettings(), dark.matches))) {
      root.setAttribute(name, value);
    }
    // Browser chrome follows the felt behind the app screens.
    const felt = getComputedStyle(root).getPropertyValue('--felt').trim();
    if (felt) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', felt);
  };
  apply();
  subscribeSettings(apply);
  dark.addEventListener('change', apply);
}
