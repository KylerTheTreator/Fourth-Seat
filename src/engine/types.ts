/**
 * ENGINE CONTRACTS.  Owner: Engine team.
 *
 * The engine is pure and deterministic: (state, action) -> new state. No timers, no Math.random, no Date.
 * All randomness is spent when the wall is shuffled in `createGame`. GameState, Action, GameEvent and SeatView
 * are plain JSON (no undefined-vs-missing meaning, no Map/Set/class), so they can be saved and sent to peers.
 *
 * One GameState = one game (one deal). Seat 0 is always East. Players, running totals and dealer rotation
 * belong to the session layer (src/session).
 */
import type { Card, WinMatch } from '../card/types';
import type { PassDirection, PerSeat, Seat, TileId, TileKind } from '../core';

// ───────────────────────────── Options

/** Host-chosen rules. `DEFAULT_RULES` (engine/index.ts) is standard play. */
export interface HouseRules {
  /** Offer the optional second Charleston. Default true. */
  secondCharleston: boolean;
  /** Allow passing on incoming tiles unseen on the last pass of each Charleston. Default true. */
  blindPass: boolean;
  /** Courtesy pass (0-3 across) after the Charleston. Default true. */
  courtesyPass: boolean;
  /**
   * true (default): exposures that fit no hand on the card, and false Mahjong calls, are simply not legal.
   * false: they are allowed and make the player's hand dead, as at a real table.
   */
  protectFromErrors: boolean;
  /** Hot wall: when few tiles remain, discarding a winning tile makes the discarder pay for everyone. Default false. */
  hotWall: boolean;
  /** Blank tiles added to the wall, 0-8. On your turn, swap a blank for any earlier discarded non-joker. Default 0. */
  blanks: number;
}

export interface GameOptions {
  card: Card;
  rules: HouseRules;
}

// ───────────────────────────── State

export interface GameState {
  version: 1;
  /** SECRET: reveals the wall. Never include it in a SeatView or event. */
  seed: string;
  options: GameOptions;
  /** SECRET. wall[0] is the next tile drawn. */
  wall: TileId[];
  seats: PerSeat<SeatState>;
  /** Every discard in order. Claimed ones stay listed (with claimedBy) but are not on the table. */
  discards: DiscardRecord[];
  phase: Phase;
  /** Full unredacted history. `event.seq` equals its index here. */
  log: GameEvent[];
}

export interface SeatState {
  /** Concealed tiles in canonical order. How a player arranges their rack is UI state, not engine state. */
  rack: TileId[];
  exposures: Exposure[];
  /** Dead hand: no more draws, claims or wins; still pays. Exposed jokers can still be exchanged. */
  dead: boolean;
}

export interface Exposure {
  /** Unique within the game and never reused; stable across joker exchanges. */
  id: number;
  /** The real tile this group represents (never 'J'). */
  kind: TileKind;
  /** All tiles in the group including jokers and the claimed tile. Length 3-6. */
  tiles: TileId[];
  /** The discard that was called. */
  claimed: TileId;
  from: Seat;
}

export interface DiscardRecord {
  tile: TileId;
  by: Seat;
  claimedBy: Seat | null;
  /** House rule: this tile was taken with a blank; the blank is now in its place. */
  swappedForBlank: TileId | null;
}

// ───────────────────────────── Phases
//
// createGame deals (13 each + 14th to East) and lands in 'charleston' round 1 right. There is no waiting 'deal' phase;
// the UI animates the 'dealt' event.
//
//   charleston R1 right -> across -> left -> charlestonVote -> (R2 left -> across -> right) -> courtesy
//   -> turn(East, after 'deal') -> callWindow -> draw(next) -> turn -> callWindow ... -> gameOver

export type Phase =
  | CharlestonPhase
  | CharlestonVotePhase
  | CourtesyPhase
  | DrawPhase
  | TurnPhase
  | CallWindowPhase
  | GameOverPhase;
