/** Seeded deterministic RNG (sfc32 seeded from a string). Never use Math.random in core/card/engine/bots. */

/** Serialisable generator state. */
export type RngState = readonly [number, number, number, number];

export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  /** Random element. Throws on an empty array. */
  pick<T>(items: readonly T[]): T;
  /** Shuffled copy (Fisher-Yates). */
  shuffle<T>(items: readonly T[]): T[];
  /** Snapshot that `restoreRng` can continue from. */
  state(): RngState;
}

function hashSeed(seed: string): RngState {
  // cyrb128: four well-mixed 32-bit words from a string.
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < seed.length; i++) {
    const k = seed.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  return [h1 >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

export function restoreRng(state: RngState): Rng {
  let [a, b, c, d] = state;
  const next = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  const int = (max: number): number => {
    if (!Number.isInteger(max) || max < 1) throw new RangeError(`int() needs a positive integer, got ${max}`);
    return Math.floor(next() * max);
  };
  return {
    next,
    int,
    pick: (items) => items[int(items.length)],
    shuffle: (items) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    state: () => [a >>> 0, b >>> 0, c >>> 0, d >>> 0],
  };
}

export function createRng(seed: string): Rng {
  const rng = restoreRng(hashSeed(seed));
  for (let i = 0; i < 12; i++) rng.next();
  return rng;
}
