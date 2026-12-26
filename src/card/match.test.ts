import { describe, expect, it } from 'vitest';
import type { TileKind } from '../core';
import { EVENS_HAND, EXAMPLE_CARD, PAIRS_HAND, RUN_HAND, WINNING_RACKS } from './fixtures';
import { analyzeCard, analyzeHand, expandHand, findWinningHands, handsMatchingExposures, winningTiles } from './index';
import { card } from './testing';
import type { CardHand, ExposedGroup } from './types';

const T = (s: string) => s.split(' ') as TileKind[];
const hand = (over: Partial<CardHand> & Pick<CardHand, 'groups'>): CardHand => ({
  id: 'h', section: 's', value: 25, concealed: false, ...over,
});

describe('expandHand', () => {
  it('fills placeholders: same = same, different = different', () => {
    expect(expandHand(EVENS_HAND)).toHaveLength(3);
    // 7 runs x 3 suits x 2 pair suits (dragons take the third suit)
    expect(expandHand(RUN_HAND)).toHaveLength(42);
    // 9 numbers x 3 dragon pairs; swapping suits or dragons gives the same tiles
    expect(expandHand(PAIRS_HAND)).toHaveLength(27);
  });
  it('is memoised per hand object and survives cloning', () => {
    expect(expandHand(RUN_HAND)).toBe(expandHand(RUN_HAND));
    expect(expandHand(structuredClone(RUN_HAND))).toEqual(expandHand(RUN_HAND));
  });
  it('treats literals as filled placeholders', () => {
    const h = hand({
      groups: [
        { size: 4, tile: { t: 'number', suit: 'bam', n: 5 } },
        { size: 4, tile: { t: 'number', suit: 'a', n: { v: 'x' } } },
        { size: 3, tile: { t: 'wind', wind: 'N' } },
        { size: 3, tile: { t: 'wind', wind: 'any1' } },
      ],
    });
    const variants = expandHand(h);
    expect(variants).toHaveLength(2 * 8 * 3);
    for (const v of variants) {
      expect(v.groups[1].kind).not.toMatch(/B|5/);
      expect(v.groups[3].kind).not.toBe('N');
    }
  });
  it('respects numberIn and different number placeholders', () => {
    const h = hand({
      groups: [
        { size: 5, tile: { t: 'number', suit: 'a', n: { v: 'x' } } },
        { size: 5, tile: { t: 'number', suit: 'a', n: { v: 'y' } } },
        { size: 4, tile: { t: 'flower' } },
      ],
      numberIn: { x: [1, 9], y: [1, 2, 3] },
    });
    expect(expandHand(h)).toHaveLength(3 * 5);
  });
  it('leaves out versions the set cannot build', () => {
    const h = hand({
      groups: [
        { size: 2, tile: { t: 'zero' } },
        { size: 2, tile: { t: 'dragon', dragon: 'any1' } },
        { size: 2, tile: { t: 'dragon', suit: 'a' } },
        { size: 4, tile: { t: 'number', suit: 'a', n: 1 } },
        { size: 4, tile: { t: 'number', suit: 'a', n: 2 } },
      ],
    });
    // 3 suits x 3 dragons, minus Dots with any1 = Soap (6 Soaps as pairs)
    expect(expandHand(h)).toHaveLength(8);
  });
});