export type PhaseType = Phase['type'];

/** All four seats choose at the same time; the pass happens when the last one submits. */
export interface CharlestonPhase {
  type: 'charleston';
  round: 1 | 2;
  direction: PassDirection;
  /** true on the last pass of a round (R1 left, R2 right) when rules.blindPass is on. */
  blindAllowed: boolean;
  /** SECRET per seat. null = not submitted. */
  submitted: PerSeat<PassSelection | null>;
}

/**
 * tiles.length + blind = 3. `blind` = how many incoming tiles are sent on unseen.
 * The outgoing packet is [...tiles, ...first `blind` tiles of the incoming packet]; the player keeps the rest.
 * If all four seats pass 3 blind there is nothing to move and the pass is a no-op.
 */
export interface PassSelection {
  tiles: TileId[];
  blind: 0 | 1 | 2 | 3;
}

/** Simultaneous; the second Charleston happens only if nobody votes to stop. */
export interface CharlestonVotePhase {
  type: 'charlestonVote';
  /** SECRET until resolved. true = stop, false = continue, null = not voted. */
  stop: PerSeat<boolean | null>;
}

/**
 * Simultaneous. Each seat offers 0-3 tiles in order of preference; each across pair trades
 * n = min(both offers) and only the FIRST n offered tiles move.
 */
export interface CourtesyPhase {
  type: 'courtesy';
  /** SECRET per seat. */
  offers: PerSeat<TileId[] | null>;
}

/** `seat` must take the next wall tile; the only legal action is 'draw' (the session usually sends it automatically). */
export interface DrawPhase {
  type: 'draw';
  seat: Seat;
}

/** `seat` has a full hand (14 with exposures): may exchange jokers or blanks any number of times, then Mahjong or discard. */
export interface TurnPhase {
  type: 'turn';
  seat: Seat;
  /** How the turn began. 'call' = just exposed a claimed discard. */
  after: 'deal' | 'draw' | 'call';
  /** SECRET. Tile just drawn (null after deal/call); lets the UI highlight it. */
  drawn: TileId | null;
}

/**
 * Opens after a discard ONLY if at least one seat has a legal claim (never for a discarded joker or blank);
 * otherwise the engine goes straight to 'draw' or, if the wall is empty, 'gameOver'.
 *
 * Seats in `eligible` each submit one 'claim' action (which may be a pass), in any order. Responses are final.
 * The window resolves as soon as no missing response could beat the best claim so far:
 *   Mahjong beats an exposure; between equal claims the lowest turnDistance(discarder, seat) wins.
 * All pass -> next player draws. 'closeCallWindow' (host only, on timeout) counts missing responses as passes.
 * The same mechanism serves bots, pass-and-play (humans asked one at a time) and network play (all at once).
 */
export interface CallWindowPhase {
  type: 'callWindow';
  tile: TileId;
  discarder: Seat;
  /** SECRET: reveals who could use the tile. */
  eligible: Seat[];
  /** SECRET until resolved. */
  responses: PerSeat<Claim | null>;
}

export interface GameOverPhase {
  type: 'gameOver';
  result: GameResult;
}

// ───────────────────────────── Actions

export type Claim =
  | { type: 'pass' }
  /** `tiles` = the 2-5 tiles from your rack (real tiles and/or jokers) that join the discard. */
  | { type: 'expose'; tiles: TileId[] }
  | { type: 'mahjong' };

