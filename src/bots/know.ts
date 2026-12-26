/** What a seat can work out from its own view: tile counts and how much game is left. Nothing else is ever used. */
import { KIND_COUNT, ALL_KINDS, copiesOf, isJoker, kindIndex, kindOf } from '../core';
import type { TileId, TileKind } from '../core';
import type { Exposure, SeatView } from '../engine/types';

export const JOKER = kindIndex('J');
export const BLANK = kindIndex('X');
/** Kinds that can be part of a card hand: everything before the joker. */
export const NATURAL_KINDS = JOKER;

const COPIES = Int8Array.from(ALL_KINDS, (k) => (k === 'X' ? 0 : copiesOf(k)));

export interface Knowledge {
  view: SeatView;
  /** Own concealed tiles by kind index. */
  have: Uint8Array;
  /** Copies nobody has shown: in the wall or on another rack. */
  live: Int8Array;
  /** Total unseen tiles (wall and other racks). */
  unseen: number;
  /** Own draws left if the game ran to the end of the wall. */
  draws: number;
  /** Jokers that an own copy of the kind (by kind index) could be traded for right now. */
  swappable: Uint8Array;
}

export const kindsOf = (tiles: readonly TileId[]): TileKind[] => tiles.map(kindOf);
export const kindAt = (tile: TileId): number => kindIndex(kindOf(tile));

export function countTiles(tiles: readonly TileId[]): Uint8Array {
  const counts = new Uint8Array(KIND_COUNT);
  for (const t of tiles) counts[kindAt(t)]++;
  return counts;
}

export function know(view: SeatView): Knowledge {
  const have = countTiles(view.rack);
  const live = COPIES.slice();
  const swappable = new Uint8Array(KIND_COUNT);
  for (let k = 0; k < KIND_COUNT; k++) live[k] -= have[k];
  for (const d of view.discards) {
    if (d.swappedForBlank !== null) continue; // back in somebody's rack
    if (d.claimedBy === null) live[kindAt(d.tile)]--;
  }
  for (const seat of view.seats) {
    for (const e of seat.exposures) {
      for (const t of e.tiles) {
        live[kindAt(t)]--;
        if (isJoker(t) && tradable(view, seat.dead, e)) swappable[kindIndex(e.kind)]++;
      }
    }
  }
  let unseen = 0;
  for (let k = 0; k < KIND_COUNT; k++) {
    if (live[k] < 0) live[k] = 0;
    unseen += live[k];
  }
  const players = view.seats.filter((s) => !s.dead).length;
  return { view, have, live, unseen: Math.max(1, unseen), draws: view.wallCount / Math.max(1, players), swappable };
}

/** R10.8: the jokers of a dead hand stay available, except in the exposure that broke it and later ones. */
function tradable(view: SeatView, dead: SeatView['seats'][number]['dead'], exposure: Exposure): boolean {
  if (!dead) return true;
  return view.rules.deadHandJokersExchangeable && (dead.exposureId === null || exposure.id < dead.exposureId);
}

export const shape = (e: Exposure): { kind: TileKind; size: number } => ({ kind: e.kind, size: e.tiles.length });
