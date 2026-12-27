/**
 * The record of one finished game, and playing it back. A game is fixed by its seed, the rules, the card and the
 * actions in order, so that is all a record holds; the views come from running the real engine again.
 *
 * Only finished games become records, so nothing here can show a player something they may not know yet.
 */
import { validateCard } from '../card';
import type { Card } from '../card/types';
import type { Seat } from '../core';
import { applyAction, createGame, viewFor } from '../engine';
import type { Action, GameResult, GameState, HouseRules, SeatAction, SeatView } from '../engine/types';
import { seatOfPlayer } from './match';
import { isPlayer, isRules } from './persistence';
import type { PlayerIndex, PlayerSetup, SavedSession } from './types';

export const REPLAY_VERSION = 1;

export interface GameReplay {
  version: typeof REPLAY_VERSION;
  /** `${session seed}:${game number}`, which is also the seed of the deal. */
  id: string;
  gameNumber: number;
  dealer: PlayerIndex;
  players: [PlayerSetup, PlayerSetup, PlayerSetup, PlayerSetup];
  card: Card;
  rules: HouseRules;
  actions: Action[];
  finishedAt: number;
}

/** The record of the game that has just ended; null while it is going on, or if its first moves are not known. */
export function replayOf(saved: SavedSession): GameReplay | null {
  if (saved.game.phase.type !== 'gameOver' || !saved.actions) return null;
  return {
    version: REPLAY_VERSION,
    id: saved.game.seed,
    gameNumber: saved.gameNumber,
    dealer: saved.dealer,
    players: saved.config.players,
    card: saved.config.card,
    rules: saved.config.rules,
    actions: saved.actions,
    finishedAt: saved.savedAt,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Stored records are untrusted. Bad actions are found when the game is played back. */
export function parseReplay(value: unknown): GameReplay | null {
  if (!isObj(value) || value.version !== REPLAY_VERSION) return null;
  const { id, gameNumber, dealer, players, card, rules, actions, finishedAt } = value;
  const ok =
    typeof id === 'string' && Number.isInteger(gameNumber) && [0, 1, 2, 3].includes(dealer as number) &&
    Array.isArray(players) && players.length === 4 && players.every(isPlayer) && isRules(rules) &&
    Array.isArray(actions) && actions.length <= 5000 && typeof finishedAt === 'number' && validateCard(card).ok;
  return ok ? (value as unknown as GameReplay) : null;
}

/** Something one player decided, with what they could see at that moment. */
export interface ReplayDecision {
  view: SeatView;
  /** For a call window that ran out: the pass it counted as. */
  action: SeatAction;
  /** The time to call ran out; the player did not answer. */
  timedOut: boolean;
}

export type ReplayStep =
  | { type: 'decision'; decision: ReplayDecision }
  | { type: 'over'; result: GameResult; view: SeatView };

/**
 * Play a record back for one player, a decision at a time; run it in small slices. Throws if the record does not fit
 * the engine (another version of the rules, or damaged data).
 */
export function* playBack(replay: GameReplay, player: PlayerIndex): Generator<ReplayStep | null, void, void> {
  const seat = seatOfPlayer(player, replay.dealer);
  let state: GameState = createGame({ card: replay.card, rules: replay.rules }, replay.id);
  for (const action of replay.actions) {
    const decision = decisionOf(state, action, seat);
    if (decision) yield { type: 'decision', decision };
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`This game cannot be played back: ${result.error.message}`);
    state = result.state;
    // A breath between moves, for callers that watch the clock.
    yield null;
  }
  if (state.phase.type !== 'gameOver') throw new Error('This game cannot be played back: it has no end.');
  yield { type: 'over', result: state.phase.result, view: viewFor(state, seat) };
}

function decisionOf(state: GameState, action: Action, seat: Seat): ReplayDecision | null {
  if (action.type === 'closeCallWindow') {
    const { phase } = state;
    const asked = phase.type === 'callWindow' && phase.eligible.includes(seat) && phase.responses[seat] === null;
    if (!asked) return null;
    return { view: viewFor(state, seat), action: { type: 'claim', seat, claim: { type: 'pass' } }, timedOut: true };
  }
  if (action.seat !== seat || action.type === 'draw') return null;
  return { view: viewFor(state, seat), action, timedOut: false };
}
