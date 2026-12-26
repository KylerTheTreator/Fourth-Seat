/**
 * The bundled card for people who are learning: few hands that are easy to tell apart, mostly pungs and kongs (so jokers
 * and calls help everywhere), at most one or two pairs and simple colour rules. Every hand is our own invention.
 */
import type { TileNumber } from '../core';
import { cardFrom } from './shorthand';
import type { SectionRows } from './shorthand';

const ODD: TileNumber[] = [1, 3, 5, 7, 9];

const SECTIONS: SectionRows[] = [
  ['evens', 'Even Numbers', [
    ['even-halves', 'X', 25, 'F2 a2*3 a4*3 b6*3 b8*3'],
    ['even-flowers', 'X', 25, 'F4 a4*3 a6*4 a8*3'],
    ['even-dragons', 'X', 25, 'F3 a2*4 b8*4 D1*3'],
    ['even-kongs', 'X', 25, 'F3 a2*4 b4*3 a8*4'],
  ]],
  ['odds', 'Odd Numbers', [
    ['odd-choice', 'X', 25, 'F3 ax*4 ay*4 D1*3', 'Any 2 odd numbers, any 1 suit, any dragon', { x: ODD, y: ODD }],
    ['odd-halves', 'X', 25, 'F2 a1*3 a5*3 b5*3 b9*3'],
    ['odd-dragons', 'X', 25, 'a1*3 a3*3 a7*3 a9*3 D1*2'],
  ]],
  ['like', 'Like Numbers', [
    ['like-flowers', 'X', 25, 'F3 ax*4 bx*3 cx*4'],
    ['like-dragons', 'X', 25, 'ax*3 bx*4 cx*3 D1*4'],
    ['like-breeze', 'X', 25, 'F2 ax*4 bx*4 W1*4'],
  ]],
  ['runs', 'Consecutive Numbers', [
    ['run-flowers', 'X', 25, 'F3 ax*4 ax+1*3 ax+2*4'],
    ['run-halves', 'X', 25, 'ax*4 ax+1*3 bx+2*3 bx+3*4'],
    ['run-dragons', 'X', 25, 'F3 ax*4 ax+1*4 aD*3'],
    ['run-suits', 'X', 25, 'ax*4 bx+1*3 cx+2*4 D1*3'],
    ['run-five', 'C', 35, 'ax*3 ax+1*3 ax+2*2 ax+3*3 ax+4*3'],
  ]],
  ['369', '3, 6 and 9', [
    ['three-dragons', 'X', 25, 'F2 a3*3 a6*3 a9*3 D1*3'],
    ['three-halves', 'X', 25, 'a3*3 a6*3 b6*3 b9*3 D1*2'],
    ['three-ends', 'X', 25, 'F2 a3*3 a9*3 b3*3 b9*3'],
  ]],
  ['honors', 'Winds and Dragons', [
    ['wind-flowers', 'X', 30, 'F5 W1*3 W2*3 W3*3'],
    ['dragon-winds', 'X', 30, 'W1*3 W2*2 D1*3 D2*3 D3*3'],
    ['wind-dragons', 'X', 25, 'W1*4 W2*3 D1*4 D2*3'],
  ]],
];

export const STARTER_CARD = cardFrom(
  {
    id: 'bundled:starter',
    name: 'Starter Card',
    description: 'A short, original card for your first games: mostly threes and fours of a kind, and few pairs.',
  },
  SECTIONS,
);
