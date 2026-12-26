import { describe, expect, it } from 'vitest';
import { EVENS_HAND, PAIRS_HAND, RUN_HAND } from './fixtures';
import { describeHand, handNotation, handNote, handText } from './index';
import type { CardHand, HandGroup, TilePattern } from './types';

const hand = (groups: HandGroup[], over: Partial<CardHand> = {}): CardHand => ({
  id: 'h', section: 's', value: 25, concealed: false, groups, ...over,
});
const n = (size: HandGroup['size'], suit: 'a' | 'b' | 'c' | 'bam', plus: number): HandGroup => ({
  size, tile: { t: 'number', suit, n: { v: 'x', plus } },
});
const g = (size: HandGroup['size'], tile: TilePattern): HandGroup => ({ size, tile });

describe('handNotation', () => {
  it('prints groups with a colour per suit placeholder', () => {
    expect(handNotation(RUN_HAND)).toEqual([
      { groupIndex: 0, text: '1111', color: 'suit1', joined: false },
      { groupIndex: 1, text: '22', color: 'suit2', joined: false },
      { groupIndex: 2, text: '3333', color: 'suit1', joined: false },
      { groupIndex: 3, text: 'DDDD', color: 'suit3', joined: false },
    ]);
  });
  it('gives plain text', () => {
    expect(handText(EVENS_HAND)).toBe('FF 222 444 666 888');
    expect(handText(PAIRS_HAND)).toBe('NEWS 11 11 11 DD DD');
  });
  it('prints named dragons, zeros and sample winds', () => {
    const h = hand([
      g(3, { t: 'dragon', dragon: 'red' }), g(3, { t: 'dragon', dragon: 'green' }), g(4, { t: 'zero' }),
      g(4, { t: 'wind', wind: 'any1' }),
    ]);
    expect(handText(h)).toBe('RRR GGG 0000 NNNN');
  });
  it('works on unfinished and impossible drafts', () => {
    expect(handNotation(hand([]))).toEqual([]);
    expect(handText(hand([n(3, 'a', 8), n(3, 'a', -1)]))).toBe('999 ???');
    const winds = (['N', 'E', 'W', 'S', 'any1'] as const).map((wind) => g(1, { t: 'wind', wind }));
    expect(handText(hand(winds))).toBe('N E W S ?');
  });
});

describe('describeHand', () => {
  it.each<[string, CardHand]>([
    ['Any 1 suit', EVENS_HAND],
    ['Any 3 consecutive numbers, any 2 suits, dragon of the third suit', RUN_HAND],
    ['Any like numbers, any 3 suits, any 2 dragons', PAIRS_HAND],
    ['Any 2 consecutive numbers, any 2 suits, matching dragons', hand([
      n(4, 'a', 0), n(4, 'b', 1), g(3, { t: 'dragon', suit: 'a' }), g(3, { t: 'dragon', suit: 'b' }),
    ])],
    ['Any like odd numbers, any 3 suits', hand([n(4, 'a', 0), n(4, 'b', 0), n(4, 'c', 0), g(2, { t: 'flower' })], {
      numberIn: { x: [1, 3, 5, 7, 9] },
    })],
    ['Any numbers spaced like 1-3-5, Bams only, any wind', hand([
      n(4, 'bam', 0), n(4, 'bam', 2), n(4, 'bam', 4), g(2, { t: 'wind', wind: 'any1' }),
    ])],
    ['Exactly as shown', hand([g(6, { t: 'flower' }), g(4, { t: 'wind', wind: 'N' }), g(4, { t: 'dragon', dragon: 'red' })])],
  ])('%s', (text, h) => expect(describeHand(h)).toBe(text));

  it('is used unless the hand has its own note', () => {
    expect(handNote(EVENS_HAND)).toBe('Any 1 suit');
    expect(handNote({ ...EVENS_HAND, note: 'One colour' })).toBe('One colour');
  });
});
