import { describe, expect, it } from 'vitest';
import { EVENS_HAND, EXAMPLE_CARD, PAIRS_HAND, RUN_HAND } from './fixtures';
import { BUNDLED_CARDS, tooManyVariants, validateCard, validateHand } from './index';
import { card } from './testing';
import type { CardHand, HandGroup } from './types';

const codes = (input: unknown) => validateCard(input).issues.map((i) => i.code);
const withGroups = (...groups: HandGroup[]): CardHand => ({ ...EVENS_HAND, groups });
const num = (size: HandGroup['size'], n: 1 | 2 | 3 | 4 | 5, suit: 'a' | 'b' | 'c' | 'bam' | 'dot' = 'a'): HandGroup => ({
  size, tile: { t: 'number', suit, n },
});

describe('validateCard', () => {
  it('accepts every shipped card unchanged and without warnings', () => {
    for (const c of [EXAMPLE_CARD, ...BUNDLED_CARDS]) expect(validateCard(c)).toEqual({ ok: true, card: c, issues: [] });
  });
  it('never throws on junk', () => {
    const cyclic: Record<string, unknown> = { schemaVersion: 1 };
    cyclic.hands = [cyclic];
    const hostile = { get schemaVersion() { throw new Error('boo'); } };
    for (const junk of [null, undefined, 3, 'x', [], {}, cyclic, hostile, { schemaVersion: 2 }, { schemaVersion: 1, hands: [null, 4, {}, { groups: [null] }, { groups: 5 }] }]) {
      const result = validateCard(junk);
      expect(result.ok).toBe(false);
      expect(result.issues.every((i) => i.message.length > 5)).toBe(true);
    }
  });
  it('drops unknown fields and trims text', () => {
    const dirty = structuredClone(EXAMPLE_CARD) as unknown as Record<string, unknown> & { hands: Record<string, unknown>[] };
    dirty.evil = 1;
    dirty.name = '  Example Card ';
    dirty.hands[0].evil = 1;
    dirty.hands[1].note = '   ';
    expect(validateCard(dirty)).toEqual({ ok: true, card: EXAMPLE_CARD, issues: [] });
  });
  it('finds card-level problems', () => {
    expect(codes({ ...EXAMPLE_CARD, hands: [] })).toEqual(['empty']);
    expect(codes({ ...EXAMPLE_CARD, sections: EXAMPLE_CARD.sections.slice(1) })).toEqual(['unknown-section']);
    expect(codes({ ...EXAMPLE_CARD, name: '' })).toEqual(['schema']);
    expect(codes(card({ ...EVENS_HAND, section: 's' }, { ...RUN_HAND, section: 's', id: EVENS_HAND.id }))).toEqual(['duplicate-id']);
  });
  it('stops early on a card built to freeze the app', () => {
    const wild = (id: number): CardHand => ({
      ...EVENS_HAND, id: `w${id}`, section: 's',
      groups: [
        ...(['a', 'b', 'c'] as const).map((suit): HandGroup => ({ size: 1, tile: { t: 'number', suit, n: { v: 'x' } } })),
        { size: 1, tile: { t: 'number', suit: 'a', n: { v: 'y' } } },
        ...(['any1', 'any2', 'any3', 'any4'] as const).map((wind): HandGroup => ({ size: 1, tile: { t: 'wind', wind } })),
        ...(['any1', 'any2', 'any3'] as const).map((dragon): HandGroup => ({ size: 1, tile: { t: 'dragon', dragon } })),
        { size: 3, tile: { t: 'flower' } },
      ],
    });
    expect(validateHand(wild(0))).toEqual([]);
    expect(codes(card(...Array.from({ length: 200 }, (_, i) => wild(i))))).toEqual(['schema']);
  });
  it('warns when the same hand is written twice, whatever the placeholder names or order', () => {
    const swap = { a: 'b', b: 'c', c: 'a' } as const;
    const renamed: CardHand = {
      ...RUN_HAND, id: 'again', section: 's',
      groups: [...RUN_HAND.groups].reverse().map((g) => {
        const t = g.tile;
        return 'suit' in t ? { size: g.size, tile: { ...t, suit: swap[t.suit as 'a'] } } : g;
      }),
    };
    const result = validateCard(card({ ...RUN_HAND, section: 's' }, renamed));
    expect(result.ok).toBe(true);
    expect(result.issues).toMatchObject([{ code: 'duplicate-hand', severity: 'warning', handId: 'again' }]);
    // Numbered within the section, as the editor does.
    const two = validateCard({
      ...card({ ...EVENS_HAND, section: 's' }, { ...RUN_HAND, section: 't' }, renamed),
      sections: [{ id: 's', name: 'One' }, { id: 't', name: 'Runs' }],
    });
    expect(two.issues.map((i) => i.message)).toEqual(['This is the same as hand 1 in Runs.']);
  });
});

