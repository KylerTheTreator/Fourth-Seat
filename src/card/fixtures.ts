/** Small original example card for tests and for UI work until the practice card lands. Keep the ids stable. */
import type { TileKind } from '../core';
import type { Card, CardHand } from './types';

/** FF 222 444 666 888: any 1 suit, exposed. */
export const EVENS_HAND: CardHand = {
  id: 'evens-pungs',
  section: '2468',
  value: 25,
  concealed: false,
  groups: [
    { size: 2, tile: { t: 'flower' } },
    { size: 3, tile: { t: 'number', suit: 'a', n: 2 } },
    { size: 3, tile: { t: 'number', suit: 'a', n: 4 } },
    { size: 3, tile: { t: 'number', suit: 'a', n: 6 } },
    { size: 3, tile: { t: 'number', suit: 'a', n: 8 } },
  ],
};

/** 1111 22 3333 DDDD: any run of 3, middle pair and dragons in opposite suits, exposed. */
export const RUN_HAND: CardHand = {
  id: 'run-kongs',
  section: 'run',
  value: 30,
  concealed: false,
  groups: [
    { size: 4, tile: { t: 'number', suit: 'a', n: { v: 'x' } } },
    { size: 2, tile: { t: 'number', suit: 'b', n: { v: 'x', plus: 1 } } },
    { size: 4, tile: { t: 'number', suit: 'a', n: { v: 'x', plus: 2 } } },
    { size: 4, tile: { t: 'dragon', suit: 'c' } },
  ],
};

/** NEWS 11 11 11 DD DD: like numbers in 3 suits, any 2 dragons, concealed, no jokers possible. */
export const PAIRS_HAND: CardHand = {
  id: 'news-pairs',
  section: 'pairs',
  value: 50,
  concealed: true,
  groups: [
    { size: 1, tile: { t: 'wind', wind: 'N' } },
    { size: 1, tile: { t: 'wind', wind: 'E' }, joined: true },
    { size: 1, tile: { t: 'wind', wind: 'W' }, joined: true },
    { size: 1, tile: { t: 'wind', wind: 'S' }, joined: true },
    { size: 2, tile: { t: 'number', suit: 'a', n: { v: 'x' } } },
    { size: 2, tile: { t: 'number', suit: 'b', n: { v: 'x' } } },
    { size: 2, tile: { t: 'number', suit: 'c', n: { v: 'x' } } },
    { size: 2, tile: { t: 'dragon', dragon: 'any1' } },
    { size: 2, tile: { t: 'dragon', dragon: 'any2' } },
  ],
};

export const EXAMPLE_CARD: Card = {
  schemaVersion: 1,
  id: 'bundled:example',
  name: 'Example Card',
  sections: [
    { id: '2468', name: '2468' },
    { id: 'run', name: 'Consecutive Run' },
    { id: 'pairs', name: 'Singles & Pairs' },
  ],
  hands: [EVENS_HAND, RUN_HAND, PAIRS_HAND],
};

/** 14-tile racks that win with the hand of the same id. */
export const WINNING_RACKS: Record<string, TileKind[]> = {
  'evens-pungs': ['F', 'F', '2B', '2B', '2B', '4B', '4B', 'J', '6B', '6B', '6B', '8B', '8B', '8B'],
  'run-kongs': ['4D', '4D', '4D', '4D', '5B', '5B', '6D', '6D', '6D', 'J', 'RD', 'RD', 'RD', 'J'],
  'news-pairs': ['N', 'E', 'W', 'S', '7B', '7B', '7C', '7C', '7D', '7D', 'RD', 'RD', 'WD', 'WD'],
};
