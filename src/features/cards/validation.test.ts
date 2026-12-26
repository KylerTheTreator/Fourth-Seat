import { describe, expect, it } from 'vitest';
import { validateCard } from '../../card';
import type { CardHand } from '../../card';
import { EVENS_HAND, EXAMPLE_CARD } from '../../card/fixtures';
import { newCard } from './library';
import { cardWarnings, handProblems, playableCard, unplayableReason } from './validation';

describe('validation', () => {
  it('explains a short hand and accepts a good one', () => {
    expect(handProblems(EVENS_HAND)).toEqual([]);
    const short = { ...EVENS_HAND, groups: EVENS_HAND.groups.slice(0, 2) };
    expect(handProblems(short)[0].message).toContain('add 9 more');
    expect(handProblems({ ...EVENS_HAND, groups: [] })).toHaveLength(1);
  });
  it('warns about a hand typed twice', () => {
    const card = { ...EXAMPLE_CARD, hands: [EVENS_HAND, { ...EVENS_HAND, id: 'again' }] };
    expect([...cardWarnings(card).keys()]).toEqual(['again']);
  });
  it('makes a card the validator accepts, or nothing', () => {
    const draft = { ...newCard(''), hands: [{ ...EVENS_HAND, section: 's2' }] };
    draft.sections[1].name = ' ';
    expect(validateCard(playableCard(draft)).ok).toBe(true);
    expect(playableCard(newCard('Empty'))).toBeNull();
  });
  it('refuses a card over the whole-card limit and says why', () => {
    const huge: CardHand = {
      ...EVENS_HAND,
      groups: [
        { size: 2, tile: { t: 'number', suit: 'a', n: { v: 'x' } } },
        { size: 2, tile: { t: 'number', suit: 'b', n: { v: 'y' } } },
        ...(['any1', 'any2', 'any3'] as const).map((wind) => ({ size: 2, tile: { t: 'wind', wind } }) as const),
        ...(['any1', 'any2'] as const).map((dragon) => ({ size: 2, tile: { t: 'dragon', dragon } }) as const),
      ],
    };
    const card = { ...EXAMPLE_CARD, hands: Array.from({ length: 60 }, (_, i) => ({ ...huge, id: `h${i}` })) };
    expect(playableCard({ ...card, hands: [huge] })).not.toBeNull();
    expect(playableCard(card)).toBeNull();
    expect(unplayableReason(card)).toMatch(/too many hands/);
    expect(unplayableReason(EXAMPLE_CARD)).toBeNull();
  });
});
