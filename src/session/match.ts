/** The match around single games: who sits where, the dealer, and the money tally. */
import { perSeat } from '../core';
import type { PerSeat, Seat } from '../core';
import type { GameResult } from '../engine/types';
import type { GameRecord, PlayerIndex } from './types';

export const PLAYERS: readonly PlayerIndex[] = [0, 1, 2, 3];

/** East is seat 0, and East is `dealer`. */
export const seatOfPlayer = (player: PlayerIndex, dealer: PlayerIndex): Seat => ((player - dealer + 4) % 4) as Seat;
export const playerOfSeat = (seat: Seat, dealer: PlayerIndex): PlayerIndex => ((seat + dealer) % 4) as PlayerIndex;
export const playersBySeat = (dealer: PlayerIndex): PerSeat<PlayerIndex> => perSeat((s) => playerOfSeat(s, dealer));

/** R2.4: East moves to the next chair after every game, unless a wall game and the house keeps the dealer. */
export function nextDealer(dealer: PlayerIndex, wallGame: boolean, staysOnWallGame: boolean): PlayerIndex {
  return wallGame && staysOnWallGame ? dealer : (((dealer + 1) % 4) as PlayerIndex);
}

/** The tally line for a finished game. `deltas` are converted from seats to chairs. */
export function recordOfGame(result: GameResult, dealer: PlayerIndex, gameNumber: number): GameRecord {
  if (result.type === 'wall') return { gameNumber, winner: null, handId: null, value: 0, deltas: [0, 0, 0, 0] };
  const deltas: GameRecord['deltas'] = [0, 0, 0, 0];
  result.score.deltas.forEach((delta, seat) => {
    deltas[playerOfSeat(seat as Seat, dealer)] = delta;
  });
  return {
    gameNumber,
    winner: playerOfSeat(result.winner, dealer),
    handId: result.match.handId,
    value: result.score.base,
    deltas,
  };
}