export type Action =
  | { type: 'pass'; seat: Seat; tiles: TileId[]; blind: 0 | 1 | 2 | 3 }
  | { type: 'charlestonVote'; seat: Seat; stop: boolean }
  | { type: 'courtesy'; seat: Seat; tiles: TileId[] }
  | { type: 'draw'; seat: Seat }
  | { type: 'discard'; seat: Seat; tile: TileId }
  /** Put `tile` from your rack into any player's exposure and take a joker from it. */
  | { type: 'exchangeJoker'; seat: Seat; tile: TileId; owner: Seat; exposureId: number }
  /** House rule only: swap `blank` from your rack for a dead discard. */
  | { type: 'exchangeBlank'; seat: Seat; blank: TileId; discard: TileId }
  /** Declare Mahjong on your own turn. (Winning on a discard is a claim.) */
  | { type: 'mahjong'; seat: Seat }
  | { type: 'claim'; seat: Seat; claim: Claim }
  /** Host only; never accept it from a remote player. `tile` guards against closing a later window by mistake. */
  | { type: 'closeCallWindow'; tile: TileId };
export type ActionType = Action['type'];
/** An action a player may send (everything but the host's timeout). */
export type SeatAction = Exclude<Action, { type: 'closeCallWindow' }>;

export type EngineErrorCode =
  | 'wrong-phase'
  | 'not-your-turn'
  | 'already-submitted'
  | 'not-in-rack'
  | 'illegal-tile' // e.g. passing a joker
  | 'illegal-claim'
  | 'illegal-exchange'
  | 'not-mahjong'
  | 'dead-hand'
  | 'malformed'; // wrong shape; applyAction must survive untrusted input

export type ActionResult =
  /** `events` are the new, unredacted entries also appended to state.log. The input state is never mutated. */
  { ok: true; state: GameState; events: GameEvent[] } | { ok: false; error: { code: EngineErrorCode; message: string } };

/**
 * What a seat may do now. These describe choices rather than listing every combination, so the UI can
 * enable the right tiles and buttons, and bots can pick from them. Empty array = nothing to do, wait.
 */
export type LegalAction =
  | { type: 'pass'; tiles: TileId[]; maxBlind: 0 | 3 } // choose 3 in total from `tiles` (no jokers)
  | { type: 'charlestonVote' }
  | { type: 'courtesy'; tiles: TileId[]; max: 3 }
  | { type: 'draw' }
  | { type: 'discard'; tiles: TileId[] }
  | { type: 'exchangeJoker'; options: { tile: TileId; owner: Seat; exposureId: number }[] }
  | { type: 'exchangeBlank'; blanks: TileId[]; discards: TileId[] }
  | { type: 'mahjong'; matches: WinMatch[] } // [] when only a false call is possible (protectFromErrors off)
  | { type: 'claim'; exposures: ExposureOption[]; mahjong: WinMatch[] | null }; // passing is always allowed

/** One size of group you could expose with the current discard. */
export interface ExposureOption {
  kind: TileKind;
  size: 3 | 4 | 5 | 6;
  /** Ready-to-send Claim.tiles: as many real tiles as possible, then jokers. */
  tiles: TileId[];
  jokers: number;
}

// ───────────────────────────── Events

/**
 * History for animation, sound, the coach and multiplayer. `null` in a tile field means "hidden from this viewer":
 * the engine's own log is complete, and `redactEvent` produces the per-seat version with the same type.
 */
export type GameEvent = { seq: number } & GameEventBody;
export type GameEventBody =
  | { type: 'dealt'; racks: PerSeat<TileId[] | null> }
  | { type: 'submitted'; seat: Seat; what: 'pass' | 'charlestonVote' | 'courtesy' } // someone is ready; no content
  /** Everyone passed. `sent` and `received` are visible only for your own seat. Blind tiles never show as received. */
  | {
      type: 'charlestonPassed';
      round: 1 | 2;
      direction: PassDirection;
      sent: PerSeat<TileId[] | null>;
      received: PerSeat<TileId[] | null>;
      blind: PerSeat<number>;
    }
  | { type: 'charlestonStopped'; by: Seat[] }
  | { type: 'charlestonContinued' }
  | {
      type: 'courtesyPassed';
      counts: PerSeat<number>;
      sent: PerSeat<TileId[] | null>;
      received: PerSeat<TileId[] | null>;
    }
  | { type: 'drew'; seat: Seat; tile: TileId | null; wallCount: number }
  | { type: 'discarded'; seat: Seat; tile: TileId }
  | { type: 'exposed'; seat: Seat; exposure: Exposure }
  | { type: 'jokerExchanged'; seat: Seat; owner: Seat; exposureId: number; tile: TileId; joker: TileId }
  | { type: 'blankExchanged'; seat: Seat; blank: TileId; tile: TileId }
  | { type: 'handDead'; seat: Seat; reason: 'exposures' | 'false-mahjong' }
  | { type: 'gameOver'; result: GameResult };

