/**
 * The bundled card for experienced players: many concealed hands, pairs, singles, quints and mixed suits. The harder a
 * hand is to complete, the more it pays (25-75). Every hand is our own invention.
 */
import type { TileNumber } from '../core';
import { cardFrom } from './shorthand';
import type { SectionRows } from './shorthand';

const ODD: TileNumber[] = [1, 3, 5, 7, 9];
const EVEN: TileNumber[] = [2, 4, 6, 8];

const SECTIONS: SectionRows[] = [
  ['evens', '2468', [
    ['even-lantern', 'C', 40, 'F3 a2*1 b4*3 b6*3 a8*1 D1*3'],
    ['even-core', 'X', 35, 'a2*1 a4*3 a6*3 a8*1 b4*3 c6*3'],
    ['even-harmony', 'C', 50, 'a[2468] b[2468] c4*2 c8*4'],
    ['even-compass', 'C', 45, 'NEWS a2*2 a4*2 b6*3 b8*3'],
  ]],
  ['odds', '13579', [
    ['odd-parade', 'X', 30, 'F2 ax*3 ax+2*3 ax+4*3 aD*3', 'Any 3 odd numbers in a row, any 1 suit, matching dragon', { x: [1, 3, 5] }],
    ['odd-shadow', 'C', 40, 'F2 ax*4 ay*4 bx*2 by*2', 'Any 2 odd numbers, any 2 suits', { x: ODD, y: ODD }],
    ['odd-fives', 'X', 40, 'F1 a[13579] b5*4 c5*4'],
    ['odd-pillars', 'X', 35, 'F3 a1*3 b3*1 a5*3 b7*1 a9*3'],
    ['odd-crown', 'X', 40, 'a1*1 a5*3 a9*1 b1*1 b5*3 b9*1 c5*4'],
  ]],
  ['like', 'Any Like Numbers', [
    ['like-jewels', 'C', 40, 'F2 ax*3 bx*3 cx*3 Rd*1 Gd*1 0*1', 'Any like numbers, any 3 suits, one of each dragon (R, G, 0 = Soap)'],
    ['like-vault', 'X', 35, 'ax*2 bx*2 cx*2 aD*4 bD*4'],
    ['like-weathervane', 'C', 40, 'NEWS ax*4 aD*1 bx*4 bD*1'],
    ['like-chain', 'X', 35, 'ax*4 bx*4 by*2 cy*4', 'Any 2 even numbers, any 3 suits', { x: EVEN, y: EVEN }],
  ]],
  ['math', 'Number Play', [
    ['math-12', 'X', 35, 'F4 a3*3 b4*3 c1*2 c2*2', '3 × 4 = 12, any 3 suits'],
    ['math-42', 'C', 45, 'NEWS a6*4 b7*4 c[42]', '6 × 7 = 42, any 3 suits'],
    ['math-25', 'X', 40, 'F1 a[13579] b2*4 b5*4', '1 + 3 + 5 + 7 + 9 = 25, any 2 suits'],
  ]],
  ['quints', 'Quints', [
    ['quint-breeze', 'C', 50, 'E*1 W*1 ax[4] bx*5 bD*3', 'Any 4 consecutive numbers, any 2 suits, dragon matches the quint, East and West only'],
    ['quint-gate', 'C', 50, 'F2 ax[4] bx+4*5 cx+4*3'],
    ['quint-jewel', 'X', 45, 'F3 ax*1 ax+1*2 ax+2*3 D1*5'],
    ['quint-gale', 'C', 50, 'W1*5 ax[5] aD*4'],
    ['sextet-meadow', 'X', 45, 'F6 ax[5] bx+2*3'],
  ]],
  ['runs', 'Consecutive Run', [
    ['run-pebbles', 'C', 40, 'F3 ax*3 ax+1*1 ax+2*3 ax+3*1 ax+4*3'],
    ['run-braid', 'X', 35, 'F2 ax*4 bx+1*2 ax+2*4 bx+3*2'],
    ['run-heart', 'C', 40, 'ax*3 ax+1*2 ax+2*3 bx+1*3 cx+1*3'],
    ['run-bridge', 'X', 35, 'F4 ax*3 ax+1*1 ax+2*1 ax+3*1 bx+4*4'],
    ['run-twin-hills', 'X', 30, 'ax*3 ax+1*4 bx+2*4 bx+3*3'],
    ['run-countdown', 'X', 35, 'ax*4 ax+1*3 ax+2*2 ax+3*1 aD*4'],
  ]],
  ['mixed', 'Mixed Suits', [
    ['mixed-trails', 'C', 50, 'ax[3] bx[3] cx*5 cx+2*3'],
    ['mixed-bookends', 'X', 35, 'F2 ax[4] bx*4 cx+3*4'],
    ['mixed-stairs', 'C', 50, 'ax*2 bx+1*2 ax+2*2 bx+3*2 cx+4*4 cD*2'],
  ]],
  ['369', '369', [
    ['three-hills', 'C', 45, 'F2 a3*1 a6*2 a9*3 b3*1 b6*2 b9*3'],
    ['three-meadow', 'C', 45, 'F2 a[369] b6*3 c6*3 D1*3'],
    ['three-posts', 'X', 35, 'a3*3 a6*1 a9*3 b3*3 b6*1 b9*3'],
    ['three-lanterns', 'C', 45, 'F4 a[369] b[369] D1*4'],
  ]],
  ['honors', 'Winds – Dragons', [
    ['honor-dragons', 'C', 45, 'F2 NEWS D1*2 D2*2 D3*4', 'NEWS, a kong of any dragon, pairs of the other 2'],
    ['honor-needle', 'C', 40, 'N*3 E*1 W*1 S*3 D1*3 D2*3'],
    ['honor-crossing', 'C', 45, 'E*4 W*4 ax[4] aD*2'],
    ['honor-court', 'C', 50, 'N*2 E*2 W*2 S*2 D1*3 D2*3'],
    ['honor-treasure', 'X', 40, 'W1*4 W2*4 D1*2 D2*2 D3*2'],
  ]],
  ['pairs', 'Singles and Pairs', [
    ['pairs-handover', 'C', 50, 'F2 ax*2 ax+1*2 bx+1*2 bx+2*2 cx+2*2 cx+3*2'],
    ['pairs-crosswind', 'C', 55, 'N*2 S*2 ax*2 ax+1*2 bx*2 bx+1*2 cD*2', 'Any 2 consecutive numbers, any 2 suits, dragon of the third suit, North and South only'],
    ['pairs-odds', 'C', 60, 'a1*2 a3*2 a5*2 a7*2 a9*2 b1*2 c9*2'],
    ['pairs-369', 'C', 60, 'F1 NEWS a[369] b[369] c[369]'],
    ['pairs-evens', 'C', 55, 'F2 NEWS a2*2 a4*2 a6*2 a8*2'],
    ['pairs-zebra', 'C', 60, 'a1*2 a2*1 a3*2 a4*1 a5*2 a6*1 a7*2 a8*1 a9*2'],
    ['pairs-honors', 'C', 75, 'F2 W1*2 W2*2 W3*1 W4*1 D1*2 D2*2 D3*2', 'Any 2 winds as pairs, the other 2 as singles, a pair of each dragon'],
  ]],
];

export const CHALLENGE_CARD = cardFrom(
  {
    id: 'bundled:challenge',
    name: 'Challenge Card',
    description: 'An original card for experienced players: more concealed hands, pairs, quints and mixed suits. Harder hands pay more.',
  },
  SECTIONS,
);
