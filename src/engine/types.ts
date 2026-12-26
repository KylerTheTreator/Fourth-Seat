/**
 * ENGINE CONTRACTS.  Owner: Engine team.
 *
 * The engine is pure and deterministic: (state, action) -> new state. No timers, no Math.random, no Date.
 * Randomness comes only from the seed: the shuffle in `createGame`, and blind passes (derive a generator from
 * `${seed}:${log.length}`). docs/RULES.md decides behaviour; this file decides names and shapes. GameState, Action, GameEvent and SeatView
 * are plain JSON (no undefined-vs-missing meaning, no Map/Set/class), so they can be saved and sent to peers.
 *
 * One GameState = one game (one deal). Seat 0 is always East. Players, running totals and dealer rotation
 * belong to the session layer (src/session).
 */
import type { Card, WinMatch } from '../card/types';
import type { PassDirection, PerSeat, Seat, TileId, TileKind } from '../core';

// ───────────────────────────── Options

/** Host-chosen rules; defaults in `DEFAULT_RULES` (engine/index.ts). Rule numbers (R…) refer to docs/RULES.md. */
export interface HouseRules {
  /** Offer the optional second Charleston. Default true. */
  secondCharleston: boolean;
  /** Allow passing on incoming tiles unseen on the last pass of each Charleston. Default true. */
  blindPass: boolean;
  /** Courtesy pass (0-3 across) after the Charleston. Default true. */
  courtesyPass: boolean;
  /** auto (default): the engine marks dead hands itself. manual: players must 'challenge'. R10.4 */
  deadHandMode: 'auto' | 'manual';
  /** Jokers in a dead player's valid exposures can still be exchanged. Default true. R10.8 */
  deadHandJokersExchangeable: boolean;
  /** guarded (default): Mahjong is legal only with a real win. strict: a false call kills the hand. R11 */
  mahjongMode: 'guarded' | 'strict';
  /** East deals again after a wall game. Default false. Applied by the session; the engine ignores it. R2.4 */
  dealerStaysOnWallGame: boolean;
  /** Late discards that win make the discarder pay for everyone. Default false. R14.1 */
  hotWall: boolean;
  /** Blank tiles added to the wall. Default 0. R14.2 */
  blanks: 0 | 4;
  /** Seven pairs also wins. Default false. The engine builds its WinMatch with handId ATOMIC_HAND_ID. R14.3 */
  atomic: boolean;
}
export const ATOMIC_HAND_ID = 'house:atomic';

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
  /** Set when the hand is dead: no draws, claims, exchanges or wins, but still pays. */
  dead: DeadHand | null;
}

export interface DeadHand {
  /** exposures: they fit no X hand · unavailable: only hands whose tiles are publicly gone (R10.3) · false-mahjong */
  reason: 'exposures' | 'unavailable' | 'false-mahjong';
  /** The exposure that caused it; its jokers, and those in any later exposure, cannot be exchanged. */
  exposureId: number | null;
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
  /**
   * R4.8: if all four seats submit blind >= 1, nothing can move. The engine then clears the submission of the seat with
   * the smallest blind (tie: first in seat order) and names it here; that seat must submit again with 3 own tiles.
   */
  mustPassOwn: Seat | null;
  /** SECRET per seat. null = not submitted. */
  submitted: PerSeat<PassSelection | null>;
}

/**
 * tiles.length + blind = 3. `blind` = how many incoming tiles are sent on unseen, picked by the seeded RNG (R4.7);
 * the player keeps the rest of the incoming packet.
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
 * Opens after EVERY discard except a joker or blank, even when nobody can use the tile: skipping it would tell the
 * table what players hold. If `eligible` is empty (so pendingSeats is []), the engine waits for the host's
 * 'closeCallWindow'; the session sends it after a short natural pause, or when a pass-and-play claim prompt ends.
 *
 * Seats in `eligible` each submit one 'claim' action (which may be a pass), in any order. Responses are final.
 * The window resolves as soon as no missing response could beat the best claim so far:
 *   Mahjong beats an exposure; between equal claims the lowest turnDistance(discarder, seat) wins.
 * All pass -> next live player draws (wall empty -> gameOver). 'closeCallWindow' (host only, on timeout) counts missing responses as passes.
 * The same mechanism serves bots, pass-and-play (humans asked one at a time) and network play (all at once).
 */
