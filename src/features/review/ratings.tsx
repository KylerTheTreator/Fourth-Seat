/** How the ratings look and sound. Shape and colour both differ, so that neither has to be told apart alone. */
import type { Rating } from './types';

export const RATING_NAMES: Record<Rating, string> = {
  best: 'Best', good: 'Good', fine: 'Fine', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder', missedCall: 'Missed call', missedWin: 'Missed win',
};
export const RATING_PLURALS: Record<Rating, string> = {
  best: 'Best', good: 'Good', fine: 'Fine', inaccuracy: 'Inaccuracies', mistake: 'Mistakes', blunder: 'Blunders', missedCall: 'Missed calls', missedWin: 'Missed wins',
};

const MARKS: Record<Rating, string> = { best: '★', good: '✓', fine: '=', inaccuracy: '?!', mistake: '?', blunder: '??', missedCall: '↷', missedWin: '✕' };

export function RatingMark({ rating }: { rating: Rating }) {
  return (
    <span className={`rev-mark is-${rating}`} aria-hidden="true">
      {MARKS[rating]}
    </span>
  );
}
