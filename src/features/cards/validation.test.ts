import { describe, expect, it } from 'vitest';
import { validateCard } from '../../card';
import { EVENS_HAND, EXAMPLE_CARD } from '../../card/fixtures';
import { newCard } from './library';
import { cardWarnings, handProblems, playableCard } from './validation';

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
});
