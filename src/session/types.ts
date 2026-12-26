/**
 * SESSION CONTRACTS.  Owner: Session team.
 *
 * Two sides of one table:
 *
 *   TableClient     what the UI on ANY device talks to: snapshots + events in, actions out.
 *                   Implemented by GameSession (local games and the online host) and by src/net's remote client.
 *   SeatController  what the session talks to: "here is your view, give me an action".
 *                   Implemented for local humans and bots here, and for remote humans in src/net.
 *
 * GameSession owns the authoritative GameState. Nothing outside src/session (and src/engine) may hold a GameState.
 *
 * Players vs seats: a PlayerIndex (0-3) is a fixed chair at the table for the whole session; Seat is the wind for one
 * game. seat = (player - dealer + 4) % 4. The dealer moves one player to the right after every game.
 */
import type { BotDifficulty } from '../bots/types';
import type { Card } from '../card/types';
import type { PerSeat, Seat } from '../core';
import type { Action, GameEvent, GameState, HouseRules, SeatAction, SeatView } from '../engine/types';

// ───────────────────────────── Setup

/** Fixed chair for the session, in turn order. Not the same as Seat. */
export type PlayerIndex = 0 | 1 | 2 | 3;

export type PlayerSetup =
  /** A human on this device. Two or more make it pass-and-play. */
  | { kind: 'human'; name: string; avatar?: string }
  | { kind: 'bot'; name: string; avatar?: string; difficulty: BotDifficulty }
  /** A human on another device; its SeatController is passed to createSession. */
  | { kind: 'remote'; name: string; avatar?: string };

/** slow ~1.6 s per bot action, normal ~0.8 s, fast ~0.3 s, instant 0 (exact values belong to the Session team). */
export type GameSpeed = 'slow' | 'normal' | 'fast' | 'instant';

export interface SessionConfig {
  players: [PlayerSetup, PlayerSetup, PlayerSetup, PlayerSetup];
  card: Card;
  rules: HouseRules;
  speed: GameSpeed;
  /** Time a human has to answer a call window before it counts as a pass. null = wait forever (default offline). */
  callTimerMs: number | null;
  /** Draw automatically for humans. Default true; false = the player taps the wall. */
  autoDraw: boolean;
  /** Player who is East in the first game. Default: chosen from the seed. */
  firstDealer?: PlayerIndex;
  /** Base seed; game n uses `${seed}:${n}`. Omit for a random one; set it in tests. */
  seed?: string;
}

// ───────────────────────────── UI side

export interface TablePlayer {
  index: PlayerIndex;
  name: string;
  avatar?: string;
  kind: PlayerSetup['kind'];
  /** Bots only. */
  difficulty?: BotDifficulty;
  /** Seat in the current game. */
  seat: Seat;
  /** Running total across the session's games. */
  score: number;
  /** false = a remote player dropped out; a fallback plays for them. */
  connected: boolean;
}

/** Pass-and-play: cover the screen until `player` confirms they hold the phone. */
export interface Handoff {
  player: PlayerIndex;
  /** Why they are needed; the UI may show this BEFORE the reveal, so it must not hold secrets. */
  reason: 'turn' | 'claim' | 'charleston' | 'vote' | 'courtesy' | 'game-over';
}

/**
 * Immutable: a new object whenever anything changes, the same object otherwise, so it works directly with
 * React's useSyncExternalStore(client.subscribe, client.getSnapshot).
 */
export interface TableSnapshot {
  /** Player whose view is on screen; follows the phone in pass-and-play. */
  viewer: PlayerIndex;
  /** The viewer's redacted view. null while a handoff is pending: there is then nothing private to render. */
  view: SeatView | null;
  handoff: Handoff | null;
  /** Indexed by PlayerIndex. */
  players: [TablePlayer, TablePlayer, TablePlayer, TablePlayer];
  /** Map a Seat in `view` or an event to its player: players[playerAtSeat[seat]]. */
  playerAtSeat: PerSeat<PlayerIndex>;
  card: Card;
  /** 1-based. */
  gameNumber: number;
  /** When the viewer's current choice times out; null = no timer. */
  timer: { endsAt: number; durationMs: number } | null;
  speed: GameSpeed;
  paused: boolean;
  /** Whether nextGame() may be called on this device (always for local games, host only online). */
  canStartNextGame: boolean;
}

