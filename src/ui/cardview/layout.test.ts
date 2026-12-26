import { describe, expect, it } from 'vitest';
import { analyzeHand } from '../../card';
import { EVENS_HAND, EXAMPLE_CARD } from '../../card/fixtures';
import type { TileKind } from '../../core';
import { laidOutHand } from './layout';

const flat = (tiles: TileKind[]) =>
  laidOutHand(EVENS_HAND, analyzeHand(EVENS_HAND, tiles, []))
    .flat()
    .map((t) => (t.missing ? `(${t.kind})` : t.kind))
    .join(' ');

describe('laidOutHand', () => {
  it('shows a full example without an analysis', () => {
    for (const hand of EXAMPLE_CARD.hands) {
      const tiles = laidOutHand(hand).flat();
      expect(tiles).toHaveLength(14);
      expect(tiles.some((t) => t.missing)).toBe(false);
    }
  });
  it('fades what is missing and places jokers', () => {
    const out = flat(['F', '2B', '2B', 'J', '4B', '4B', '4B', '9D']);
    expect(out).toBe('F (F) 2B 2B J 4B 4B 4B (6B) (6B) (6B) (8B) (8B) (8B)');
  });
  it('counts exposed groups as in place', () => {
    const analysis = analyzeHand(EVENS_HAND, ['F', 'F'], [{ kind: '2B', size: 3, jokers: 0 }]);
    const laid = laidOutHand(EVENS_HAND, analysis);
    expect(laid[1]).toEqual(Array(3).fill({ kind: '2B', missing: false }));
    expect(laid.flat().filter((t) => t.missing)).toHaveLength(9);
  });
  it('gives nothing for a draft', () => {
    expect(laidOutHand({ ...EVENS_HAND, groups: [{ size: 2, tile: { t: 'number', suit: 'a', n: { v: 'x', plus: 9 } } }] })).toEqual([]);
  });
});