describe('findWinningHands', () => {
  it('recognises the fixture racks', () => {
    for (const h of EXAMPLE_CARD.hands) {
      const [win, ...rest] = findWinningHands(EXAMPLE_CARD, WINNING_RACKS[h.id], []);
      expect(rest).toEqual([]);
      expect(win).toMatchObject({ handId: h.id, value: h.value, concealed: h.concealed, section: h.section });
      expect(win.groups.reduce((n, g) => n + g.size, 0)).toBe(14);
      expect(win.jokers).toBe(WINNING_RACKS[h.id].filter((t) => t === 'J').length);
      expect(win.singlesAndPairs).toBe(h.id === 'news-pairs');
    }
  });
  it('reports where the jokers sit', () => {
    const [win] = findWinningHands(EXAMPLE_CARD, WINNING_RACKS['run-kongs'], []);
    expect(win.groups.map((g) => [g.kind, g.size, g.jokers])).toEqual([
      ['4D', 4, 0], ['5B', 2, 0], ['6D', 4, 1], ['RD', 4, 1],
    ]);
  });
  it('rejects jokers in singles and pairs (EC-33)', () => {
    expect(findWinningHands(EXAMPLE_CARD, T('F J 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 8B'), [])).toEqual([]);
    expect(findWinningHands(EXAMPLE_CARD, T('N E W J 7B 7B 7C 7C 7D 7D RD RD WD WD'), [])).toEqual([]);
  });
  it('rejects wrong tile counts', () => {
    const rack = WINNING_RACKS['evens-pungs'];
    expect(findWinningHands(EXAMPLE_CARD, rack.slice(1), [])).toEqual([]);
    expect(findWinningHands(EXAMPLE_CARD, [...rack, 'F'], [])).toEqual([]);
    expect(findWinningHands(EXAMPLE_CARD, rack, [{ kind: '2B', size: 3, jokers: 0 }])).toEqual([]);
  });
  it('accepts exposures that equal a whole group, and only those (R8.4, EC-28)', () => {
    const rest = T('F F 2B 2B 2B 6B 6B 6B 8B 8B J');
    const [win] = findWinningHands(EXAMPLE_CARD, rest, [{ kind: '4B', size: 3, jokers: 2 }]);
    expect(win.jokers).toBe(3);
    expect(win.groups[2]).toEqual({ groupIndex: 2, kind: '4B', size: 3, jokers: 2, exposed: true });
    expect(win.groups.filter((g) => g.exposed)).toHaveLength(1);
    // Kong exposed where the hand wants a pung; right total, wrong shape.
    const kong: ExposedGroup = { kind: '4B', size: 4, jokers: 0 };
    expect(findWinningHands(EXAMPLE_CARD, T('F F 2B 2B 2B 6B 6B 6B 8B 8B'), [kong])).toEqual([]);
    expect(findWinningHands(EXAMPLE_CARD, rest, [{ kind: '4C', size: 3, jokers: 0 }])).toEqual([]);
    expect(findWinningHands(EXAMPLE_CARD, rest, [{ kind: 'J', size: 3, jokers: 3 }])).toEqual([]);
  });
  it('needs a separate group for each exposure', () => {
    const h = hand({
      groups: [
        { size: 3, tile: { t: 'flower' } }, { size: 3, tile: { t: 'flower' } },
        { size: 4, tile: { t: 'wind', wind: 'N' } }, { size: 4, tile: { t: 'wind', wind: 'S' } },
      ],
    });
    const f: ExposedGroup = { kind: 'F', size: 3, jokers: 0 };
    const kongs = T('N N N N S S S S');
    expect(findWinningHands(card(h), kongs, [f, f])).toHaveLength(1);
    expect(handsMatchingExposures(card(h), [f, f])).toEqual(['h']);
    expect(handsMatchingExposures(card(h), [f, f, f])).toEqual([]);
  });
  it('never matches a concealed hand with exposures', () => {
    const c = { ...EVENS_HAND, concealed: true };
    const rest = T('F F 2B 2B 2B 6B 6B 6B 8B 8B 8B');
    const pung: ExposedGroup = { kind: '4B', size: 3, jokers: 0 };
    expect(findWinningHands(card(c), rest, [pung])).toEqual([]);
    expect(findWinningHands(card(c), [...rest, ...T('4B 4B 4B')], [])).toHaveLength(1);
    expect(handsMatchingExposures(card(c), [pung])).toEqual([]);
    expect(winningTiles(card(c), rest.slice(1), [pung])).toEqual([]);
  });
  it('lists the best value first when several hands match (EC-49)', () => {
    const cheap = { ...EVENS_HAND, id: 'cheap', value: 20 };
    const wins = findWinningHands(card(cheap, EVENS_HAND), WINNING_RACKS['evens-pungs'], []);
    expect(wins.map((w) => w.value)).toEqual([25, 20]);
  });
  it('gives naturals to the pair when a kind is in a pair and a pung', () => {
    const h = hand({
      groups: [
        { size: 2, tile: { t: 'wind', wind: 'N' } }, { size: 4, tile: { t: 'wind', wind: 'N' } },
        { size: 4, tile: { t: 'flower' } }, { size: 4, tile: { t: 'wind', wind: 'S' } },
      ],
    });
    const [win] = findWinningHands(card(h), T('N N N J J J F F F F S S S S'), []);
    expect(win.groups.map((g) => g.jokers)).toEqual([0, 3, 0, 0]);
    expect(findWinningHands(card(h), T('N J J J J J F F F F S S S S'), [])).toEqual([]);
  });
});