/**
 * New events, redacted for `seat`, with the snapshot after them. Animate from these; render from the snapshot.
 * In pass-and-play, events that occur during a handoff are delivered to the next viewer after confirmHandoff().
 */
export interface TableUpdate {
  seat: Seat;
  events: GameEvent[];
  snapshot: TableSnapshot;
}

export type SubmitResult = { ok: true } | { ok: false; message: string };
export type Unsubscribe = () => void;

/** What table screens use, on every device and in every mode. Methods are bound, so they can be passed around. */
export interface TableClient {
  getSnapshot(): TableSnapshot;
  /** Called after every snapshot change. */
  subscribe(listener: () => void): Unsubscribe;
  onUpdate(listener: (update: TableUpdate) => void): Unsubscribe;
  /** Send an action for the current viewer (action.seat = snapshot.view.seat). Rejected actions change nothing. */
  submit(action: SeatAction): Promise<SubmitResult>;
  /** The player named in snapshot.handoff has the phone: reveal their view. */
  confirmHandoff(): void;
  /** Stops bots and timers. Not available to remote clients (no-op). */
  setPaused(paused: boolean): void;
  setSpeed(speed: GameSpeed): void;
  /** After gameOver: rotate the dealer and deal again. */
  nextGame(): void;
  /** Stop timers, abort pending requests and drop listeners. Call when leaving the table. */
  dispose(): void;
}

// ───────────────────────────── Controller side

export interface ActionRequest {
  /** view.legal is not empty. */
  view: SeatView;
  card: Card;
  /** Epoch ms; after this the session plays a fallback action itself. null = no limit. */
  deadline: number | null;
}

/** One player's source of decisions. The session treats all kinds alike. */
export interface SeatController {
  readonly kind: PlayerSetup['kind'];
  /**
   * Resolve with an action for request.view.seat. `signal` aborts when the answer is no longer needed (timeout,
   * window resolved, session disposed): stop work; a late or rejected promise is ignored.
   * An illegal action is asked for again a limited number of times, then replaced by a fallback.
   */
  requestAction(request: ActionRequest, signal: AbortSignal): Promise<SeatAction>;
  /** Every state change, redacted for this player, whether or not it is their turn. Remote controllers forward these. */
  onUpdate?(update: TableUpdate): void;
  dispose?(): void;
}

// ───────────────────────────── Session

/** Local games, and the host's side of online games. */
export interface GameSession extends TableClient {
  /** Deal the first game (or continue a restored one). Subscribe before calling this. */
  start(): void;
  /** Replace a player's controller in mid-game, e.g. a remote player drops out or reconnects. */
  setController(player: PlayerIndex, controller: SeatController): void;
  setConnected(player: PlayerIndex, connected: boolean): void;
  /** Authoritative snapshot for saving. Contains secrets: local storage only, never send it to a peer. */
  save(): SavedSession;
}

/** Stored under STORAGE_KEYS.resumableGame. Only games without remote players are saved. */
export interface SavedSession {
  version: 1;
  config: SessionConfig;
  /** Resolved base seed. */
  seed: string;
  game: GameState;
  gameNumber: number;
  dealer: PlayerIndex;
  /** By PlayerIndex. */
  scores: [number, number, number, number];
  savedAt: number;
}

export interface SessionDeps {
  /** Required for every 'remote' player. May also replace human or bot controllers in tests. */
  controllers?: Partial<Record<PlayerIndex, SeatController>>;
  /** Injectable clock for tests. Default: setTimeout / Date.now. */
  clock?: { now(): number; setTimeout(fn: () => void, ms: number): unknown; clearTimeout(handle: unknown): void };
  /** Host-side debugging and tests only. */
  onAction?(action: Action, state: GameState): void;
}
