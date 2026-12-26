/** The bundled practice card. Every hand is our own invention, in the familiar style of American card categories. */
import type { TileNumber } from '../core';
import { cardFrom } from './shorthand';
import type { SectionRows } from './shorthand';

const ODD: TileNumber[] = [1, 3, 5, 7, 9];

const SECTIONS: SectionRows[] = [
  ['2468', '2468', [
    ['even-stairs', 'X', 25, 'F3 a2*2 a4*3 a6*2 a8*4'],
    ['even-weave', 'X', 25, 'a2*3 b4*4 a6*4 b8*3'],
    ['even-arch', 'X', 30, 'a2*2 b4*4 b6*4 a8*2 F2'],
    ['even-parade', 'X', 30, 'a2*2 a4*2 a6*2 a8*2 F3 aD*3'],
    ['even-echo', 'C', 35, 'F4 a[2468] b6*3 b8*3'],
    ['even-stepping', 'C', 40, 'a2*3 a4*1 a6*3 b2*3 b4*1 b6*3'],
  ]],
  ['like', 'Any Like Numbers', [
    ['like-bouquet', 'X', 30, 'ax*3 bx*3 cx*3 F5'],
    ['like-breeze', 'X', 30, 'ax*4 bx*2 cx*4 W1*4'],
    ['like-dragons', 'X', 30, 'ax*3 aD*3 cx*2 bD*3 bx*3'],
    ['like-twins', 'X', 25, 'ax*3 bx*3 F2 ay*3 by*3', 'Any 2 odd numbers, any 2 suits', { x: ODD, y: ODD }],
    ['like-compass', 'C', 35, 'ax*4 bx*3 cx*3 NEWS'],
  ]],
  ['sums', 'Addition', [
    ['sum-15', 'X', 30, 'F2 a7*2 b8*2 c1*4 c5*4', '7 + 8 = 15, any 3 suits'],
    ['sum-10', 'X', 30, 'F4 a5*3 b5*3 c1*2 0*2', '5 + 5 = 10, any 3 suits, 0 is Soap'],
    ['sum-24', 'X', 30, 'F3 a4*2 a6*2 b2*3 b4*4', '4 × 6 = 24, any 2 suits'],
    ['sum-123', 'X', 30, 'a1*2 a2*2 a3*2 b6*4 F4', '1 + 2 + 3 = 6, any 2 suits'],
    ['sum-333', 'C', 35, 'F2 a3*2 b3*2 c3*2 a9*3 b9*3', '3 + 3 + 3 = 9, any 3 suits'],
    ['sum-1234', 'C', 35, 'F2 a[1234] b1*4 0*4', '1 + 2 + 3 + 4 = 10, any 2 suits, 0 is Soap'],
  ]],
  ['quints', 'Quints', [
    ['quint-gap', 'X', 45, 'F2 ax*5 bx+1*2 ax+2*5'],
    ['quint-like', 'X', 40, 'F3 ax*2 bx*2 cx*2 D1*5'],
    ['quint-squall', 'X', 40, 'W1*5 F4 ax*3 ax+1*2'],
    ['quint-ends', 'X', 45, 'ax*5 ax+1*2 ax+2*2 ax+3*5'],
    ['sextet-garden', 'X', 40, 'F6 ax*4 bx+1*4'],
  ]],
  ['run', 'Consecutive Run', [
    ['run-barrel', 'X', 25, 'ax*3 ax+1*4 ax+2*4 ax+3*3'],
    ['run-ladder', 'X', 30, 'ax*3 ax+1*2 ax+2*4 ax+3*2 ax+4*3'],
    ['run-twins', 'X', 25, 'ax*3 ax+1*3 bx*3 bx+1*3 cx+2*2'],
    ['run-handover', 'X', 25, 'F2 ax*3 ax+1*3 bx+2*3 bx+3*3'],
    ['run-hill', 'X', 25, 'F4 ax*3 bx+1*4 cx+2*3'],
    ['run-tail', 'X', 30, 'ax*4 ax+1*2 ax+2*2 ax+3*2 aD*4'],
    ['run-climb', 'X', 30, 'ax*2 ax+1*2 ax+2*2 bx+3*4 cD*4'],
    ['run-hops', 'X', 25, 'ax*4 bx+2*4 ax+4*4 F2', 'Any 3 numbers two apart (1-3-5, 2-4-6, 3-5-7...), any 2 suits'],
    ['run-six', 'C', 45, 'ax*2 ax+1*2 ax+2*3 bx+3*3 bx+4*2 bx+5*2'],
  ]],
  ['13579', '13579', [
    ['odd-peaks', 'X', 25, 'F4 a1*3 b5*4 a9*3'],
    ['odd-hinge', 'X', 25, 'a1*3 a3*3 c5*2 b7*3 b9*3'],
    ['odd-switch', 'X', 25, 'a1*3 a3*2 a5*3 b7*2 b9*4'],
    ['odd-guard', 'X', 30, 'F2 a3*4 b5*2 a7*4 cD*2'],
    ['odd-parade', 'X', 35, 'a1*2 a3*2 a5*2 a7*2 a9*2 bD*4'],
    ['odd-center', 'C', 35, 'F2 a1*1 a3*1 b5*4 c5*4 a7*1 a9*1'],
    ['odd-echo', 'C', 40, 'a[13579] b1*3 b5*3 b9*3'],
  ]],
  ['winds', 'Winds – Dragons', [
    ['wind-duet', 'X', 25, 'W1*4 W2*4 D1*3 D2*3'],
    ['wind-trio', 'X', 25, 'W1*3 W2*3 W3*3 F3 D1*2'],
    ['wind-breezes', 'X', 30, 'N*3 E*2 W*2 S*3 D1*4'],
    ['wind-crossing', 'X', 25, 'E*3 W*3 ax*4 aD*4'],
    ['dragon-vane', 'C', 35, 'F3 NEWS D1*4 D2*3'],
  ]],
  ['369', '369', [
    ['three-mirror', 'X', 30, 'a3*2 a6*3 b9*4 c6*3 c3*2'],
    ['three-relay', 'X', 25, 'F2 a3*3 a6*3 b6*3 b9*3'],
    ['three-garden', 'X', 30, 'F4 a3*2 b6*2 c9*2 D1*4'],
    ['three-hinge', 'X', 30, 'a3*3 a9*3 c6*2 b3*3 b9*3'],
    ['three-echo', 'C', 35, 'a[369] b[369] c3*4 c9*4'],
  ]],
  ['pairs', 'Singles & Pairs', [
    ['pairs-stairs', 'C', 50, 'ax*2 ax+1*2 bx+2*2 bx+3*2 cx+4*2 cx+5*2 F2'],
    ['pairs-branches', 'C', 50, 'F2 ax*2 bx*2 cx*2 ax+1*2 bx+2*2 cx+3*2'],
    ['pairs-evens', 'C', 50, 'F2 a2*2 a4*2 a6*2 a8*2 b[2468]'],
    ['pairs-odds', 'C', 50, 'a[13579] b[13579] c1*2 c9*2'],
    ['pairs-compass', 'C', 60, 'NEWS ax*2 bx*2 cx*2 D1*2 D2*2'],
    ['pairs-one-to-nine', 'C', 60, 'a[123456789] aD*1 N*2 S*2'],
  ]],
];

export const PRACTICE_CARD = cardFrom(
  { id: 'bundled:practice', name: 'Practice Card', description: 'An original card for learning and friendly games.' },
  SECTIONS,
);
