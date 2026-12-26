/** Test helpers (not exported from index.ts): slow, obvious re-implementations to check the fast code against. */
import { ALL_KINDS, copiesOf } from '../core';
import type { Rng, TileKind } from '../core';
import type { CardHand, ExposedGroup, HandVariant } from './types';

export const card = (...hands: CardHand[]) => ({
  schemaVersion: 1 as const, id: 'user:test', name: 'Test', sections: [{ id: 's', name: 'S' }], hands,
});

export const count = (tiles: readonly TileKind[], kind: TileKind): number => tiles.filter((t) => t === kind).length;

/** A legal rack for a variant, with as few jokers as the 4-copies limit allows, plus `extra` more where possible. */
export function rackFor(variant: HandVariant, rng: Rng, extraJokers = 0): TileKind[][] {
  const groups = variant.groups.map((g) => Array<TileKind>(g.size).fill(g.kind));
  const flat = () => groups.flat();
  for (const kind of new Set(flat())) {
    while (count(flat(), kind) > copiesOf(kind)) {
      const group = rng.pick(groups.filter((g) => g.length >= 3 && g.includes(kind)));
      group[group.indexOf(kind)] = 'J';
    }
  }
  for (let i = 0; i < extraJokers && count(flat(), 'J') < 8; i++) {
    const open = groups.filter((g) => g.length >= 3 && g.some((t) => t !== 'J'));
    if (open.length === 0) break;
    const group = rng.pick(open);
    group[group.findIndex((t) => t !== 'J')] = 'J';
  }
  return groups;
}

/** Most tiles that can be put in place for one variant, by trying every kind one at a time (exposures already fit). */
function placed(variant: HandVariant, tiles: readonly TileKind[], exposures: readonly ExposedGroup[]): number {
  const open = [...variant.groups];
  for (const e of exposures) {
    const i = open.findIndex((g) => g.kind === e.kind && g.size === e.size);
    if (i < 0) return -1;
    open.splice(i, 1);
  }
  // Only the split of each kind between "low" and "high" groups matters: try all splits, keep the best total.
  const jokers = count(tiles, 'J');
  let options: { filled: number; gaps: number }[] = [{ filled: 0, gaps: 0 }];
  for (const kind of new Set(open.map((g) => g.kind))) {
    const have = count(tiles, kind);
    const low = open.filter((g) => g.kind === kind && g.size < 3).reduce((n, g) => n + g.size, 0);
    const high = open.filter((g) => g.kind === kind && g.size >= 3).reduce((n, g) => n + g.size, 0);
    const next: typeof options = [];
    for (let inLow = 0; inLow <= Math.min(have, low); inLow++) {
      const inHigh = Math.min(have - inLow, high);
      for (const o of options) next.push({ filled: o.filled + inLow + inHigh, gaps: o.gaps + high - inHigh });
    }
    options = next;
  }
  return Math.max(...options.map((o) => o.filled + Math.min(jokers, o.gaps)));
}

/** Smallest distance over all variants, ignoring dead tiles; null if the exposures fit none. */
export function slowDistance(
  variants: readonly HandVariant[],
  tiles: readonly TileKind[],
  exposures: readonly ExposedGroup[] = [],
): number | null {
  const exposed = exposures.reduce((n, e) => n + e.size, 0);
  let best: number | null = null;
  for (const v of variants) {
    const n = placed(v, tiles, exposures);
    if (n >= 0 && (best === null || 14 - exposed - n < best)) best = 14 - exposed - n;
  }
  return best;
}

/** The 152-tile wall as kinds. */
export const WALL: readonly TileKind[] = ALL_KINDS.filter((k) => k !== 'X').flatMap((k) =>
  Array<TileKind>(copiesOf(k)).fill(k),
);