// ───────────────────────────── Results and scoring

export type GameResult =
  | {
      type: 'mahjong';
      winner: Seat;
      /** The highest-scoring match. */
      match: WinMatch;
      /** null when the hand was completed by a joker or blank exchange, or was dealt. */
      winningTile: TileId | null;
      /** true = drawn, exchanged or dealt; false = claimed a discard. */
      selfDrawn: boolean;
      discarder: Seat | null;
      score: ScoreResult;
      /** All racks are revealed at the end (the winner's includes the winning tile). */
      racks: PerSeat<TileId[]>;
    }
  /** Wall ran out, or every hand is dead. Nobody pays. */
  | { type: 'wall'; reason: 'wall-empty' | 'all-dead'; racks: PerSeat<TileId[]> };

export interface ScoreInput {
  match: WinMatch;
  winner: Seat;
  /** null = self-drawn. */
  discarder: Seat | null;
  /** Hot-wall rule applies to this win. */
  hotWall: boolean;
}

export interface ScoreResult {
  /** Card value. */
  base: number;
  /** No jokers used and not a singles-and-pairs hand: every payment is doubled. */
  jokerless: boolean;
  payments: Payment[];
  /** Net change per seat; always sums to 0. */
  deltas: PerSeat<number>;
}
export interface Payment {
  from: Seat;
  to: Seat;
  amount: number;
  /** Doublings that applied, for the score screen. */
  reasons: ('discarder' | 'self-drawn' | 'jokerless' | 'hot-wall')[];
}

// ───────────────────────────── Per-seat view

/**
 * Everything one player may know: the ONLY input for bots, the coach, the table UI and remote players.
 * Never contains the seed, wall order, other racks, or other seats' pending choices.
 * The card is not repeated in every view; get it from the session or bot context (it matches `cardId`).
 */
export interface SeatView {
  seat: Seat;
  cardId: string;
  rules: HouseRules;
  phase: PhaseView;
  /** Your concealed tiles, canonical order. */
  rack: TileId[];
  /** All four seats including your own, indexed by Seat. */
  seats: PerSeat<PublicSeat>;
  discards: DiscardRecord[];
  wallCount: number;
  /** What you may do now; same as legalActions(state, seat). Empty = wait. */
  legal: LegalAction[];
  /** state.log.length. Changes with every applied action, so it also works as a version number. */
  eventCount: number;
}

export interface PublicSeat {
  rackCount: number;
  exposures: Exposure[];
  dead: boolean;
}

export type PhaseView =
  | {
      type: 'charleston';
      round: 1 | 2;
      direction: PassDirection;
      blindAllowed: boolean;
      /** Who has submitted (not what). */
      ready: PerSeat<boolean>;
      mine: PassSelection | null;
    }
  | { type: 'charlestonVote'; ready: PerSeat<boolean>; mine: boolean | null }
  | { type: 'courtesy'; ready: PerSeat<boolean>; mine: TileId[] | null }
  | DrawPhase
  /** `drawn` is null unless it is your own turn. */
  | TurnPhase
  /** Who else may claim or has responded is hidden. Your options are in `legal`. */
  | { type: 'callWindow'; tile: TileId; discarder: Seat; mine: Claim | null }
  | GameOverPhase;
