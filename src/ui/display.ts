/** Puts the display settings on <html> as data attributes, where the theme's CSS reads them. */
import { useEffect } from 'react';
import { useSettings } from '../shared';
import type { Settings } from '../shared';

export type ResolvedTheme = 'light' | 'dark';

export const resolveTheme = (theme: Settings['theme'], systemDark: boolean): ResolvedTheme =>
  theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

/** Attribute values for a set of settings; null = remove the attribute. */
export function displayAttributes(settings: Settings, systemDark: boolean): Record<string, string | null> {
  return {
    'data-theme': resolveTheme(settings.theme, systemDark),
    'data-legible': settings.largeTiles ? 'on' : null,
    'data-labels': settings.tileLabels ? null : 'off',
    'data-motion': settings.reducedMotion ? 'off' : null,
  };
}

/**
 * Keep <html> in step with the settings and the system theme. Call once near the root of the app (App shell);
 * calling it again is harmless, and TableScreen does so to work on its own.
 */
export function useDisplaySettings(): void {
  const settings = useSettings();
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      for (const [name, value] of Object.entries(displayAttributes(settings, query.matches))) {
        if (value === null) document.documentElement.removeAttribute(name);
        else document.documentElement.setAttribute(name, value);
      }
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [settings]);
}
