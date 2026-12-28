import { describe, expect, it } from 'vitest';
import { cardLimits, parseCardSize, restingSize, sizeToPx, stepSize } from './cardSize';
import type { CardSize } from './cardSize';

const ROOMS = {
  'small phone': { full: 380, latest: 77, sideways: false },
  'tall phone': { full: 560, latest: 96, sideways: false },
  'three groups on the strip': { full: 290, latest: 77, sideways: false },
  sideways: { full: 640, latest: 108, sideways: true },
  'small, sideways': { full: 436, latest: 108, sideways: true },
};

describe.each(Object.entries(ROOMS))('the card panel: %s', (_, room) => {
  const limits = cardLimits(room);

  it('has its sizes in order, and only the full one covers the latest discard', () => {
    const { min, short, reveal, full } = limits;
    expect(min).toBeGreaterThan(0);
    expect(min).toBeLessThanOrEqual(short);
    expect(short).toBeLessThanOrEqual(reveal);
    expect(reveal).toBe(full - room.latest);
  });

  it('comes to rest where it is let go, at a natural size nearby, and never on half a discard', () => {
    expect(restingSize(limits.full, limits)).toBe('full');
    expect(restingSize(limits.full - 10, limits)).toBe('full');
    expect(restingSize(limits.short + 9, limits)).toBe('short');
    for (let px = limits.min; px <= limits.full; px++) {
      const size = restingSize(px, limits);
      const rest = sizeToPx(size, limits);
      expect(size === 'full' || rest <= limits.reveal).toBe(true);
      expect(Math.abs(rest - px)).toBeLessThanOrEqual(room.latest / 2 + 19);
      expect(sizeToPx(restingSize(rest, limits), limits)).toBe(rest);
    }
  });

  it('gets everywhere with the arrow keys', () => {
    for (const [way, from, to] of [[-1, 'full', limits.min], [1, 0, limits.full]] as const) {
      let size: CardSize = from;
      const seen = [sizeToPx(size, limits)];
      for (let i = 0; i < 30; i++) {
        size = stepSize(size, way, limits);
        seen.push(sizeToPx(size, limits));
      }
      expect(seen.at(-1)).toBe(to);
      expect(seen).toContain(limits.short);
      expect(seen).toEqual([...seen].sort((a, b) => (a - b) * way));
    }
  });
});

it('lets the discard go first where there is no room for both', () => {
  const limits = cardLimits({ full: 200, latest: 77, sideways: false });
  expect(limits).toEqual({ min: 123, short: 123, reveal: 123, full: 200 });
  expect(restingSize(130, limits)).toBe('short');
});

it('reads only sizes that make sense', () => {
  expect(parseCardSize({ version: 1, size: 'short' })).toBe('short');
  expect(parseCardSize({ version: 1, size: 0.4 })).toBe(0.4);
  for (const bad of [null, 'short', [], {}, { size: 'huge' }, { size: 7 }, { size: -1 }, { size: NaN }]) expect(parseCardSize(bad)).toBe('full');
});
