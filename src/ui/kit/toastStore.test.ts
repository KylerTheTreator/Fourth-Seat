import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissToast, getToasts, subscribeToasts, toast } from './toastStore';

describe('toast', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('expires on its own and tells subscribers', () => {
    const listener = vi.fn();
    const stop = subscribeToasts(listener);
    toast('Saved', { durationMs: 1000 });
    expect(getToasts().map((t) => t.message)).toEqual(['Saved']);
    vi.advanceTimersByTime(1000);
    expect(getToasts()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('keeps the newest three and does not stack repeats', () => {
    for (const message of ['a', 'b', 'c', 'd', 'b']) toast(message);
    expect(getToasts().map((t) => t.message)).toEqual(['c', 'd', 'b']);
    dismissToast(getToasts()[0].id);
    expect(getToasts()).toHaveLength(2);
  });
});
