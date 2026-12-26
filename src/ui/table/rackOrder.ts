/**
 * How a player arranges their rack: which tile stands in which slot. The engine only knows the set of tiles
 * (SeatState.rack); the order is a UI matter and is kept here. Pure functions; slots are tile ids or null for a gap.
 */
import { compareTiles, kindOf, tileInfo } from '../../core';
import type { TileId } from '../../core';

export type Slot = TileId | null;
export type SortMode = 'suit' | 'number';

export interface RackOrder {
  slots: Slot[];
  sort: SortMode;
  /** true until the player moves a tile: the rack then keeps itself sorted. */
  auto: boolean;
  /** A drawn tile the player has sorted in, so that it no longer has to stand last. */
  settled?: TileId | null;
}

export const TIER = 7;

/**
 * Slots to show. A full hand is 14 tiles including exposures, so this changes only when a group is exposed,
 * not with every draw and discard.
 */
export function slotCount(exposedTiles: number, rackSize: number): number {
  const needed = Math.max(14 - exposedTiles, rackSize);
  // Eight (two pungs down) also go on one tier, a little closer: the discards need the room by then.
  if (needed <= TIER + 1) return Math.max(TIER, needed);
  return Math.max(14, needed);
}

/** Suit order is the canonical one; number order puts equal numbers of different suits together. */
export function sortRack(tiles: readonly TileId[], mode: SortMode): TileId[] {
  if (mode === 'suit') return [...tiles].sort(compareTiles);
  const rank = (id: TileId) => {
    const info = tileInfo(kindOf(id));
    return info.type === 'suited' ? info.number : 10;
  };
  return [...tiles].sort((a, b) => rank(a) - rank(b) || compareTiles(a, b));
}

const pad = (tiles: Slot[], count: number): Slot[] =>
  tiles.length >= count ? tiles : [...tiles, ...new Array<Slot>(count - tiles.length).fill(null)];

const same = (a: readonly Slot[], b: readonly Slot[]) => a.length === b.length && a.every((slot, i) => slot === b[i]);

/** Close the gaps. */
const compact = (slots: readonly Slot[], count: number): Slot[] => pad(slots.filter((slot) => slot !== null), count);

/**
 * Bring an order in line with the tiles now in the rack. Tiles that left leave a gap, new ones join after the last
 * tile. Returns the same object when nothing changed. `drawn` stands last, so it is easy to find and throw, until the
 * player sorts.
 */
export function reconcile(order: RackOrder | undefined, rack: readonly TileId[], count: number, drawn: TileId | null): RackOrder {
  const base: RackOrder = order ?? { slots: [], sort: 'suit', auto: true };
  let slots: Slot[];
  if (base.auto) {
    const apart = drawn !== null && drawn !== base.settled && rack.includes(drawn) ? drawn : null;
    const sorted = sortRack(rack.filter((id) => id !== apart), base.sort);
    slots = pad(apart !== null ? [...sorted, apart] : sorted, count);
  } else {
    const held = new Set(rack);
    slots = base.slots.map((slot) => (slot !== null && held.has(slot) ? slot : null));
    const known = new Set(slots);
    const added = rack.filter((id) => !known.has(id));
    if (slots.length !== count) slots = compact(slots, count);
    for (const id of added) {
      const last = slots.findLastIndex((slot) => slot !== null);
      if (last + 1 < slots.length) slots[last + 1] = id;
      else {
        const gap = slots.lastIndexOf(null);
        if (gap >= 0) slots[gap] = id;
        else slots.push(id);
      }
    }
  }
  return order && same(order.slots, slots) ? order : { ...base, slots };
}

/**
 * Move the tile in slot `from` to slot `to`. An empty target just takes it. Otherwise the tiles between close up
 * towards the gap left behind, like sliding tiles along a real rack.
 */
export function moveTile(order: RackOrder, from: number, to: number): RackOrder {
  const slots = [...order.slots];
  const tile = slots[from];
  if (tile === null || tile === undefined || from === to || to < 0 || to >= slots.length) return order;
  if (slots[to] === null) {
    slots[to] = tile;
    slots[from] = null;
  } else {
    slots.splice(from, 1);
    slots.splice(to, 0, tile);
  }
  return { ...order, slots, auto: false };
}

/** Sort now and keep the rack sorted. Pressing it again on a rack already in that order switches suit and number. */
export function pressSort(order: RackOrder, drawn: TileId | null = null): RackOrder {
  const tiles = order.slots.filter((slot) => slot !== null);
  const sorted = (mode: SortMode) => pad(sortRack(tiles, mode), order.slots.length);
  const sort: SortMode = same(order.slots, sorted(order.sort)) ? (order.sort === 'suit' ? 'number' : 'suit') : order.sort;
  return { slots: sorted(sort), sort, auto: true, settled: drawn };
}
