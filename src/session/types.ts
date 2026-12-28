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
 * game. seat = (player - dealer + 4) % 4. The dealer moves one player to the right after every game (R2.4).
 */
import type { BotDifficulty } from '../bots/types';
import type { Card } from '../card/types';
import type { PerSeat, Seat } from '../core';
import type { Action, GameEvent, GameState, HouseRules, SeatAction, SeatView, TableView } from '../engine/types';

// ───────────────────────────── Setup

/** Fixed chair for the session, in turn order. Not the same as Seat. */
export type PlayerIndex = 0 | 1 | 2 | 3;

export type PlayerSetup =
  /** A human on this device. Two or more make it pass-and-play. */
  | { kind: 'human'; name: string; avatar?: string }
  | { kind: 'bot'; name: string; avatar?: string; difficulty: BotDifficulty }
  /** A human on another device; its SeatController is passed to createSession. */
  | { kind: 'remote'; name: string; avatar?: string };

/** How long a discard waits for a call; 'none' = no limit. The values in ms are in timing.ts. */
export type CallTime = 'fast' | 'normal' | 'slow' | 'none';

export interface SessionConfig {
  players: [PlayerSetup, PlayerSetup, PlayerSetup, PlayerSetup];
  card: Card;
  rules: HouseRules;
  /** How long another player's discard waits for a call; null = until everyone has called or passed. R6.19 */
  callTimerMs: number | null;
  /** The pause before each automatic move. Default BEAT_MS; 0 in tests. */
  beatMs?: number;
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

/** One finished game, for the running tally. Arrays by PlayerIndex. */
export interface GameRecord {
  gameNumber: number;
  /** null = wall game. */
  winner: PlayerIndex | null;
  handId: string | null;
  value: number;
  deltas: [number, number, number, number];
}

/**
 * Pass-and-play call window (R6.22), shown on the public table. One "I want it" button for EVERY player in `players`,
 * whether or not they can use the tile. Buttons call requestClaim(player); "nobody" calls closeClaims().
 */
export interface ClaimPrompt {
  players: PlayerIndex[];
}

/** Pass-and-play: cover the screen until `player` confirms they hold the phone. */
export interface Handoff {
  player: PlayerIndex;
  /** Why they are needed; the UI may show this BEFORE the reveal, so it must not hold secrets. */
  reason: 'turn' | 'claim' | 'charleston' | 'vote' | 'courtesy' | 'game-over';
}

/**
 * The wait after another player's discard (R6.19): every person may press Call or Pass, whether or not they can use the
 * tile. While `view.legal` holds a claim, this player has not answered yet. A claim with no exposures and no Mahjong
 * means that they cannot use the tile; the table says so only after they press Call. `view.phase.mine` is their answer.
 */
export interface CallWait {
  /** This player pressed Call and is choosing: the clock stands still until they claim, or say never mind. */
  choosing: boolean;
  /** The clock stands still because someone at the table is choosing. */
  held: boolean;
  /** Online: this player's time to choose is used up for this discard, so Call does nothing any more. */
  spent: boolean;
}

/**
 * Immutable: a new object whenever anything changes, the same object otherwise, so it works directly with
 * React's useSyncExternalStore(client.subscribe, client.getSnapshot).
 */
export interface TableSnapshot {
  /** Public information, always present and safe to draw. */
  table: TableView;
  /**
   * The private view of the player holding the device, or null when no rack may be shown.
   * One human on this device: always set. Pass-and-play has three screens:
   *   private  view != null                      that player's rack and choices
   *   handoff  view == null, handoff != null     cover screen until confirmHandoff()
   *   public   view == null, handoff == null     bots play, or the claimPrompt is open
   */
  view: SeatView | null;
  /** Player whose view is on screen; null when view is null. */
  viewer: PlayerIndex | null;
  /** Chair to draw at the bottom of the screen; stays put on public and handoff screens. */
  perspective: PlayerIndex;
  handoff: Handoff | null;
  claimPrompt: ClaimPrompt | null;
  /** Set while a discard waits for the people at the table. Always null in pass-and-play, which has `claimPrompt`. */
  callWait: CallWait | null;
  /** Finished games, oldest first. */
  history: GameRecord[];
  /** Indexed by PlayerIndex. */
  players: [TablePlayer, TablePlayer, TablePlayer, TablePlayer];
  /** Map a Seat in `view` or an event to its player: players[playerAtSeat[seat]]. */
  playerAtSeat: PerSeat<PlayerIndex>;
  card: Card;
  /** 1-based. */
  gameNumber: number;
  /**
   * Names this deal: the same after a resume and on every device, different for the next game. For things a device keeps
   * per game (pinned hands). Says nothing about the seed. Absent in lessons, which are not real games.
   */
  gameId?: string;
  /** When the wait for calls ends, or this player's time to choose; null = no clock is running. */
  timer: { endsAt: number; durationMs: number } | null;
  /** The table's time to call, in ms; null = no limit. */
  callTimerMs: number | null;
  paused: boolean;
  /** Whether nextGame() may be called on this device (always for local games, host only online). */
  canStartNextGame: boolean;
  /** The session draws for the players: 'draw' is legal for a moment, but nobody has to tap anything. */
  autoDraw?: boolean;
}

/**
 * New events, redacted for `seat` (null = public screen), with the snapshot after them.
 * Animate from these; render from the snapshot.
 */
export interface TableUpdate {
  seat: Seat | null;
  /**
   * true on the first update after confirmHandoff(): `events` then repeats everything since this player last looked,
   * redacted for them. Show it as a short recap (R15.3), not as animations.
   */
  recap: boolean;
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
  /** Pass-and-play claim prompt: this player wants the discard. Leads to their handoff, then their private view. */
  requestClaim(player: PlayerIndex): void;
  /** Pass-and-play claim prompt: nobody (else) wants it. */
  closeClaims(): void;
  /** Pass-and-play: "never mind" / "done". Hides the rack; during a call window it passes for the viewer. */
  hideRack(): void;
  /** The viewer pressed Call: stop the clock for the whole table while they choose (R6.19). Online there is a limit. */
  startCall(): void;
  /** "Never mind": the tile goes back and the wait goes on with what was left of it, at least RESUME_MIN_MS. */
  cancelCall(): void;
  /** Stops bots and timers. Not available to remote clients (no-op). */
  setPaused(paused: boolean): void;
  /** Change the time to call in mid-game. An open wait starts again with the new time, or stops counting. */
  setCallTimer(callTimerMs: number | null): void;
  /** After gameOver: rotate the dealer and deal again. */
  nextGame(): void;
  /** Stop timers, abort pending requests and drop listeners. Call when leaving the table. */
  dispose(): void;
}

// ───────────────────────────── Controller side

export interface ActionRequest {
  /** The game is waiting for this seat; view.legal is not empty. */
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
  /** The pause before a bot answers, for a bot that takes over a guest's chair: the same as every other bot's. */
  delayFor(view: SeatView): number;
  /** `startCall` and `cancelCall` for a guest. */
  startCallFor(player: PlayerIndex): void;
  cancelCallFor(player: PlayerIndex): void;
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
  history: GameRecord[];
  /** Every action of this game so far, in order (see replay.ts). Missing in saves from before there were reviews. */
  actions?: Action[];
  savedAt: number;
}

export interface SessionDeps {
  /** Required for every 'remote' player. May also replace human or bot controllers in tests. */
  controllers?: Partial<Record<PlayerIndex, SeatController>>;
  /** Injectable clock for tests. Default: setTimeout / Date.now. */
  clock?: { now(): number; setTimeout(fn: () => void, ms: number): unknown; clearTimeout(handle: unknown): void };
  /** false = never write the resumable game (tutorial lessons, demos). Default true. */
  persist?: boolean;
  /** The resumable game could not be written. Called once per session. */
  onSaveFailed?(): void;
  /** Host-side debugging and tests only. */
  onAction?(action: Action, state: GameState): void;
}
