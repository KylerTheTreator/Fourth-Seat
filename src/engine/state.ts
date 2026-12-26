/** Dealing, copying and small state helpers shared by the rule files. */
import { EAST, SEATS, createRng, fullSet, isJoker, perSeat, seatsAfter, sortTiles } from '../core';
import type { Seat, TileId } from '../core';
import { DEFAULT_RULES } from './rules';
import type {
  DeadHand, EngineErrorCode, GameEvent, GameEventBody, GameOptions, GameState, Phase, PhaseType, SeatState,
} from './types';

const RACK_SIZE = 13;

/** Internal: a rejected action. applyAction turns it into an error result. */
export class Rejection extends Error {
  readonly code: EngineErrorCode;
  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
export function reject(code: EngineErrorCode, message: string): never {
  throw new Rejection(code, message);
}

/** Shuffle, deal and return a state ready for the first Charleston pass. Same options + seed = same game. */
export function createGame(options: GameOptions, seed: string): GameState {
  const rules = { ...DEFAULT_RULES, ...options.rules };
  const deck = createRng(seed).shuffle(fullSet(rules.blanks));
  const seats = perSeat<SeatState>((seat) => ({
    rack: sortTiles(deck.splice(0, seat === EAST ? RACK_SIZE + 1 : RACK_SIZE)),
    exposures: [],
    dead: null,
  }));
  const state: GameState = {
    version: 1,
    seed,
    options: { card: options.card, rules },
    wall: deck,
    seats,
    discards: [],
    phase: {
      type: 'charleston',
      round: 1,
      direction: 'right',
      blindAllowed: false,
      mustPassOwn: null,
      submitted: perSeat(() => null),
    },
    log: [],
  };
  emit(state, { type: 'dealt', racks: perSeat((s) => [...seats[s].rack]) });
  return state;
}

/**
 * Working copy for one action. Containers are copied; exposures, discard records, submissions and events are
 * treated as immutable everywhere, so they are shared and must be replaced rather than edited.
 */
export function draftOf(state: GameState): GameState {
  return {
    ...state,
    wall: [...state.wall],
    seats: perSeat((s) => ({ ...state.seats[s], rack: [...state.seats[s].rack], exposures: [...state.seats[s].exposures] })),
    discards: [...state.discards],
    phase: draftPhase(state.phase),
    log: [...state.log],
  };
}

function draftPhase(phase: Phase): Phase {
  switch (phase.type) {
    case 'charleston':
      return { ...phase, submitted: [...phase.submitted] };
    case 'charlestonVote':
      return { ...phase, stop: [...phase.stop] };
    case 'courtesy':
      return { ...phase, offers: [...phase.offers] };
    case 'callWindow':
      return { ...phase, responses: [...phase.responses] };
    default:
      return { ...phase };
  }
}

export function emit(draft: GameState, body: GameEventBody): void {
  draft.log.push({ seq: draft.log.length, ...body } as GameEvent);
}

export function expectPhase<T extends PhaseType>(state: GameState, type: T): Extract<Phase, { type: T }> {
  if (state.phase.type !== type) reject('wrong-phase', `That is not possible now (phase: ${state.phase.type}).`);
  return state.phase as Extract<Phase, { type: T }>;
}

export function requireInRack(state: GameState, seat: Seat, tiles: readonly TileId[]): void {
  for (const t of tiles) if (!state.seats[seat].rack.includes(t)) reject('not-in-rack', 'That tile is not in your rack.');
}

/** Swap tiles in a seat's rack, keeping it in canonical order. */
export function changeRack(draft: GameState, seat: Seat, out: readonly TileId[], add: readonly TileId[]): void {
  const s = draft.seats[seat];
  s.rack = sortTiles([...s.rack.filter((t) => !out.includes(t)), ...add]);
}

export const isLive = (state: GameState, seat: Seat): boolean => state.seats[seat].dead === null;

export function kill(draft: GameState, seat: Seat, dead: DeadHand): void {
  draft.seats[seat].dead = dead;
  emit(draft, { type: 'handDead', seat, dead });
}

export function endAsWallGame(draft: GameState, reason: 'wall-empty' | 'all-dead'): void {
  const result = { type: 'wall' as const, reason, racks: perSeat((s) => [...draft.seats[s].rack]) };
  draft.phase = { type: 'gameOver', result };
  emit(draft, { type: 'gameOver', result });
}

/** The next live seat after `from` must draw (it can be `from` itself when everyone else is dead). R5.6, R10.10, R12.2 */
export function passTurn(draft: GameState, from: Seat): void {
  const next = [...seatsAfter(from), from].find((s) => isLive(draft, s));
  if (next === undefined) endAsWallGame(draft, 'all-dead');
  else if (draft.wall.length === 0) endAsWallGame(draft, 'wall-empty');
  else draft.phase = { type: 'draw', seat: next };
}

/** Tiles that may be passed: everything but jokers (R4.3). */
export const passable = (state: GameState, seat: Seat): TileId[] => state.seats[seat].rack.filter((t) => !isJoker(t));

/** Seats the game is waiting for; see the contract in index.ts. */
export function pendingSeats(state: GameState): Seat[] {
  const p = state.phase;
  switch (p.type) {
    case 'charleston':
      return SEATS.filter((s) => p.submitted[s] === null);
    case 'charlestonVote':
      return SEATS.filter((s) => p.stop[s] === null);
    case 'courtesy':
      return SEATS.filter((s) => p.offers[s] === null);
    case 'draw':
    case 'turn':
      return [p.seat];
    case 'callWindow':
      return p.eligible.filter((s) => p.responses[s] === null);
    case 'gameOver':
      return [];
  }
}
