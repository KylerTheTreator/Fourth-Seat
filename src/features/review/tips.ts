/** Two or three pieces of advice. Each one is only given when this game shows it. */
import { kindOf, isJoker } from '../../core';
import { capital, few, nameOf } from './explain';
import { LIMITS } from './rate';
import type { Part, Review, ReviewMove } from './types';

interface Tip {
  text: string;
  /** Higher = says more about this game. */
  weight: number;
}

const bad = (m: ReviewMove): boolean => m.loss > LIMITS.good;
const sum = (moves: readonly ReviewMove[]): number => moves.reduce((n, m) => n + m.loss, 0);
const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times'];
const times = (n: number): string => TIMES[n] ?? `${n} times`;

/**
 * How often the hand aimed at changed. `aims`: the closest hands at each discard. A hand only counts as given up once
 * it is no longer among the closest.
 */
export function targetChanges(aims: readonly (readonly string[])[]): number {
  let changes = 0;
  let current: readonly string[] = [];
  for (const closest of aims) {
    const still = current.filter((id) => closest.includes(id));
    if (current.length > 0 && still.length === 0) changes++;
    current = still.length > 0 ? still : closest;
  }
  return changes;
}

export function tipsFor(review: Omit<Review, 'tips'>, changes: number): string[] {
  const { moves, parts } = review;
  const tips: Tip[] = [];
  const add = (weight: number, text: string): void => void tips.push({ weight, text });
  const of = (test: (m: ReviewMove) => boolean): ReviewMove[] => moves.filter(test);

  const wins = of((m) => m.rating === 'missedWin');
  if (wins.length > 0) add(10, `You had a winning hand and played on ${times(wins.length)}. When you are one away, look at every tile before you let it go: the Mahjong button lights up when it fits.`);

  const jokers = of((m) => m.kind === 'discard' && isJoker(m.mine[0]) && bad(m));
  if (jokers.length > 0) add(8, 'You discarded a Joker. Keep every Joker while your hand has a group of three or more: it can be any tile you miss.');

  const missed = of((m) => m.rating === 'missedCall');
  if (missed.length > 0) {
    const example = missed.reduce((x, y) => (y.loss > x.loss ? y : x));
    const late = missed.filter((m) => m.timedOut).length;
    const tile = example.view.phase.type === 'callWindow' ? nameOf(example.view.phase.tile) : 'one';
    add(2 + sum(missed) * 4, missed.length === 1
      ? `You let ${tile} go although calling it was a clear step forward${late > 0 ? '; the time ran out' : ''}. Before each discard, know which tiles you would call.`
      : `You let ${few(missed.length)} useful discards go by, ${tile} above all${late > 0 ? ` (${late === missed.length ? 'the time ran out each time' : `the time ran out ${times(late)}`})` : ''}. Decide beforehand which tiles you would call.`);
  }

  const calls = of((m) => m.kind === 'call' && bad(m));
  if (calls.length > 0) add(1.5 + sum(calls) * 4, `${calls.length === 1 ? 'One of your calls' : `${capital(few(calls.length))} of your calls`} cost more than it gained. Call when it brings you clearly closer: every exposed group rules out hands and shows your plan.`);

  const swaps = of((m) => m.better !== null && m.better.startsWith('Swap') && bad(m));
  if (swaps.length > 0) add(3 + sum(swaps) * 3, `You passed up ${swaps.length === 1 ? 'a Joker' : `${few(swaps.length)} Jokers`} you could have swapped for. At the start of your turn, compare your tiles with the exposed groups that hold Jokers.`);

  const risky = of((m) => m.kind === 'discard' && bad(m) && /was safer/.test(m.why));
  if (risky.length > 0) add(1 + sum(risky) * 4, `${risky.length === 1 ? 'One discard was' : `${capital(few(risky.length))} discards were`} riskier than need be. When somebody has two groups on the table, prefer tiles that have already been discarded.`);

  const passes = of((m) => m.kind === 'pass' && bad(m));
  if (passes.length > 0) {
    const gave = passes.reduce((x, y) => (y.loss > x.loss ? y : x));
    const lost = gave.mine.find((t) => !gave.best.some((b) => kindOf(b) === kindOf(t)));
    add(1 + sum(passes) * 3, `You passed away useful tiles in ${passes.length === 1 ? 'one Charleston pass' : `${few(passes.length)} Charleston passes`}${lost === undefined ? '' : `, ${nameOf(lost)} for one`}. Before passing, pick two or three hands on the card and keep what they share.`);
  }

  const back = of((m) => m.kind === 'discard' && m.away !== null && m.away.mine > m.away.best && bad(m));
  if (back.length > 1) add(1.5 + sum(back) * 3, `${capital(few(back.length))} of your discards moved you further from your closest hand. Check the card for that hand before you let a tile go.`);

  if (changes >= 3) add(1 + changes * 0.4, `Your closest hand changed ${times(changes)} during play. Changing late costs turns, so once you are within four tiles, stay with a hand unless its tiles are gone.`);

  const waiting = of((m) => m.kind === 'discard' && m.away?.mine === 1);
  if (!review.won && waiting.length >= 2 && wins.length === 0) add(1.2, `You were one tile away for ${few(waiting.length)} turns. That is how games are won: the last tile just did not come this time.`);

  // Something to be pleased about, when there is little to correct.
  const praise: Record<Part, string> = {
    charleston: 'Your Charleston was strong: you kept the tiles your best hands share.',
    discards: 'Your discards were strong: you hardly ever gave up a tile you needed.',
    calls: 'You judged the calls well: what you took helped, and what you let go was no loss.',
  };
  for (const part of ['discards', 'charleston', 'calls'] as const) if ((parts[part] ?? 0) >= 90) add(0.9 + (parts[part]! - 90) / 100, praise[part]);

  tips.sort((x, y) => y.weight - x.weight);
  if (tips.length === 0) add(0, 'No single habit stands out. Step through the marked moves: each shows what a strong player would have done.');
  return tips.slice(0, 3).map((t) => t.text);
}
