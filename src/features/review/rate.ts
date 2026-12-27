/** From "how much did it give away" to a word, and from many moves to a score. Tuned with bot games: see calibration.test.ts. */
import type { Verdict } from '../../bots';
import type { Rating } from './types';

/** Up to this share of the position lost, a move counts as this. Under `best` two moves are as good as equal. */
export const LIMITS = { best: 0.01, good: 0.06, inaccuracy: 0.15, mistake: 0.35 } as const;

/** A good answer is worth a star only if most of the others were worse, and by enough to matter. */
const FOUND = 0.35;
const MATTERS = 0.08;

/** Was there something to find? Not when many choices were as good, or when little was at stake. */
export const mattered = ({ open, typical }: Pick<Verdict, 'open' | 'typical'>): boolean => open <= FOUND && typical >= MATTERS;

export function rate(loss: number, because: Verdict['because'], missedCall: boolean, matters: boolean): Rating {
  if (because === 'win') return 'missedWin';
  if (loss <= LIMITS.good && !matters) return 'fine';
  if (loss <= LIMITS.best) return 'best';
  if (loss <= LIMITS.good) return 'good';
  if (missedCall) return 'missedCall';
  if (loss <= LIMITS.inaccuracy) return 'inaccuracy';
  return loss <= LIMITS.mistake ? 'mistake' : 'blunder';
}

export interface Weighed {
  /** What the move gave away. */
  loss: number;
  /** What a move at random would have given away. */
  typical: number;
}

/** How the score falls as the losses near those of random play: a fifth of them = 79, half = 55, all = 30. */
const STEEP = 1.2;
/** Half a decision's worth of perfect play, so that a part of the game with next to nothing to decide scores calmly. */
const CALM = 0.1;

/**
 * 0..100: what the moves gave away, compared with what moves at random would have. Decisions where everything was equal
 * weigh nothing, by themselves. null without moves.
 */
export function accuracyOf(moves: readonly Weighed[]): number | null {
  if (moves.length === 0) return null;
  const lost = moves.reduce((n, m) => n + m.loss, 0);
  const typical = moves.reduce((n, m) => n + m.typical, CALM);
  return 100 * Math.exp((-STEEP * lost) / typical);
}
