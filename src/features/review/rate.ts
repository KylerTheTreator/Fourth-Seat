/** From "how much did it give away" to a word, and from many moves to a score. Tuned with bot games: see calibration.test.ts. */
import type { Rating } from './types';

/** Up to this share of the position lost, a move counts as this. Under `best` two moves are as good as equal. */
export const LIMITS = { best: 0.01, good: 0.06, inaccuracy: 0.15, mistake: 0.35 } as const;

export function rate(loss: number, because: string, missedCall: boolean): Rating {
  if (because === 'win') return 'missedWin';
  if (loss <= LIMITS.best) return 'best';
  if (loss <= LIMITS.good) return 'good';
  if (missedCall) return 'missedCall';
  if (loss <= LIMITS.inaccuracy) return 'inaccuracy';
  return loss <= LIMITS.mistake ? 'mistake' : 'blunder';
}

/** How fast the score of one move falls with its loss: 5% lost = 82, 15% = 55, 35% = 25. */
const STEEP = 4;
const scoreOf = (loss: number): number => 100 * Math.exp(-STEEP * loss);

export interface Weighed {
  loss: number;
  weight: number;
}

/**
 * 0..100. Halfway between the plain mean and the harmonic mean of the moves, so that one bad blunder still shows after
 * thirty easy moves (chess sites do much the same). null without moves.
 */
export function accuracyOf(moves: readonly Weighed[]): number | null {
  let weights = 0;
  let sum = 0;
  let inverse = 0;
  for (const { loss, weight } of moves) {
    const score = scoreOf(loss);
    weights += weight;
    sum += weight * score;
    inverse += weight / Math.max(5, score);
  }
  return weights === 0 ? null : (sum / weights + weights / inverse) / 2;
}
