import { createContext, useContext } from 'react';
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
  /** Rack tiles the coach points at. */
  suggested: ReadonlySet<TileId>;
}

export const TableContext = createContext<TableContextValue | null>(null);

export function useTable(): TableContextValue {
  const value = useContext(TableContext);
  if (!value) throw new Error('useTable needs a TableScreen above it');
  return value;
}
