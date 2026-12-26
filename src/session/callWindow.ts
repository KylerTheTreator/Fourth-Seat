/**
 * The session's side of one call window (R6). The engine has no clock: this tracks the countdown, the pause
 * before bots answer, and the pass-and-play "I want it" prompt (R6.22).
 */
import type { TileId } from '../core';
import type { Countdown } from './clock';
import type { PlayerIndex } from './types';

export interface CallWindow {
  /** Distinguishes this window from the previous one, even for the same tile. */
  key: string;
  tile: TileId;
  openedAt: number;
  /** Natural pause before bots answer, or before a window nobody can use closes. */
  pauseMs: number;
  /** Pass-and-play: local humans still to be asked. null = no prompt (or it is over). */
  prompt: Set<PlayerIndex> | null;
  /** The prompt is over or time is up: collect the bots' answers now, then close. */
  closing: boolean;
  /** Time is up; nobody else is waited for. */
  expired: boolean;
  /** holdTimer() was used. */
  held: boolean;
  countdown: Countdown | null;
}
