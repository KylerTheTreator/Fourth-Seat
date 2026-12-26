import { describe, expect, it } from 'vitest';
import {
  ALL_KINDS, STANDARD_KINDS, acrossFrom, copiesOf, countKinds, createRng, fullSet, idsOfKind, isJoker, kindIndex,
  kindName, kindOf, leftOf, matchingDragon, passTarget, relativePosition, restoreRng, rightOf, seatWind, seatsAfter,
  sortTiles, tileInfo, turnDistance,
} from './index';

describe('tiles', () => {
  it('has 152 tiles with the right copies of each kind', () => {
    const counts = countKinds(fullSet().map(kindOf));
    expect(fullSet()).toHaveLength(152);
    for (const k of STANDARD_KINDS) expect(counts[kindIndex(k)]).toBe(copiesOf(k));
    expect(counts[kindIndex('X')]).toBe(0);
    expect(fullSet(4)).toHaveLength(156);
    expect(kindOf(155)).toBe('X');
  });
  it('round-trips kinds and ids', () => {
    for (const k of ALL_KINDS) for (const id of idsOfKind(k)) expect(kindOf(id)).toBe(k);
    expect(kindOf(0)).toBe('1B');
    expect(kindOf(151)).toBe('J');
    expect(isJoker(144)).toBe(true);
    expect(isJoker(143)).toBe(false);
    expect(() => kindOf(160)).toThrow(RangeError);
    expect(() => kindOf(-1)).toThrow(RangeError);
  });
  it('describes and names kinds', () => {
    expect(tileInfo('7D')).toEqual({ type: 'suited', suit: 'dot', number: 7 });
    expect(tileInfo('W')).toEqual({ type: 'wind', wind: 'W' });
    expect(tileInfo('WD')).toEqual({ type: 'dragon', dragon: 'white' });
    expect(['3B', 'N', 'WD', 'F', 'J'].map((k) => kindName(k as '3B'))).toEqual(['3 Bam', 'North', 'Soap', 'Flower', 'Joker']);
    expect(matchingDragon('crak')).toBe('red');
  });
  it('sorts canonically without mutating', () => {
    const input = [150, 3, 140, 40];
    expect(sortTiles(input)).toEqual([3, 40, 140, 150]);
    expect(input[0]).toBe(150);
  });
});

describe('rng', () => {
  it('is deterministic per seed and differs across seeds', () => {
    const a = createRng('seed').shuffle(fullSet());
    expect(createRng('seed').shuffle(fullSet())).toEqual(a);
    expect(createRng('seed2').shuffle(fullSet())).not.toEqual(a);
    expect(sortTiles(a)).toEqual(fullSet());
  });
  it('resumes from a snapshot and stays in range', () => {
    const rng = createRng('x');
    rng.next();
    const copy = restoreRng(rng.state());
    for (let i = 0; i < 500; i++) {
      const v = rng.int(7);
      expect(v).toBe(copy.int(7));
      expect(v >= 0 && v < 7).toBe(true);
    }
  });
  it('is roughly uniform', () => {
    const rng = createRng('uniform');
    const buckets = new Array<number>(4).fill(0);
    for (let i = 0; i < 8000; i++) buckets[rng.int(4)]++;
    for (const b of buckets) expect(Math.abs(b - 2000)).toBeLessThan(200);
  });
});

describe('seats', () => {
  it('orders E S W N to the right', () => {
    expect(([0, 1, 2, 3] as const).map(seatWind)).toEqual(['E', 'S', 'W', 'N']);
    expect([rightOf(3), acrossFrom(3), leftOf(0)]).toEqual([0, 1, 3]);
    expect(passTarget(0, 'left')).toBe(3);
    expect(seatsAfter(2)).toEqual([3, 0, 1]);
    expect(turnDistance(3, 1)).toBe(2);
    expect(relativePosition(2, 1)).toBe('left');
  });
});