export interface CallWindowPhase {
  type: 'callWindow';
  tile: TileId;
  discarder: Seat;
  /** SECRET: seats with a legal claim. In strict mahjongMode that is every live seat but the discarder. */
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
  /**
   * `tiles` = the 2-5 tiles from your rack (real tiles and/or jokers) that join the discard. One rack tile must be left
   * to discard; when the discard would complete the whole hand, claim Mahjong instead.
   */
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
  /** Only with deadHandMode 'manual'. Kills `target` if its hand is dead by R10.1, otherwise no effect. Not a claim response. */
  | { type: 'challenge'; seat: Seat; target: Seat }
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
  | { type: 'mahjong'; matches: WinMatch[] } // [] = strict mode, and it would be a false call
  /** Passing is always allowed. mahjong: null = not allowed, [] = strict mode and it would be a false call. */
  | { type: 'claim'; exposures: ExposureOption[]; mahjong: WinMatch[] | null }
  | { type: 'challenge'; targets: Seat[] };

/** One size of group you could expose with the current discard. */
export interface ExposureOption {
  kind: TileKind;
  size: 3 | 4 | 5 | 6;
  /** Ready-to-send Claim.tiles: as many real tiles as possible (fewer if only that keeps the hand alive), then jokers. */
  tiles: TileId[];
  jokers: number;
  /**
   * false = legal, but no mix of this size fits a hand on the card, so it would kill yours: the UI warns, bots never do
   * it (R10.5). When true, a mix picked by hand is safe too if it has at least `jokers` jokers; with fewer it is not.
   */
  fitsCard: boolean;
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
  | { type: 'blindRefused'; seat: Seat } // R4.8, see CharlestonPhase.mustPassOwn
  /** Everyone passed. `sent` (from your own rack) and `received` (kept) are visible only for your own seat; never blind tiles. */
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
  | { type: 'handDead'; seat: Seat; dead: DeadHand }
  | { type: 'challenged'; seat: Seat; target: Seat; upheld: boolean }
  | { type: 'gameOver'; result: GameResult };

// ───────────────────────────── Results and scoring

export type GameResult =
  | {
      type: 'mahjong';
      winner: Seat;
      /** The match that pays the winner most, jokerless doubling included (R9.3). */
      match: WinMatch;
      /** null when the hand was completed by a joker or blank exchange, or was dealt. */
      winningTile: TileId | null;
      /**
       * true = drawn, exchanged or dealt; false = claimed a discard. Exposing a discard that completes the hand and
       * then declaring on your turn still counts as winning on that discard (R13.5), also after a needless exchange.
       */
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
 * What anyone looking at the table can see; safe to show with no player holding the phone.
 * The card is not repeated in every view; get it from the session or bot context (it matches `cardId`).
 */
export interface TableView {
  cardId: string;
  rules: HouseRules;
  /** In a pure TableView every `mine` and `drawn` is null. */
  phase: PhaseView;
  /** All four seats, indexed by Seat. */
  seats: PerSeat<PublicSeat>;
  discards: DiscardRecord[];
  wallCount: number;
  /** state.log.length. Claim responses add no event until the window resolves, so they do not change it. */
  eventCount: number;
}

/**
 * Everything one player may know: the ONLY game input for bots, the coach, the table UI and remote players.
 * Never contains the seed, wall order, other racks, or other seats' pending choices.
 */
export interface SeatView extends TableView {
  seat: Seat;
  /** Your concealed tiles, canonical order. */
  rack: TileId[];
  /** What you may do now; same as legalActions(state, seat). Empty = wait. */
  legal: LegalAction[];
}

export interface PublicSeat {
  rackCount: number;
  exposures: Exposure[];
  dead: DeadHand | null;
}

export type PhaseView =
  | {
      type: 'charleston';
      round: 1 | 2;
      direction: PassDirection;
      blindAllowed: boolean;
      mustPassOwn: Seat | null;
      /** Who has submitted (not what). */
      ready: PerSeat<boolean>;
      mine: PassSelection | null;
    }
  | { type: 'charlestonVote'; ready: PerSeat<boolean>; mine: boolean | null }
  | { type: 'courtesy'; ready: PerSeat<boolean>; mine: TileId[] | null }
  | DrawPhase
  /** `drawn` is null unless it is your own turn. */
  | TurnPhase
  /** Whether anyone else can claim or has responded is hidden. Your options are in `legal`. */
  | { type: 'callWindow'; tile: TileId; discarder: Seat; mine: Claim | null }
  | GameOverPhase;
