/** How long computer players (and other automatic moves) take, per speed setting. */
import type { Rng } from '../core';
import type { GameSpeed } from './types';

/** Base delay for one bot action, in ms. */
export const BOT_DELAY_MS: Readonly<Record<GameSpeed, number>> = {
  instant: 0,
  fast: 300,
  normal: 800,
  slow: 1600,
};

/** Share of the base delay each kind of move takes. */
const WEIGHT = {
  /** Discard, exposure follow-up, joker exchange: the move people watch. */
  turn: 1,
  /** Charleston pass, vote, courtesy: all four act at once. */
  charleston: 0.6,
  /** Drawing from the wall (also automatic draws for humans). */
  draw: 0.4,
  /** The pause after a discard before bots answer, or before a window nobody can use closes. */
  claim: 1,
} as const;
export type PaceKind = keyof typeof WEIGHT;

/** Bots vary by this much either way, so they do not feel like a metronome. */
export const JITTER = 0.25;

/** Delay in ms for one automatic move. Always 0 at 'instant'. */
export function paceMs(speed: GameSpeed, kind: PaceKind, rng: Rng): number {
  const jitter = 1 - JITTER + rng.next() * JITTER * 2;
  return Math.round(BOT_DELAY_MS[speed] * WEIGHT[kind] * jitter);
}
