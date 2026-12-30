import { describe, expect, it } from 'vitest';
import { POOL_GAP, fitPool } from './poolFit';

const used = (count: number, w: number, h: number) => {
  const { width, pitch } = fitPool(count, w, h);
  const rows = Math.ceil(count / Math.floor((w + POOL_GAP) / (width + POOL_GAP)));
  return (rows - 1) * pitch + (width * 4) / 3;
};

describe('fitPool', () => {
  it('uses large tiles early and shrinks them as the pool fills', () => {
    expect(fitPool(0, 280, 220).width).toBe(30);
    expect(fitPool(10, 280, 220).width).toBe(30);
    expect(fitPool(60, 280, 220).width).toBeLessThan(26);
  });

  it('keeps 95 discards inside the box on a normal phone and a small one', () => {
    expect(used(95, 280, 240)).toBeLessThanOrEqual(240);
    expect(used(95, 250, 130)).toBeLessThanOrEqual(130);
  });

  it('overlaps rows a little before shrinking the tiles', () => {
    // Ten rows of 24 px tiles need 365 px whole; in 302 px they overlap by under a tenth.
    const { width, pitch } = fitPool(84, 250, 302);
    expect(width).toBe(24);
    expect(pitch).toBeLessThan((24 * 4) / 3);
  });

  it('never hides the index strip', () => {
    const { width, pitch } = fitPool(99, 200, 40);
    expect(pitch).toBeGreaterThan(((width * 4) / 3) * 0.4);
  });

  it('says when the grid has to scroll', () => {
    expect(fitPool(99, 200, 40).long).toBe(true);
    expect(fitPool(95, 250, 130).long).toBe(false);
  });
});
