/**
 * The session's side of one call window (R6). The engine has no clock: this tracks the wait for the people at the
 * table, who is choosing what to call, and the pass-and-play "I want it" prompt (R6.22).
 */
import type { TileId } from '../core';
import type { Claim } from '../engine/types';
import type { Countdown } from './clock';
import type { PlayerIndex } from './types';

/** One person's side of the wait. */
export interface Caller {
  /** Kept here until the wait is over, so that nobody sees it before. */
  answer: Claim | null;
  /** They pressed Call. */
  choosing: boolean;
  /** Online: how much time they have left to choose, and the timer that ends it. */
  leftMs: number;
  cap: Countdown | null;
}

export interface CallWindow {
  /** Distinguishes this window from the previous one, even for the same tile. */
  key: string;
  tile: TileId;
  openedAt: number;
  /** The people the discard waits for, whether or not they can use it. null = not waiting for people (any more). */
  callers: Map<PlayerIndex, Caller> | null;
  /** Pass-and-play: local humans still to be asked. null = no prompt (or it is over). */
  prompt: Set<PlayerIndex> | null;
  /** The wait or prompt is over: collect the bots' answers now, then close. */
  closing: boolean;
  /** Time is up; nobody else is waited for. */
  expired: boolean;
  countdown: Countdown | null;
  /** When the clock runs again after "never mind", it gets at least this long. */
  atLeastMs: number;
}

export const isChoosing = (window: CallWindow | null): boolean =>
  !!window?.callers && [...window.callers.values()].some((caller) => caller.choosing);
