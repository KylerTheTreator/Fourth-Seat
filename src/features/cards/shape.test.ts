import { describe, expect, it } from 'vitest';
import { EXAMPLE_CARD } from '../../card/fixtures';
import { parseCardShape } from './shape';

const good = () => structuredClone(EXAMPLE_CARD) as unknown as Record<string, any>;
const parsed = (input: unknown) => {
  const result = parseCardShape(input);
  if (!result.ok) throw new Error(result.error);
  return result.card;
};

describe('parseCardShape', () => {
  it('accepts a real card and drops unknown fields', () => {
    const input = good();
    input.extra = 1;
    input.hands[0].evil = '<script>';
    input.hands[0].groups[0].tile.extra = 2;
    expect(parsed(input)).toEqual(EXAMPLE_CARD);
  });
  it('allows unfinished drafts', () => {
    const input = good();
    input.hands[0].groups = [];
    expect(parsed(input).hands[0].groups).toEqual([]);
  });
  it('repairs duplicate ids and unknown sections', () => {
    const input = good();
    input.hands[1].id = input.hands[0].id;
    input.hands[2].section = 'nowhere';
    const card = parsed(input);
    expect(new Set(card.hands.map((h) => h.id)).size).toBe(3);
    expect(card.hands[2].section).toBe('other');
    expect(card.sections.at(-1)).toEqual({ id: 'other', name: 'Other' });
  });
  it('rejects wrong shapes', () => {
    const breakers: ((c: Record<string, any>) => void)[] = [
      (c) => (c.schemaVersion = 2),
      (c) => delete c.hands,
      (c) => (c.id = '__proto__'),
      (c) => (c.name = 5),
      (c) => (c.hands[0].value = '25'),
      (c) => (c.hands[0].value = -1),
      (c) => (c.hands[0].concealed = 'no'),
      (c) => (c.hands[0].groups[0].size = 7),
      (c) => (c.hands[0].groups[0].tile = { t: 'joker' }),
      (c) => (c.hands[0].groups[1].tile.n = 10),
      (c) => (c.hands[0].groups[1].tile.suit = 'd'),
      (c) => (c.hands = new Array(1000).fill(c.hands[0])),
    ];
    for (const [i, breaker] of breakers.entries()) {
      const input = good();
      breaker(input);
      expect(parseCardShape(input).ok, `case ${i}`).toBe(false);
    }
    for (const input of [null, 1, 'x', [], {}]) expect(parseCardShape(input).ok).toBe(false);
  });
});
