import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { PerSeat, Seat, TileId } from '../../core';
import type { SeatAction } from '../../engine/types';
import type { TableClient, TableSnapshot } from '../../session/types';

export type TableSheet =
  | { type: 'menu' }
  | { type: 'settings' }
  | { type: 'rules' }
  | { type: 'log' }
  | { type: 'card' }
  /** Every discard, readable. */
  | { type: 'discards' }
  /** Everything the viewer can swap right now. */
  | { type: 'swap' }
  /** One player's exposures, enlarged. */
  | { type: 'seat'; seat: Seat };

export interface Question {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'mahjong';
  onConfirm: () => void;
}

/** What the parts of the table share. */
export interface TableContextValue {
  client: TableClient;
  snapshot: TableSnapshot;
  names: PerSeat<string>;
  /** Seat at the bottom of the screen. */
  me: Seat;
  passAndPlay: boolean;
  /** Send an action. Shows the reason if it is refused; ignored while another one is on its way. */
  act: (action: SeatAction) => Promise<boolean>;
  ask: (question: Question) => void;
  openSheet: (sheet: TableSheet | null) => void;
  /** The card hangs over the table, above the player's own tiles. Other sheets may open on top of it. */
  cardOpen: boolean;
  showCard: (open: boolean) => void;
  /** Tell the host of the table (tutorial) what is selected. */
  reportSelection: (tiles: readonly TileId[], blind: number) => void;
  /** Rack tiles the coach points at. */
  suggested: ReadonlySet<TileId>;
  /** The coach is showing hints. */
  coached: boolean;
  /**
   * This player has hints switched on (the coach or the card marks). Without them the table gives no advice: nothing
   * that judges a move, and nothing chosen for the player by what the card says.
   */
  advice: boolean;
}

export const TableContext = createContext<TableContextValue | null>(null);

export function useTable(): TableContextValue {
  const value = useContext(TableContext);
  if (!value) throw new Error('useTable needs a TableScreen above it');
  return value;
}

/**
 * Says no for a moment after `key` changes (and after mounting): the second half of a double tap must not press the
 * button that has just appeared under the finger. Ask it inside the click handler.
 */
export function useSettled(key: unknown, ms = 400): () => boolean {
  const since = useRef(0);
  useLayoutEffect(() => {
    since.current = performance.now();
  }, [key]);
  return () => performance.now() - since.current > ms;
}

/** Report the selected rack tiles and blind count whenever they change. */
export function useReportSelection(tiles: readonly TileId[], blind = 0): void {
  const { reportSelection } = useTable();
  const key = `${tiles.join()}|${blind}`;
  useEffect(() => {
    const [ids, count] = key.split('|');
    reportSelection(ids ? ids.split(',').map(Number) : [], Number(count));
  }, [key, reportSelection]);
}