describe('winningTiles', () => {
  it('a gap in a pung takes the tile or a joker', () => {
    expect(winningTiles(EXAMPLE_CARD, T('F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B'), [])).toEqual(['8B', 'J']);
  });
  it('a gap in a pair takes only the tile', () => {
    expect(winningTiles(EXAMPLE_CARD, T('F 2B 2B 2B 4B 4B J 6B 6B 6B 8B 8B 8B'), [])).toEqual(['F']);
  });
  it('a joker in hand can move, so every gap counts', () => {
    expect(winningTiles(EXAMPLE_CARD, T('F F 2B 2B 2B 4B 4B J 6B 6B 6B 8B 8B'), [])).toEqual(['4B', '8B', 'J']);
  });
  it('never waits for a fifth copy', () => {
    const h = hand({
      groups: [
        { size: 5, tile: { t: 'wind', wind: 'N' } }, { size: 5, tile: { t: 'wind', wind: 'S' } },
        { size: 4, tile: { t: 'flower' } },
      ],
    });
    expect(winningTiles(card(h), T('N N N N S S S S J F F F F'), [])).toEqual(['J']);
  });
  it('is empty unless there are 13 tiles one short of a hand', () => {
    expect(winningTiles(EXAMPLE_CARD, WINNING_RACKS['evens-pungs'], [])).toEqual([]);
    expect(winningTiles(EXAMPLE_CARD, T('F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 9C'), [])).toEqual([]);
  });
});

describe('analyzeHand', () => {
  it('describes the best variant', () => {
    const a = analyzeHand(EVENS_HAND, T('F 2B 2B 4B 4B 4B 6B 8B 8B 8B J 9C E'), []);
    expect(a).toMatchObject({ handId: 'evens-pungs', possible: true, distance: 3, jokersUsed: 1 });
    expect(a.variant?.groups[1]).toEqual({ kind: '2B', size: 3 });
    expect(a.spare).toEqual(['9C', 'E']);
    expect(a.keep).toHaveLength(11);
    expect(a.needed.reduce((n, x) => n + x.count, 0)).toBe(3);
    expect(a.needed[0]).toEqual({ kind: 'F', count: 1, jokerOk: false, live: 7 });
    // The joker stands in for the scarcer 2B (2 live) rather than a 6B (3 live).
    expect(a.needed[1]).toEqual({ kind: '6B', count: 2, jokerOk: true, live: 3 });
    expect(a.improves).toEqual(['F', '2B', '6B', 'J']);
  });
  it('counts exposures as tiles in place', () => {
    const a = analyzeHand(EVENS_HAND, T('F F 2C 2C 6C 6C 6C 8C 8C 9D'), [{ kind: '4C', size: 3, jokers: 1 }]);
    expect(a).toMatchObject({ possible: true, distance: 2, spare: ['9D'] });
    expect(a.needed.map((n) => n.kind)).toEqual(['2C', '8C']);
  });
  it('explains blocked hands', () => {
    const pung: ExposedGroup = { kind: '3C', size: 3, jokers: 0 };
    expect(analyzeHand(EVENS_HAND, T('F F'), [pung])).toMatchObject({
      possible: false, distance: 14, blockedBy: 'exposures', variant: null, needed: [], keep: [], spare: ['F', 'F'],
    });
    expect(analyzeHand(PAIRS_HAND, T('N E'), [pung]).blockedBy).toBe('concealed');
    expect(analyzeHand(PAIRS_HAND, T('N E'), [], T('W W W W')).blockedBy).toBe('tiles');
    expect(analyzeHand(PAIRS_HAND, T('N E'), [], T('W W W')).possible).toBe(true);
  });
  it('falls back to jokers while enough are alive', () => {
    const dead = T('2B 2B 2B 2B 2C 2C 2C 2C 2D 2D 2D 2D');
    expect(analyzeHand(EVENS_HAND, T('F F'), [], dead)).toMatchObject({ possible: true });
    expect(analyzeHand(EVENS_HAND, T('F F'), [], [...dead, ...T('J J J J J')])).toMatchObject({ possible: true });
    expect(analyzeHand(EVENS_HAND, T('F F'), [], [...dead, ...T('J J J J J J')]).blockedBy).toBe('tiles');
  });
  it('switches to another suit when the best one is dead', () => {
    const tiles = T('F F 2B 2B 4B 4B 6B 6B 2C 4C');
    expect(analyzeHand(PAIRS_HAND, T('7B 7B 7C 7C 7D'), [], T('7D 7D 7D')).variant?.groups[4].kind).not.toBe('7B');
    expect(analyzeHand(EVENS_HAND, tiles, []).variant?.groups[1].kind).toBe('2B');
  });
  it('ignores blanks', () => {
    expect(analyzeHand(EVENS_HAND, T('F X'), []).spare).toEqual(['X']);
  });
  it('is JSON-safe', () => {
    const a = analyzeHand(EVENS_HAND, T('F 2B'), []);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });
});

