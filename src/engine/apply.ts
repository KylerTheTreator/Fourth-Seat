/** The single entry point for changing a game. */
import type { Seat, TileId } from '../core';
import { submitCourtesy, submitPass, submitVote } from './charleston';
import { challenge, claim, closeCallWindow, declareMahjong, discard, draw, exchangeBlank, exchangeJoker } from './play';
import { Rejection, draftOf, isLive, reject } from './state';
import type { Action, ActionResult, Claim, GameState } from './types';

/** Validate and apply one action. Never throws on bad input and never mutates `state`. */
export function applyAction(state: GameState, action: Action): ActionResult {
  try {
    checkShape(action);
    const draft = draftOf(state);
    run(draft, action);
    return { ok: true, state: draft, events: draft.log.slice(state.log.length) };
  } catch (e) {
    if (e instanceof Rejection) return { ok: false, error: { code: e.code, message: e.message } };
    throw e;
  }
}

function run(draft: GameState, action: Action): void {
  if (draft.phase.type === 'gameOver') reject('wrong-phase', 'The game is over.');
  if (action.type === 'closeCallWindow') return closeCallWindow(draft, action.tile);
  const { seat } = action;
  if (!isLive(draft, seat)) reject('dead-hand', 'Your hand is dead.');
  switch (action.type) {
    case 'pass':
      return submitPass(draft, seat, action.tiles, action.blind);
    case 'charlestonVote':
      return submitVote(draft, seat, action.stop);
    case 'courtesy':
      return submitCourtesy(draft, seat, action.tiles);
    case 'draw':
      return draw(draft, seat);
    case 'discard':
      return discard(draft, seat, action.tile);
    case 'exchangeJoker':
      return exchangeJoker(draft, seat, action.tile, action.owner, action.exposureId);
    case 'exchangeBlank':
      return exchangeBlank(draft, seat, action.blank, action.discard);
    case 'mahjong':
      return declareMahjong(draft, seat);
    case 'claim':
      return claim(draft, seat, action.claim);
    case 'challenge':
      return challenge(draft, seat, action.target);
  }
}

// ───────────────────────────── Untrusted input

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isSeat = (v: unknown): v is Seat => isInt(v) && v >= 0 && v <= 3;
const isTiles = (v: unknown): v is TileId[] =>
  Array.isArray(v) && v.length <= 14 && v.every(isInt) && new Set(v).size === v.length;

function isClaim(v: unknown): v is Claim {
  if (!isObject(v)) return false;
  return v.type === 'pass' || v.type === 'mahjong' || (v.type === 'expose' && isTiles(v.tiles));
}

function hasShape(a: Record<string, unknown>): boolean {
  if (a.type === 'closeCallWindow') return isInt(a.tile);
  if (!isSeat(a.seat)) return false;
  switch (a.type) {
    case 'pass':
      return isTiles(a.tiles) && isInt(a.blind) && a.blind >= 0 && a.blind <= 3;
    case 'charlestonVote':
      return typeof a.stop === 'boolean';
    case 'courtesy':
      return isTiles(a.tiles);
    case 'draw':
    case 'mahjong':
      return true;
    case 'discard':
      return isInt(a.tile);
    case 'exchangeJoker':
      return isInt(a.tile) && isSeat(a.owner) && isInt(a.exposureId);
    case 'exchangeBlank':
      return isInt(a.blank) && isInt(a.discard);
    case 'claim':
      return isClaim(a.claim);
    case 'challenge':
      return isSeat(a.target);
    default:
      return false;
  }
}

function checkShape(action: unknown): void {
  if (!isObject(action) || !hasShape(action)) reject('malformed', 'That move did not work. Please try again.');
}
