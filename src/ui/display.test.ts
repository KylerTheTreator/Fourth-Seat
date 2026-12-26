import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../shared';
import { displayAttributes, resolveTheme } from './display';

describe('display settings', () => {
  it('follows the system only when asked to', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('sets nothing but the theme by default', () => {
    expect(displayAttributes(DEFAULT_SETTINGS, false)).toEqual({
      'data-theme': 'light',
      'data-legible': null,
      'data-labels': null,
      'data-motion': null,
    });
    const all = displayAttributes({ ...DEFAULT_SETTINGS, largeTiles: true, tileLabels: false, reducedMotion: true }, true);
    expect(all).toEqual({ 'data-theme': 'dark', 'data-legible': 'on', 'data-labels': 'off', 'data-motion': 'off' });
  });
});
