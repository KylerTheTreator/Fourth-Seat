/** Lays a hand out as 14 tiles for the open view: what you hold, where your jokers go, what is still missing. */
import type { TileKind } from '../../core';
import { expandHand } from '../../card';
import type { CardHand, HandAnalysis } from '../../card';

export interface LaidTile {
  kind: TileKind;
  /** Not held yet; drawn faded. */
  missing: boolean;
}

/**
 * One array per group. Without an analysis (or when the hand is impossible) it is an example of the hand with nothing
 * missing. Empty when the hand cannot be built at all (an unfinished draft).
 */
export function laidOutHand(hand: CardHand, analysis?: HandAnalysis): LaidTile[][] {
  const mine = analysis?.possible ? analysis : undefined;
  const variant = mine?.variant ?? expandHand(hand)[0];
  if (!variant) return [];

  // Missing copies per group, from the analyzer's shopping list.
  const missing = variant.groups.map(() => 0);
  for (const need of mine?.needed ?? []) {
    let left = need.count;
    variant.groups.forEach((group, i) => {
      if (group.kind !== need.kind || group.size >= 3 !== need.jokerOk) return;
      const take = Math.min(left, group.size - missing[i]);
      missing[i] += take;
      left -= take;
    });
  }

  // Of the tiles in place, spread your naturals (singles and pairs first), then your jokers over groups of 3+.
  const naturals = new Map<TileKind, number>();
  for (const kind of mine?.keep ?? []) naturals.set(kind, (naturals.get(kind) ?? 0) + 1);
  const natural = variant.groups.map(() => 0);
  const order = variant.groups.map((_, i) => i).sort((a, b) => variant.groups[a].size - variant.groups[b].size);
  for (const i of order) {
    const { kind, size } = variant.groups[i];
    natural[i] = Math.min(size - missing[i], naturals.get(kind) ?? 0);
    naturals.set(kind, (naturals.get(kind) ?? 0) - natural[i]);
  }
  let jokers = mine?.jokersUsed ?? 0;
  return variant.groups.map(({ kind, size }, i) => {
    const used = size >= 3 ? Math.min(jokers, size - missing[i] - natural[i]) : 0;
    jokers -= used;
    // Anything in place that is neither a held natural nor a joker is already exposed: a real tile.
    return Array.from({ length: size }, (_, j): LaidTile => {
      if (j >= size - missing[i]) return { kind, missing: true };
      return { kind: j >= size - missing[i] - used ? 'J' : kind, missing: false };
    });
  });
}
