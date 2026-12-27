/** How long computer players (and other automatic moves) take, per speed setting. */
import type { Rng } from '../core';
import type { GameSpeed } from './types';

/** Base delay for one bot action, in ms. */
export const BOT_DELAY_MS: Readonly<Record<GameSpeed, number>> = {
  instant: 0,
  fast: 500,
  normal: 1500,
  slow: 3500,
};

/** The beat after every discard, so it can be read before anyone moves. Longer than a move when moves are quick. */
export const DISCARD_BEAT_MS: Readonly<Record<GameSpeed, number>> = {
  instant: 0,
  fast: 900,
  normal: 1500,
  slow: 3500,
};

/**
 * How long a person playing alone has to call a discard, when they want a countdown at all. Pass-and-play takes this
 * or its own minimum, whichever is longer.
 */
export const CALL_WINDOW_MS: Readonly<Record<GameSpeed, number>> = {
  instant: 6000,
  fast: 6000,
  normal: 10_000,
  slow: 20_000,
};

/** Share of the base delay each kind of move takes. */
const WEIGHT = {
  /** Discard, exposure follow-up, joker exchange: the move people watch. */
  turn: 1,
  /** Charleston pass, vote, courtesy: all four act at once. */
  charleston: 0.6,
  /** Drawing from the wall (also automatic draws for humans). */
  draw: 0.4,
} as const;
/** 'claim' is the beat after a discard: before bots answer, or before a window nobody can use closes. */
export type PaceKind = keyof typeof WEIGHT | 'claim';

/** Bots vary by this much either way, so they do not feel like a metronome. */
export const JITTER = 0.25;
/** More often a little quicker than usual than a lot slower, as with people. */
const SKEW = 1.5;
/** However hard the choice: a longer pause than this looks as if the app has stopped. Only the slow speed gets here. */
export const LONGEST_MS = 6000;

/** Delay in ms for one automatic move; `effort` = how hard the choice was, 1 = normal. Always 0 at 'instant'. */
export function paceMs(speed: GameSpeed, kind: PaceKind, rng: Rng, effort = 1): number {
  const jitter = 1 - JITTER + rng.next() ** SKEW * JITTER * 2;
  const base = kind === 'claim' ? DISCARD_BEAT_MS[speed] : BOT_DELAY_MS[speed] * WEIGHT[kind];
  return Math.round(Math.min(LONGEST_MS, base * jitter * effort));
}
