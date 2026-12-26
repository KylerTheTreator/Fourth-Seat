import { useState } from 'react';
import type { TileId } from '../../core';
import type { TableSnapshot } from '../../session/types';
import { exposedTiles } from './legal';
import { moveTile, pressSort, reconcile, slotCount } from './rackOrder';
import type { RackOrder, Slot, SortMode } from './rackOrder';

export interface RackControl {
  slots: readonly Slot[];
  sort: SortMode;
  move: (from: number, to: number) => void;
  /** Sorts; returns the order the rack is in afterwards. */
  pressSort: () => SortMode;
}

const EMPTY: RackOrder = { slots: [], sort: 'suit', auto: true };

/** The viewer's rack arrangement. Each player in pass-and-play keeps their own for the whole game. */
export function useRack(snapshot: TableSnapshot): RackControl {
  const [orders, setOrders] = useState<Readonly<Record<string, RackOrder>>>({});
  const { view, viewer, gameNumber } = snapshot;
  const prefix = `${gameNumber}:`;
  const key = `${prefix}${viewer}`;
  let order = orders[key] ?? EMPTY;
  const drawn: TileId | null = view?.phase.type === 'turn' && view.phase.seat === view.seat ? view.phase.drawn : null;
  if (view) {
    const count = slotCount(exposedTiles(view.seats[view.seat]), view.rack.length);
    const next = reconcile(orders[key], view.rack, count, drawn);
    // Settle during render: placing a new tile depends on where the earlier ones already stand.
    if (next !== orders[key]) {
      const sameGame = Object.entries(orders).filter(([k]) => k.startsWith(prefix));
      setOrders({ ...Object.fromEntries(sameGame), [key]: next });
      order = next;
    }
  }
  const update = (next: RackOrder) => setOrders((all) => ({ ...all, [key]: next }));
  return {
    slots: order.slots,
    sort: order.sort,
    move: (from, to) => update(moveTile(order, from, to)),
    pressSort: () => {
      const next = pressSort(order, drawn);
      update(next);
      return next.sort;
    },
  };
}
