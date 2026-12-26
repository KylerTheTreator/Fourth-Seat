import { describe, expect, it } from 'vitest';
import { copiesOf, countKinds, kindIndex } from '../core';
import { EXAMPLE_CARD, WINNING_RACKS } from './fixtures';
import { isSinglesAndPairs } from './index';

describe('example card fixture', () => {
  it('has 14-tile hands in known sections, each with a 14-tile example rack', () => {
    const sections = new Set(EXAMPLE_CARD.sections.map((s) => s.id));
    for (const hand of EXAMPLE_CARD.hands) {
      expect(hand.groups.reduce((n, g) => n + g.size, 0)).toBe(14);
      expect(sections.has(hand.section)).toBe(true);
      const rack = WINNING_RACKS[hand.id];
      expect(rack).toHaveLength(14);
      const counts = countKinds(rack);
      for (const k of rack) expect(counts[kindIndex(k)]).toBeLessThanOrEqual(copiesOf(k));
    }
  });
  it('is plain JSON', () => {
    expect(JSON.parse(JSON.stringify(EXAMPLE_CARD))).toEqual(EXAMPLE_CARD);
  });
  it('detects singles-and-pairs hands', () => {
    expect(EXAMPLE_CARD.hands.map(isSinglesAndPairs)).toEqual([false, false, true]);
  });
});
