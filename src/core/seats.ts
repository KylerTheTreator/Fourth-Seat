/**
 * Seats are numbered in turn order for ONE game: 0 = East (dealer), 1 = South, 2 = West, 3 = North.
 * Play moves to each player's RIGHT, so right(seat) is also the next to play.
 * Who sits where changes between games; the session layer maps players to seats.
 */
import type { Wind } from './tiles';

export type Seat = 0 | 1 | 2 | 3;
export type PassDirection = 'right' | 'across' | 'left';
/** Per-seat data, indexed by Seat. */
export type PerSeat<T> = [T, T, T, T];

export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const EAST: Seat = 0;
export const SEAT_WINDS: Readonly<PerSeat<Wind>> = ['E', 'S', 'W', 'N'];

export const seatWind = (seat: Seat): Wind => SEAT_WINDS[seat];
/** Seat `steps` places to the right (negative = left). */
export const seatOffset = (seat: Seat, steps: number): Seat => ((((seat + steps) % 4) + 4) % 4) as Seat;
export const rightOf = (seat: Seat): Seat => seatOffset(seat, 1);
export const acrossFrom = (seat: Seat): Seat => seatOffset(seat, 2);
export const leftOf = (seat: Seat): Seat => seatOffset(seat, 3);
/** Next seat in turn order (same as rightOf). */
export const nextSeat = rightOf;

const STEPS: Record<PassDirection, number> = { right: 1, across: 2, left: 3 };
/** Seat that receives tiles passed by `from` in the given direction. */
export const passTarget = (from: Seat, dir: PassDirection): Seat => seatOffset(from, STEPS[dir]);

/** Turns from `from` until `to` plays: 0..3. The lowest non-zero distance from the discarder wins tied claims. */
export const turnDistance = (from: Seat, to: Seat): number => (to - from + 4) % 4;
/** The other three seats in turn order after `seat`. */
export const seatsAfter = (seat: Seat): Seat[] => [1, 2, 3].map((n) => seatOffset(seat, n));
/** Where `other` sits on screen when `viewer` is at the bottom. */
export const relativePosition = (viewer: Seat, other: Seat): 'self' | PassDirection =>
  (['self', 'right', 'across', 'left'] as const)[turnDistance(viewer, other)];

/** Build a per-seat tuple. */
export const perSeat = <T>(make: (seat: Seat) => T): PerSeat<T> => [make(0), make(1), make(2), make(3)];
