import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_CARD } from '../../card/fixtures';
import { analyzeCard } from '../../card';
import type { HandAnalysis } from '../../card';
import type { TableSnapshot } from '../../session/types';
import { STORAGE_KEYS } from '../../shared';
import { FIXTURES } from '../dev/fixtures';
import { CardView } from './CardView';
import { TIP_SHOWINGS, closestHands, countTip, getPins, parsePins, pinOwner, reloadPins, setPins, togglePin, wantsTip } from './pins';

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  reloadPins();
});

const owner = (game: string, player = 0) => ({ game, player, saved: true });

describe('pins', () => {
  it('keep the order pinned and survive a reload', () => {
    setPins(owner('a'), togglePin(togglePin([], 'two'), 'one'));
    reloadPins();
    expect(getPins(owner('a'))).toEqual(['two', 'one']);
    setPins(owner('a'), togglePin(getPins(owner('a')), 'two'));
    expect(getPins(owner('a'))).toEqual(['one']);
  });

  it('belong to one player in one game', () => {
    setPins(owner('a', 0), ['x']);
    setPins(owner('a', 1), ['y']);
    expect(getPins(owner('a', 0))).toEqual(['x']);
    expect(getPins(owner('a', 1))).toEqual(['y']);
    expect(getPins(owner('a', 2))).toEqual([]);
    expect(getPins(owner('b', 0))).toEqual([]);
    expect(getPins(null)).toEqual([]);
  });

  it('of an old game are dropped in the end, those of the last few are not', () => {
    for (let i = 0; i < 20; i++) setPins(owner(`g${i}`), ['x']);
    reloadPins();
    expect(getPins(owner('g18'))).toEqual(['x']);
    expect(getPins(owner('g0'))).toEqual([]);
    expect(stored.get(STORAGE_KEYS.pins)!.length).toBeLessThan(1000);
  });

  it('made in a lesson are not stored', () => {
    setPins({ game: 'lesson 1', player: 0, saved: false }, ['x']);
    expect(getPins({ game: 'lesson 1', player: 0, saved: false })).toEqual(['x']);
    expect(stored.size).toBe(0);
  });

  it('survive nonsense in storage', () => {
    for (const bad of [null, 3, 'x', [], { version: 2 }, { version: 1, games: 7, tips: 'a' }, { version: 1, games: [null, { game: 1 }, { game: 'a', players: { 0: 'x' } }] }]) {
      expect(() => parsePins(bad)).not.toThrow();
    }
    expect(parsePins({ version: 1, games: [{ game: 'a', players: { 0: ['x', 3, 'x'], 9: ['y'] } }], tips: 1 })).toEqual({
      version: 1,
      games: [{ game: 'a', players: { 0: ['x'] } }],
      tips: 1,
    });
  });
});

describe('pinOwner', () => {
  it('is nobody on the public screens of pass-and-play', () => {
    const turn: TableSnapshot = { ...FIXTURES.turn(), gameId: 'abc' };
    expect(pinOwner(turn)).toEqual({ game: 'abc', player: turn.viewer, saved: true });
    expect(pinOwner({ ...turn, view: null, viewer: null })).toBeNull();
  });
});

describe('the tip', () => {
  it('stops after a few showings', () => {
    for (let i = 0; i < TIP_SHOWINGS; i++) {
      expect(wantsTip()).toBe(true);
      countTip();
    }
    reloadPins();
    expect(wantsTip()).toBe(false);
  });
  it('stops at the first pin', () => {
    setPins(owner('a'), ['x']);
    expect(wantsTip()).toBe(false);
  });
});

describe('closestHands', () => {
  const hands = (...distances: number[]) => distances.map((distance, i) => ({ handId: `h${i}`, possible: distance < 14, distance }) as HandAnalysis);
  it('takes three, and up to two more that are just as close', () => {
    expect(closestHands(hands(3, 4, 5, 6, 7))).toEqual(['h0', 'h1', 'h2']);
    expect(closestHands(hands(3, 4, 5, 5, 6))).toHaveLength(4);
    expect(closestHands(hands(4, 4, 4, 4, 4, 4, 4))).toHaveLength(5);
  });
  it('leaves out impossible hands', () => {
    expect(closestHands(hands(3, 14, 14, 14))).toEqual(['h0']);
    expect(closestHands([])).toEqual([]);
  });
  it('works on a real analysis', () => {
    const picked = closestHands(analyzeCard(EXAMPLE_CARD, ['F', 'F', '2B', '2B', '4B', '6B', '6B', '8B'], []));
    expect(picked.length).toBeGreaterThanOrEqual(3);
  });
});

describe('the card with pins', () => {
  const nothing = () => {};
  const html = (ids?: string[]) =>
    renderToStaticMarkup(<CardView card={EXAMPLE_CARD} pins={ids && { ids, onToggle: nothing, onClear: nothing }} />);
  const [first, second] = EXAMPLE_CARD.hands;

  it('shows pinned hands first, in the order pinned, and marked in their own section', () => {
    const out = html([second.id, first.id, 'not-on-this-card']);
    expect(out.indexOf('Unpin all')).toBeGreaterThan(-1);
    expect(out.indexOf('Unpin all')).toBeLessThan(out.indexOf('class="cv-section"'));
    expect(out.match(/aria-pressed="true" aria-label="Pin /g)).toHaveLength(4);
  });
  it('has a pin on every hand, and no group without pins', () => {
    const out = html([]);
    expect(out.match(/aria-label="Pin /g)).toHaveLength(EXAMPLE_CARD.hands.length);
    expect(out).not.toContain('Unpin all');
  });
  it('is the plain card where pinning makes no sense', () => {
    expect(html()).not.toContain('cv-pin');
  });
});
