/** Payments (docs/RULES.md section 13). */
import { perSeat, seatsAfter } from '../core';
import type { WinMatch } from '../card/types';
import type { Payment, ScoreInput, ScoreResult } from './types';

/** R7.12, R13.4: no jokers in the hand, and not a singles-and-pairs hand. */
export const earnsJokerlessBonus = (match: WinMatch): boolean => match.jokers === 0 && !match.singlesAndPairs;

/** Payments for a win. */
export function scoreWin({ match, winner, discarder, hotWall }: ScoreInput): ScoreResult {
  const jokerless = earnsJokerlessBonus(match);
  const unit = match.value * (jokerless ? 2 : 1);
  const bonus: Payment['reasons'] = jokerless ? ['jokerless'] : [];
  const pay = (from: Payment['from'], amount: number, reasons: Payment['reasons']): Payment => ({
    from, to: winner, amount, reasons: [...reasons, ...bonus],
  });

  let payments: Payment[];
  if (discarder === null) payments = seatsAfter(winner).map((s) => pay(s, 2 * unit, ['self-drawn']));
  else if (hotWall) payments = [pay(discarder, 4 * unit, ['discarder', 'hot-wall'])];
  else payments = seatsAfter(winner).map((s) => (s === discarder ? pay(s, 2 * unit, ['discarder']) : pay(s, unit, [])));

  const deltas = perSeat(() => 0);
  for (const p of payments) {
    deltas[p.from] -= p.amount;
    deltas[p.to] += p.amount;
  }
  return { base: match.value, jokerless, payments, deltas };
}
