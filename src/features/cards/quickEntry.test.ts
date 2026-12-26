import { describe, expect, it } from 'vitest';
import { EXAMPLE_CARD } from '../../card/fixtures';
import type { HandGroup } from '../../card';
import { formatHandText, parseHandText } from './quickEntry';

const groups = (text: string): HandGroup[] => {
  const parsed = parseHandText(text);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.groups;
};
const num = (n: number, suit = 'a') => ({ t: 'number', suit, n });

describe('parseHandText', () => {
  it('reads a printed line', () => {
    expect(groups('FF 2222 44 6666 88')).toEqual([
      { size: 2, tile: { t: 'flower' } },
      { size: 4, tile: num(2) },
      { size: 2, tile: num(4) },
      { size: 4, tile: num(6) },
      { size: 2, tile: num(8) },
    ]);
  });
  it('splits a mixed word into joined groups', () => {
    expect(groups('NEWS').map((g) => [g.size, !!g.joined])).toEqual([[1, false], [1, true], [1, true], [1, true]]);
    expect(groups('2026').map((g) => g.tile.t)).toEqual(['number', 'zero', 'number', 'number']);
  });
  it('applies suit marks to the word', () => {
    expect(groups('2468b').every((g) => g.tile.t === 'number' && g.tile.suit === 'b')).toBe(true);
    expect(groups('11a22b DDDc 333.dot').map((g) => ('suit' in g.tile ? g.tile.suit : null))).toEqual([
      'a', 'b', 'c', 'dot',
    ]);
  });
  it('reads placeholders, any winds and dragons', () => {
    expect(groups('111~ 222~ 33^')[1].tile).toEqual({ t: 'number', suit: 'a', n: { v: 'x', plus: 1 } });
    expect(groups('33^')[0].tile).toEqual({ t: 'number', suit: 'a', n: { v: 'y', plus: 2 } });
    expect(groups('WWW* DD*2 RRR')).toMatchObject([
      { size: 3, tile: { t: 'wind', wind: 'any1' } },
      { size: 2, tile: { t: 'dragon', dragon: 'any2' } },
      { size: 3, tile: { t: 'dragon', dragon: 'red' } },
    ]);
  });
  it('is case-insensitive and accepts commas', () => {
    expect(groups('ff, ddd')).toEqual(groups('FF DDD'));
  });
  it('explains mistakes', () => {
    for (const bad of ['QQ', '1111111', 'FFb', 'NN*', 'FF~', 'DD*4', '1'.repeat(3) + '?', '1 '.repeat(15)]) {
      const parsed = parseHandText(bad);
      expect(parsed.ok, bad).toBe(false);
    }
  });
});

describe('formatHandText', () => {
  it('round-trips the fixture hands', () => {
    for (const hand of EXAMPLE_CARD.hands) {
      const text = formatHandText(hand.groups);
      expect(groups(text), text).toEqual(hand.groups);
    }
    expect(formatHandText(EXAMPLE_CARD.hands[0].groups)).toBe('FF 222 444 666 888');
    expect(formatHandText(EXAMPLE_CARD.hands[2].groups)).toBe('NEWS 11~ 11b~ 11c~ DD* DD*2');
  });
  it('round-trips typed lines', () => {
    expect(formatHandText(groups('2468b 13a 1a3b'))).toBe('2468b 13 1a3b');
    for (const line of ['FF 2026 222b 222b', 'NEWS 1111 22b 3333 DD', 'FFFF 0 GGG HH 99.bam', '11a11a 2222']) {
      const typed = groups(line);
      expect(groups(formatHandText(typed)), line).toEqual(typed);
    }
  });
  it('separates runs that would otherwise merge', () => {
    const two: HandGroup[] = [
      { size: 1, tile: { t: 'zero' } },
      { size: 1, tile: { t: 'zero' }, joined: true },
    ];
    expect(formatHandText(two)).toBe('0_0');
    expect(groups('0_0')).toEqual(two);
  });
  it('writes out offsets a digit cannot show', () => {
    const low: HandGroup[] = [{ size: 3, tile: { t: 'number', suit: 'b', n: { v: 'x', plus: -1 } } }];
    expect(formatHandText(low)).toBe('3<x-1>b');
    expect(groups('3<x-1>b')).toEqual(low);
  });
});
