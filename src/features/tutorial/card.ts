/** The five invented hands the lessons teach with (docs/TUTORIAL_SCRIPT.md, section B). Used only by the tutorial. */
import type { Card, CardHand, GroupSize, HandGroup, SuitVar } from '../../card';
import type { TileNumber, Wind } from '../../core';

const num = (size: GroupSize, n: TileNumber, suit: SuitVar = 'a'): HandGroup => ({ size, tile: { t: 'number', suit, n } });
const wind = (size: GroupSize, w: Wind): HandGroup => ({ size, tile: { t: 'wind', wind: w } });
const flowers = (size: GroupSize): HandGroup => ({ size, tile: { t: 'flower' } });

/** Hand ids, for the lessons. */
export const T1 = 'tut-even-stairs';
export const T2 = 'tut-triple-fives';
export const T3 = 'tut-little-ladder';
export const T4 = 'tut-breezes';
export const T5 = 'tut-quiet-pairs';

const hand = (id: string, name: string, value: number, concealed: boolean, groups: HandGroup[]): CardHand => ({
  id, section: concealed ? 'pairs' : 'practice', note: name, value, concealed, groups,
});

export const TUTORIAL_CARD: Card = {
  schemaVersion: 1,
  id: 'bundled:tutorial',
  name: 'Tutorial Card',
  description: 'Five small hands made up for the lessons.',
  sections: [
    { id: 'practice', name: 'Practice hands' },
    { id: 'pairs', name: 'Singles & Pairs' },
  ],
  hands: [
    hand(T1, 'Even Stairs', 25, false, [flowers(3), num(2, 2), num(3, 4), num(2, 6), num(4, 8)]),
    hand(T2, 'Triple Fives', 25, false, [flowers(4), num(3, 5, 'a'), num(3, 5, 'b'), num(4, 5, 'c')]),
    hand(T3, 'Little Ladder', 30, false, [num(3, 1), num(2, 2), num(4, 3), num(2, 4), num(3, 5)]),
    hand(T4, 'Breezes', 30, false, [
      wind(3, 'N'), wind(2, 'E'), wind(2, 'W'), wind(3, 'S'),
      { size: 4, tile: { t: 'dragon', dragon: 'any1' } },
    ]),
    hand(T5, 'Quiet Pairs', 50, true, [wind(2, 'N'), wind(2, 'S'), num(2, 2), num(2, 4), num(2, 6), num(2, 8), flowers(2)]),
  ],
};

export const tutorialHand = (id: string): CardHand => {
  const found = TUTORIAL_CARD.hands.find((h) => h.id === id);
  if (!found) throw new Error(`No tutorial hand ${id}`);
  return found;
};
