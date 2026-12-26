/** Works out what the results screen shows from the final snapshot. */
import { SEATS, kindOf } from '../../core';
import type { PerSeat, Seat, TileId, TileKind } from '../../core';
import type { WinMatch } from '../../card/types';
import type { GameResult, Payment } from '../../engine/types';
import type { TableSnapshot } from '../../session/types';

export type Win = Extract<GameResult, { type: 'mahjong' }>;

export interface LaidTile {
  kind: TileKind;
  id: TileId;
  /** The tile that completed the hand. */
  winning: boolean;
}

/** What a run of single tiles has in common: 2468 in one suit, or NEWS. */
const runOf = (kind: TileKind): string => (/^\d/.test(kind) ? kind[1] : 'honours');

/** The winning 14 tiles in card order, group by group (single tiles in a row count as one group, as on the card), using the physical tiles where they can be told apart. */
export function layOutWin(match: WinMatch, tiles: readonly TileId[], winningTile: TileId | null): LaidTile[][] {
  const left = [...tiles];
  const take = (kind: TileKind): TileId => {
    // The winning tile goes last, so it ends up in the group it completed rather than in the first that uses the kind.
    let index = left.findIndex((id) => kindOf(id) === kind && id !== winningTile);
    if (index < 0) index = left.findIndex((id) => kindOf(id) === kind);
    return index < 0 ? -1 : left.splice(index, 1)[0];
  };
  const laid: LaidTile[][] = [];
  match.groups.forEach((group, g) => {
    const kinds: TileKind[] = [
      ...new Array<TileKind>(group.size - group.jokers).fill(group.kind),
      ...new Array<TileKind>(group.jokers).fill('J'),
    ];
    const tiles = kinds.map((kind) => {
      const id = take(kind);
      return { kind, id, winning: id >= 0 && id === winningTile };
    });
    const before = match.groups[g - 1];
    if (group.size === 1 && before?.size === 1 && runOf(before.kind) === runOf(group.kind)) laid[laid.length - 1].push(...tiles);
    else laid.push(tiles);
  });
  return laid;
}

export interface ScoreRow {
  seat: Seat;
  delta: number;
  total: number;
  /** Why this seat pays more than the base, e.g. 'Discarded the tile ×2'. */
  note: string | null;
}

const REASONS: Record<Payment['reasons'][number], string> = {
  discarder: 'Discarded the tile ×2',
  'self-drawn': 'Winner drew it ×2',
  jokerless: 'Jokerless ×2',
  'hot-wall': 'Hot wall, pays for all',
};

/** Winner first, then in turn order. Totals include this game whether or not the session has added it yet. */
export function scoreRows(snapshot: TableSnapshot, result: GameResult): ScoreRow[] {
  const deltas: PerSeat<number> = result.type === 'mahjong' ? result.score.deltas : [0, 0, 0, 0];
  const counted = snapshot.history.some((record) => record.gameNumber === snapshot.gameNumber);
  const order = result.type === 'mahjong' ? SEATS.map((i) => ((result.winner + i) % 4) as Seat) : [...SEATS];
  return order.map((seat) => {
    const player = snapshot.players[snapshot.playerAtSeat[seat]];
    const payment = result.type === 'mahjong' ? result.score.payments.find((p) => p.from === seat) : undefined;
    return {
      seat,
      delta: deltas[seat],
      total: player.score + (counted ? 0 : deltas[seat]),
      note: payment?.reasons.length ? payment.reasons.map((reason) => REASONS[reason]).join(', ') : null,
    };
  });
}

/** '+50', '−25', '0'. Uses a real minus sign. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
