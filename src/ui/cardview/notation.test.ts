import { describe, expect, it } from 'vitest';
import { EXAMPLE_CARD, PAIRS_HAND, RUN_HAND } from '../../card/fixtures';
import { exampleGroups, fallbackNotation, sampleKinds } from './notation';

describe('fallback notation', () => {
  it('prints samples and colours suits in order of appearance', () => {
    expect(fallbackNotation(RUN_HAND).map((t) => [t.text, t.color])).toEqual([
      ['1111', 'suit1'], ['22', 'suit2'], ['3333', 'suit1'], ['DDDD', 'suit3'],
    ]);
    expect(fallbackNotation(PAIRS_HAND).map((t) => t.text).join('|')).toBe('N|E|W|S|11|11|11|DD|DD');
  });
  it('fills placeholders with different things', () => {
    expect(sampleKinds(RUN_HAND)).toEqual(['1B', '2C', '3B', 'WD']);
    expect(sampleKinds(PAIRS_HAND)).toEqual(['N', 'E', 'W', 'S', '1B', '1C', '1D', 'RD', 'GD']);
  });
  it('gives 14 example tiles', () => {
    for (const hand of EXAMPLE_CARD.hands) expect(exampleGroups(hand).flat()).toHaveLength(14);
  });
});