describe('analyzeCard', () => {
  it('sorts possible hands first, then by distance', () => {
    const all = analyzeCard(EXAMPLE_CARD, T('F F 2B 2B 6B 6B 6B 8B 8B 9D'), [{ kind: '4B', size: 3, jokers: 0 }]);
    expect(all.map((a) => [a.handId, a.possible])).toEqual([
      ['evens-pungs', true], ['news-pairs', false], ['run-kongs', false], // then by value
    ]);
  });
  it('honours limit and possibleOnly', () => {
    const rack = WINNING_RACKS['news-pairs'];
    expect(analyzeCard(EXAMPLE_CARD, rack, [], [], { limit: 1 }).map((a) => a.handId)).toEqual(['news-pairs']);
    expect(analyzeCard(EXAMPLE_CARD, T('F'), [{ kind: 'F', size: 3, jokers: 0 }], [], { possibleOnly: true })).toEqual([]);
  });
});

describe('handsMatchingExposures', () => {
  it('knows which X hands fit', () => {
    expect(handsMatchingExposures(EXAMPLE_CARD, [])).toEqual(['evens-pungs', 'run-kongs']);
    expect(handsMatchingExposures(EXAMPLE_CARD, [{ kind: '4B', size: 3, jokers: 0 }])).toEqual(['evens-pungs']);
    expect(handsMatchingExposures(EXAMPLE_CARD, [{ kind: '4B', size: 4, jokers: 0 }])).toEqual(['run-kongs']);
  });
  it('two exposures no hand holds together are dead (EC-38)', () => {
    const exposures: ExposedGroup[] = [{ kind: '4B', size: 3, jokers: 0 }, { kind: '6C', size: 3, jokers: 0 }];
    expect(handsMatchingExposures(EXAMPLE_CARD, exposures)).toEqual([]);
  });
  it('uses public tiles for the availability test (EC-39, EC-40)', () => {
    const kong: ExposedGroup[] = [{ kind: '9B', size: 4, jokers: 0 }, { kind: '7B', size: 4, jokers: 1 }];
    // The pair is 8 Crak or 8 Dot.
    expect(handsMatchingExposures(EXAMPLE_CARD, kong, T('8C 8C 8C 8D 8D'))).toEqual(['run-kongs']);
    expect(handsMatchingExposures(EXAMPLE_CARD, kong, T('8C 8C 8C 8D 8D 8D'))).toEqual([]);
    expect(handsMatchingExposures(EXAMPLE_CARD, kong)).toEqual(['run-kongs']);
  });
});
