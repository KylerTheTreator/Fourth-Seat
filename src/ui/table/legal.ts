/** Small helpers for reading a snapshot. No rules here: what is allowed always comes from `view.legal`. */
import { SEATS, kindOf, seatWind } from '../../core';
import type { Seat, TileId } from '../../core';
import type { ExposureOption, LegalAction, PhaseView, PublicSeat, SeatView, TableView } from '../../engine/types';
import type { TablePlayer, TableSnapshot } from '../../session/types';

type LegalOf<T extends LegalAction['type']> = Extract<LegalAction, { type: T }>;

export function legalOf<T extends LegalAction['type']>(view: SeatView | null, type: T): LegalOf<T> | null {
  return (view?.legal.find((action): action is LegalOf<T> => action.type === type) ?? null) as LegalOf<T> | null;
}

export const playerAt = (snapshot: TableSnapshot, seat: Seat): TablePlayer => snapshot.players[snapshot.playerAtSeat[seat]];

/** Seat drawn at the bottom of the screen. */
export const bottomSeat = (snapshot: TableSnapshot): Seat =>
  snapshot.view?.seat ?? snapshot.players[snapshot.perspective].seat;

/** Two or more people share this device. */
export const isPassAndPlay = (snapshot: TableSnapshot): boolean =>
  snapshot.players.filter((player) => player.kind === 'human').length > 1;

export const windOf = (seat: Seat): string => seatWind(seat);

export const exposedTiles = (seat: PublicSeat): number => seat.exposures.reduce((sum, e) => sum + e.tiles.length, 0);

/** Whose move it is, for the ring around an avatar. */
export function activeSeats(phase: PhaseView): Seat[] {
  switch (phase.type) {
    case 'charleston':
    case 'charlestonVote':
    case 'courtesy':
      return SEATS.filter((seat) => !phase.ready[seat]);
    case 'draw':
    case 'turn':
      return [phase.seat];
    default:
      return [];
  }
}

export interface PoolTile {
  /** The tile lying there: the discard, or the blank that replaced it. */
  id: TileId;
  /** The original discard, as `exchangeBlank` wants it. */
  discard: TileId;
  by: Seat;
}

/** Discards still on the table, with the latest one apart: it is drawn large until the next one lands. */
export function poolOf(table: TableView): { settled: PoolTile[]; latest: PoolTile | null } {
  const last = table.discards.at(-1);
  const lying = table.discards
    .filter((d) => d.claimedBy === null)
    .map((d): PoolTile => ({ id: d.swappedForBlank ?? d.tile, discard: d.tile, by: d.by }));
  if (!last || last.claimedBy !== null || last.swappedForBlank !== null) return { settled: lying, latest: null };
  return { settled: lying.slice(0, -1), latest: lying[lying.length - 1] };
}

export const GROUP_NAMES: Record<number, string> = { 1: 'Single', 2: 'Pair', 3: 'Pung', 4: 'Kong', 5: 'Quint', 6: 'Sextet' };

/**
 * The size option that a hand-picked set of rack tiles amounts to, or null when it is not a legal exposure.
 * Players may keep naturals back and use jokers instead (R6.8), so any mix of a legal size is fine.
 */
export function optionForTiles(options: readonly ExposureOption[], tiles: readonly TileId[]): ExposureOption | null {
  const option = options.find((o) => o.size === tiles.length + 1);
  if (!option) return null;
  return tiles.every((id) => kindOf(id) === option.kind || kindOf(id) === 'J') ? option : null;
}

/**
 * Would this exposure kill the caller's hand (R10.5)? 'no-hand': whatever the mix. 'jokers': only because it uses fewer
 * jokers than `option.jokers`. The engine works both out; this only compares.
 */
export function claimRisk(option: ExposureOption, tiles: readonly TileId[]): 'no-hand' | 'jokers' | null {
  if (!option.fitsCard) return 'no-hand';
  return tiles.filter((id) => kindOf(id) === 'J').length < option.jokers ? 'jokers' : null;
}

/**
 * The option made up the obvious way, real tiles first and jokers for the rest, whatever the card says. The engine's own
 * pick keeps the hand alive where it can, which is advice.
 */
export function plainMix(option: ExposureOption, rack: readonly TileId[]): ExposureOption {
  const real = rack.filter((id) => kindOf(id) === option.kind);
  const tiles = [...real, ...rack.filter((id) => kindOf(id) === 'J')].slice(0, option.size - 1);
  return { ...option, tiles, jokers: tiles.filter((id) => kindOf(id) === 'J').length };
}

/** Rack tiles that may join an exposure of the current discard. */
export function claimableTiles(options: readonly ExposureOption[], rack: readonly TileId[]): TileId[] {
  if (options.length === 0) return [];
  return rack.filter((id) => kindOf(id) === options[0].kind || kindOf(id) === 'J');
}

/** One entry per exposure whose joker the viewer can take; identical rack tiles are interchangeable. */
export function jokerSwaps(view: SeatView | null): { tile: TileId; owner: Seat; exposureId: number }[] {
  const seen = new Set<number>();
  return (legalOf(view, 'exchangeJoker')?.options ?? []).filter((o) => !seen.has(o.exposureId) && seen.add(o.exposureId));
}