describe('cards with a lot of "any" choices', () => {
  const v = (size: HandGroup['size'], suit: 'a' | 'b' | 'c', name: 'x' | 'y'): HandGroup => ({ size, tile: { t: 'number', suit, n: { v: name } } });
  const dragon = (size: HandGroup['size'], d: 'any1' | 'any2' | 'any3'): HandGroup => ({ size, tile: { t: 'dragon', dragon: d } });
  const wind = (w: 'any1' | 'any2' | 'any3' | 'any4'): HandGroup => ({ size: 1, tile: { t: 'wind', wind: w } });
  const many = (n: number, ...groups: HandGroup[]) => ({
    ...EXAMPLE_CARD, hands: Array.from({ length: n }, (_, i) => ({ ...withGroups(...groups), id: `h${i}` })),
  });

  it('allows generous home-made cards', () => {
    // Every placeholder there is, and 60 hands with any two numbers, any suits and any dragon.
    expect(validateCard(many(1, v(1, 'a', 'x'), v(3, 'b', 'y'), v(1, 'c', 'x'), wind('any1'), wind('any2'), wind('any3'), wind('any4'), dragon(1, 'any1'), dragon(1, 'any2'), dragon(3, 'any3'))).ok).toBe(true);
    expect(validateCard(many(60, v(4, 'a', 'x'), v(4, 'b', 'y'), v(4, 'c', 'x'), dragon(2, 'any1'))).ok).toBe(true);
  });
  it('refuses one that would freeze the bots for seconds at every move', () => {
    expect(validateCard(many(150, v(1, 'a', 'x'), v(3, 'b', 'y'), v(4, 'c', 'x'), dragon(1, 'any1'), dragon(2, 'any2'), dragon(3, 'any3'))).ok).toBe(false);
  });
  it('counts impossible hands too, before trying every version of them', () => {
    const zeros: HandGroup = { size: 2, tile: { t: 'zero' } };
    const impossible = [v(1, 'a', 'x'), v(1, 'b', 'x'), v(1, 'c', 'x'), v(1, 'a', 'y'), wind('any1'), wind('any2'), wind('any3'), wind('any4'), dragon(1, 'any1'), dragon(1, 'any2'), dragon(1, 'any3'), zeros, zeros, zeros];
    expect(validateCard(many(1, ...impossible)).issues.map((i) => i.code)).toContain('infeasible');
    const started = performance.now();
    const result = validateCard(many(200, ...impossible));
    // All 200 of them took half a minute.
    expect(performance.now() - started).toBeLessThan(3_000);
    expect(result.issues.at(-1)?.message).toMatch(/too many hands/);
    expect(tooManyVariants(many(200, ...impossible).hands)).toBe(true);
    expect(tooManyVariants(EXAMPLE_CARD.hands)).toBe(false);
  });
});

describe('validateHand', () => {
  const issues = (h: CardHand) => validateHand(h).map((i) => i.code);
  it('accepts good hands', () => {
    for (const h of [EVENS_HAND, RUN_HAND, PAIRS_HAND]) expect(validateHand(h)).toEqual([]);
  });
  it('counts tiles', () => {
    expect(validateHand(withGroups(num(4, 1), num(4, 2), num(4, 3)))).toMatchObject([
      { code: 'tile-count', message: 'This hand has 12 tiles. It needs exactly 14: add 2 more.', handId: EVENS_HAND.id },
    ]);
    expect(issues(withGroups(num(6, 1), num(6, 2), num(4, 3)))).toEqual(['tile-count']);
    expect(issues(withGroups())).toEqual(['empty']);
  });
  it('checks the value', () => {
    for (const value of [0, -5, 2.5, NaN, 1e9]) expect(issues({ ...EVENS_HAND, value })).toEqual(['bad-value']);
  });
  it('finds infeasible hands and points at the group', () => {
    const pairs = withGroups(num(2, 1), num(2, 1), num(2, 1), num(4, 2), num(4, 3));
    expect(validateHand(pairs)).toMatchObject([{ code: 'infeasible', groupIndex: 0 }]);
    // 5 + 5 of one tile needs 6 jokers: fine. 6 + 6 needs 8, and a quint of another tile a 9th.
    expect(issues(withGroups(num(5, 1), num(5, 1), num(4, 2)))).toEqual([]);
    expect(issues(withGroups(num(6, 1), num(6, 1), num(2, 1)))).toEqual(['infeasible']);
    expect(issues(withGroups(num(4, 1), num(4, 1, 'b'), num(4, 1, 'c'), num(2, 1, 'bam')))).toEqual(['infeasible']);
    const run = (plus: number): HandGroup => ({ size: 5, tile: { t: 'number', suit: 'a', n: { v: 'x', plus } } });
    expect(issues(withGroups(run(8), run(0), num(4, 1)))).toEqual(['infeasible']); // x can only be 1, but 1 is taken
    expect(issues(withGroups(run(8), run(0), num(4, 2)))).toEqual([]);
  });
  it('survives broken drafts', () => {
    const broken = { ...EVENS_HAND, groups: [{ size: 9, tile: { t: 'flower' } }, { size: 2, tile: { t: 'moon' } }] };
    expect(validateHand(broken as unknown as CardHand)).toMatchObject([
      { code: 'schema', groupIndex: 0 }, { code: 'schema', groupIndex: 1 },
    ]);
    expect(validateHand(undefined as unknown as CardHand)).toMatchObject([{ code: 'schema' }]);
    expect(issues({ ...RUN_HAND, numberIn: { x: [] } })).toEqual(['schema']);
  });
});
