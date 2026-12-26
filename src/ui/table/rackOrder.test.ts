import { describe, expect, it } from 'vitest';
import { idsOfKind } from '../../core';
import type { TileKind } from '../../core';
import { moveTile, pressSort, reconcile, slotCount, sortRack } from './rackOrder';

const id = (kind: TileKind, copy = 0) => idsOfKind(kind)[copy];
const [b1, b2, c1, c9, d1, n, j] = [id('1B'), id('2B'), id('1C'), id('9C'), id('1D'), id('N'), id('J')];

describe('slotCount', () => {
  it('keeps 14 slots until seven tiles or fewer can be concealed', () => {
    expect(slotCount(0, 13)).toBe(14);
    expect(slotCount(4, 9)).toBe(14);
    expect(slotCount(7, 6)).toBe(7);
    expect(slotCount(7, 7)).toBe(7);
    expect(slotCount(6, 8)).toBe(8);
    expect(slotCount(0, 15)).toBe(15);
  });
});

describe('sortRack', () => {
  it('sorts by suit or by number', () => {
    expect(sortRack([j, d1, n, c1, b2, b1], 'suit')).toEqual([b1, b2, c1, d1, n, j]);
    expect(sortRack([j, d1, n, c1, b2, b1], 'number')).toEqual([b1, c1, d1, b2, n, j]);
  });
});

describe('reconcile', () => {
  it('starts sorted, with the drawn tile last', () => {
    expect(reconcile(undefined, [b1, c1, n], 4, b1).slots).toEqual([c1, n, b1, null]);
    expect(reconcile(undefined, [n, c1, b1], 4, null).slots).toEqual([b1, c1, n, null]);
  });

  it('returns the same object when nothing changed', () => {
    const order = reconcile(undefined, [b1, c1], 3, null);
    expect(reconcile(order, [c1, b1], 3, null)).toBe(order);
    const moved = moveTile(order, 0, 2);
    expect(reconcile(moved, [b1, c1], 3, null)).toBe(moved);
  });

  it('keeps a hand-made order: gaps stay, new tiles go after the last one', () => {
    const order = { slots: [n, null, b1, c1, null], sort: 'suit' as const, auto: false };
    expect(reconcile(order, [n, b1, c1, j], 5, j).slots).toEqual([n, null, b1, c1, j]);
    expect(reconcile(order, [n, c1], 5, null).slots).toEqual([n, null, null, c1, null]);
    const full = { ...order, slots: [n, null, b1, c1, d1] };
    expect(reconcile(full, [n, b1, c1, d1, j], 5, j).slots).toEqual([n, j, b1, c1, d1]);
  });

  it('closes the gaps when the rack shrinks to one tier', () => {
    const order = { slots: [n, null, b1, null, null, c1, null, null], sort: 'suit' as const, auto: false };
    expect(reconcile(order, [n, b1, c1], 7, null).slots).toEqual([n, b1, c1, null, null, null, null]);
  });
});

describe('moveTile', () => {
  const order = { slots: [b1, b2, c1, c9, null], sort: 'suit' as const, auto: true };
  it('slides the tiles between', () => {
    expect(moveTile(order, 0, 2).slots).toEqual([b2, c1, b1, c9, null]);
    expect(moveTile(order, 3, 0).slots).toEqual([c9, b1, b2, c1, null]);
  });
  it('drops into a gap, and stops the automatic sorting', () => {
    expect(moveTile(order, 1, 4)).toEqual({ slots: [b1, null, c1, c9, b2], sort: 'suit', auto: false });
  });
  it('ignores moves that make no sense', () => {
    expect(moveTile(order, 4, 0)).toBe(order);
    expect(moveTile(order, 0, 0)).toBe(order);
    expect(moveTile(order, 0, 9)).toBe(order);
  });
});

describe('pressSort', () => {
  it('sorts the drawn tile in, and it stays there', () => {
    const drawnLast = reconcile(undefined, [b1, c1, n], 4, b1);
    const sorted = pressSort(drawnLast, b1);
    expect(sorted).toMatchObject({ slots: [b1, c1, n, null], sort: 'suit' });
    expect(reconcile(sorted, [b1, c1, n], 4, b1)).toBe(sorted);
    expect(pressSort(sorted, b1).sort).toBe('number');
    expect(reconcile(sorted, [b2, c1, n], 4, b2).slots).toEqual([c1, n, b2, null]);
  });

  it('sorts and closes gaps, then toggles between suit and number', () => {
    const messy = { slots: [d1, null, b2, b1], sort: 'suit' as const, auto: false };
    const bySuit = pressSort(messy);
    expect(bySuit).toEqual({ slots: [b1, b2, d1, null], sort: 'suit', auto: true, settled: null });
    const byNumber = pressSort(bySuit);
    expect(byNumber).toEqual({ slots: [b1, d1, b2, null], sort: 'number', auto: true, settled: null });
    expect(pressSort(byNumber).sort).toBe('suit');
  });
});
