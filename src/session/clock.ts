/** Time as the session sees it, injectable for tests, plus a pausable countdown built on it. */
import type { SessionDeps } from './types';

export type Clock = NonNullable<SessionDeps['clock']>;

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** A one-shot timer that can be paused and resumed. Starts out paused: call `resume()`. */
export class Countdown {
  private remaining: number;
  private handle: unknown = null;
  private end: number | null = null;

  constructor(
    private readonly clock: Clock,
    readonly durationMs: number,
    private readonly onExpire: () => void,
  ) {
    this.remaining = durationMs;
  }

  /** Epoch ms when it fires; null while paused or finished. */
  get endsAt(): number | null {
    return this.end;
  }

  resume(): void {
    if (this.end !== null) return;
    this.end = this.clock.now() + this.remaining;
    this.handle = this.clock.setTimeout(() => {
      this.end = null;
      this.remaining = 0;
      this.onExpire();
    }, this.remaining);
  }

  pause(): void {
    if (this.end === null) return;
    this.remaining = Math.max(0, this.end - this.clock.now());
    this.cancel();
  }

  cancel(): void {
    if (this.end === null) return;
    this.clock.clearTimeout(this.handle);
    this.end = null;
  }
}
