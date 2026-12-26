/**
 * Public API of the rules engine.  Owner: Engine team.  Stubs until the Engine team lands.
 */
import { notImplemented } from '../core';
import type { Seat } from '../core';
import type {
  Action, ActionResult, GameEvent, GameOptions, GameState, HouseRules, LegalAction, ScoreInput, ScoreResult, SeatView,
} from './types';

export * from './types';

/** Standard American rules. Hosts override individual fields. */
export const DEFAULT_RULES: Readonly<HouseRules> = {
  secondCharleston: true,
  blindPass: true,
  courtesyPass: true,
  protectFromErrors: true,
  hotWall: false,
  blanks: 0,
};

/** Shuffle, deal and return a state ready for the first Charleston pass. Same options + seed = same game. */
export function createGame(_options: GameOptions, _seed: string): GameState {
  return notImplemented('Engine', 'createGame');
}

/** Validate and apply one action. Never throws on bad input and never mutates `state`. */
export function applyAction(_state: GameState, _action: Action): ActionResult {
  return notImplemented('Engine', 'applyAction');
}

/** What `seat` can do right now. */
export function legalActions(_state: GameState, _seat: Seat): LegalAction[] {
  return notImplemented('Engine', 'legalActions');
}

/** Redacted view for one seat. */
export function viewFor(_state: GameState, _seat: Seat): SeatView {
  return notImplemented('Engine', 'viewFor');
}

/** Hide from an event whatever `seat` may not see. */
export function redactEvent(_event: GameEvent, _seat: Seat): GameEvent {
  return notImplemented('Engine', 'redactEvent');
}

/** Seats the game is waiting for (host-side only: during a call window this is secret information). */
export function pendingSeats(_state: GameState): Seat[] {
  return notImplemented('Engine', 'pendingSeats');
}

/** Payments for a win. */
export function scoreWin(_input: ScoreInput): ScoreResult {
  return notImplemented('Engine', 'scoreWin');
}
