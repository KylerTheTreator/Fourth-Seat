/**
 * GameSession for local games and the online host: owns the engine state, asks SeatControllers for decisions,
 * runs the wait for calls and the beat between moves, and builds what each screen may see.
 *
 * Every change goes through `commit()`: reconcile (screens, timers, requests with the new state), save, publish.
 */
import { fallbackAction, prepareBots } from '../bots';
import { createRng } from '../core';
import type { Rng, Seat } from '../core';
import { applyAction, createGame, legalActions, pendingSeats, redactEvent, tableViewFor, viewFor } from '../engine';
import type { Action, ActionResult, Claim, GameEvent, GameState, SeatAction, SeatView } from '../engine/types';
import { isChoosing } from './callWindow';
import type { CallWindow, Caller } from './callWindow';
import { Countdown, systemClock } from './clock';
import type { Clock } from './clock';
import { createBotController, createFallbackController, createHumanController } from './controllers';
import { TableEmitter } from './emitter';
import { Screens } from './handoff';
import type { HandoffReason } from './handoff';
import { PLAYERS, nextDealer, playerOfSeat, playersBySeat, recordOfGame, seatOfPlayer } from './match';
import { SAVE_VERSION, writeSavedSession } from './persistence';
import { BEAT_MS, CHOOSE_CAP_MS, CHOOSE_MIN_COST_MS, RESUME_MIN_MS } from './timing';
import type {
  CallWait, GameRecord, GameSession, PlayerIndex, SavedSession, SeatController, SessionConfig, SessionDeps,
  SubmitResult, TablePlayer, TableSnapshot, TableUpdate,
} from './types';

/** An illegal or failed answer is asked for again this many times in all, then replaced by a fallback. */
export const MAX_ATTEMPTS = 3;
/** Moves that come close together are saved once, after the screen has had them. */
export const SAVE_DELAY_MS = 300;

interface Request {
  key: string;
  abort: AbortController;
  attempts: number;
}

/** A move the session makes by itself: a forced draw, or closing a call window. */
interface AutoMove {
  key: string;
  delayMs: number;
  action: Action;
}

const randomSeed = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const failure = (message: string): Promise<SubmitResult> => Promise.resolve({ ok: false, message });

export class LocalSession implements GameSession {
  private readonly config: SessionConfig;
  private readonly seed: string;
  private readonly deps: SessionDeps;
  private readonly clock: Clock;
  private readonly emitter = new TableEmitter(() => this.putRackAway());
  private readonly screens: Screens;
  private readonly controllers: SeatController[];
  private readonly fallback: SeatController;
  private readonly connected: [boolean, boolean, boolean, boolean] = [true, true, true, true];
  private readonly requests = new Map<PlayerIndex, Request>();
  private botRngs: Rng[] = [];

  private game: GameState;
  private gameNumber: number;
  private dealer: PlayerIndex;
  private scores: [number, number, number, number];
  private history: GameRecord[];
  /** Every action of this game; null if it began before actions were kept. */
  private actions: Action[] | null = [];
  /** Log entries already sent to listeners. */
  private published: number;
  private window: CallWindow | null = null;
  private auto: { key: string; handle: unknown } | null = null;
  private snapshot: TableSnapshot;
  private started = false;
  private paused = false;
  private disposed = false;
  private saveFailed = false;
  private saveTimer: unknown = null;
  private removeVisibilityListener: () => void = () => {};
  private cancelPrepare: () => void = () => {};

  constructor(config: SessionConfig, deps: SessionDeps = {}, saved?: SavedSession) {
    this.config = { ...config };
    this.deps = deps;
    this.clock = deps.clock ?? systemClock;
    this.seed = saved?.seed ?? config.seed ?? randomSeed();

    if (saved) {
      this.game = saved.game;
      this.gameNumber = saved.gameNumber;
      this.dealer = saved.dealer;
      this.scores = [...saved.scores];
      this.history = [...saved.history];
      this.actions = saved.actions ? [...saved.actions] : null;
      this.published = saved.game.log.length;
    } else {
      this.gameNumber = 1;
      this.dealer = config.firstDealer ?? (createRng(`${this.seed}:dealer`).int(4) as PlayerIndex);
      this.scores = [0, 0, 0, 0];
      this.history = [];
      this.game = this.deal();
      this.published = 0;
    }
    this.seedBots();

    this.fallback = createFallbackController(this.clock, (view) => this.delayFor(view));
    this.controllers = PLAYERS.map((p) => deps.controllers?.[p] ?? this.makeController(p));
    this.screens = new Screens(this.localHumans()[0] ?? 0);
    this.recordIfOver();
    this.arrangeScreens();
    this.snapshot = this.localSnapshot();
    this.watchVisibility();
    // Bots also stand in for guests who drop out, so only a table of local humans never needs them.
    if (this.config.players.some((p) => p.kind !== 'human')) this.cancelPrepare = prepareBots(this.config.card);
  }

  // ───────────────────────────── TableClient

  readonly getSnapshot = (): TableSnapshot => this.snapshot;
  readonly subscribe = (listener: () => void) => this.emitter.subscribe(listener);
  readonly onUpdate = (listener: (update: TableUpdate) => void) => this.emitter.onUpdate(listener);

  readonly submit = (action: SeatAction): Promise<SubmitResult> => {
    if (this.disposed || !this.started) return failure('The game is not running.');
    if (this.paused) return failure('The game is paused.');
    const viewer = this.screens.revealed;
    if (viewer === null) return failure('It is not your turn to hold the phone.');
    // `closeCallWindow` is the host's own and has no seat, so it fails this test too.
    if ((action as Action).type === 'closeCallWindow' || action.seat !== this.seatOf(viewer)) {
      return failure('That is not your seat.');
    }
    const asked = this.screens.claimant === viewer && action.type === 'claim';
    // Someone who cannot use the tile was still offered the button; their "pass" is nothing to the engine.
    if (asked && action.claim.type === 'pass' && !pendingSeats(this.game).includes(action.seat)) {
      this.finishClaim(viewer);
      this.commit();
      return Promise.resolve({ ok: true });
    }
    const refused = this.take(viewer, action);
    if (refused !== null) return failure(refused);
    if (asked) this.finishClaim(viewer);
    // R4, R15.3: a secret choice is made, so the rack goes away again even if it is soon this player's go.
    const chose = action.type === 'pass' || action.type === 'charlestonVote' || action.type === 'courtesy';
    if (chose && this.passAndPlay()) this.screens.cover();
    this.commit();
    return Promise.resolve({ ok: true });
  };

  // Allowed while paused: a cover screen must never be a dead end.
  readonly confirmHandoff = (): void => {
    if (!this.started || this.disposed) return;
    const player = this.screens.confirm();
    if (player === null) return;
    const seat = this.seatOf(player);
    const missed = this.game.log.slice(this.screens.lastSeen(player));
    this.reconcile();
    this.publish(missed.map((event) => redactEvent(event, seat)));
  };

  readonly requestClaim = (player: PlayerIndex): void => {
    if (!this.running() || this.screens.claimant !== null || !this.window?.prompt?.has(player)) return;
    this.screens.claimant = player;
    this.commit();
  };

  readonly closeClaims = (): void => {
    if (!this.running() || !this.window?.prompt) return;
    this.window.prompt = null;
    this.window.closing = true;
    this.screens.claimant = null;
    this.commit();
  };

  readonly hideRack = (): void => {
    if (!this.running() || !this.passAndPlay()) return;
    const { claimant, revealed } = this.screens;
    if (this.window && claimant !== null) {
      // From the private view this is a pass; from the cover screen it only takes back the tap.
      if (revealed === claimant) this.passFor(claimant);
      this.screens.cover();
    } else if (revealed !== null) {
      this.screens.cover();
    } else {
      return;
    }
    this.commit();
  };

  readonly startCall = (): void => {
    if (this.screens.revealed !== null) this.startCallFor(this.screens.revealed);
  };

  readonly cancelCall = (): void => {
    if (this.screens.revealed !== null) this.cancelCallFor(this.screens.revealed);
  };

  readonly setPaused = (paused: boolean): void => {
    if (this.disposed || paused === this.paused) return;
    this.paused = paused;
    this.commit();
  };

  readonly setCallTimer = (callTimerMs: number | null): void => {
    if (this.disposed || callTimerMs === this.config.callTimerMs) return;
    this.config.callTimerMs = callTimerMs;
    const window = this.window;
    // While somebody is choosing what to call, the new clock stands still like the old one did.
    if (window && (window.callers || window.prompt)) {
      window.countdown?.cancel();
      window.countdown = callTimerMs === null ? null : this.countdownFor(window.key, callTimerMs);
    }
    this.commit();
  };

  readonly nextGame = (): void => {
    const { phase } = this.game;
    if (this.disposed || !this.started || phase.type !== 'gameOver') return;
    this.stop();
    this.window = null;
    this.dealer = nextDealer(this.dealer, phase.result.type === 'wall', this.config.rules.dealerStaysOnWallGame);
    this.gameNumber += 1;
    this.game = this.deal();
    this.actions = [];
    this.published = 0;
    this.seedBots();
    this.screens.newGame();
    this.commit();
  };

  readonly dispose = (): void => {
    if (this.disposed) return;
    this.flushSave();
    this.disposed = true;
    this.stop();
    this.removeVisibilityListener();
    this.cancelPrepare();
    for (const controller of this.controllers) controller.dispose?.();
    this.emitter.clear();
  };

  // ───────────────────────────── GameSession

  readonly startCallFor = (player: PlayerIndex): void => {
    const caller = this.callerOf(player);
    if (!this.running() || !caller || caller.answer || caller.choosing || caller.leftMs <= 0) return;
    caller.choosing = true;
    // Alone against bots nobody is kept waiting. Online the time runs out, and that counts as "never mind".
    caller.cap = this.hasRemote() ? new Countdown(this.clock, caller.leftMs, () => this.cancelCallFor(player)) : null;
    this.commit();
  };

  readonly cancelCallFor = (player: PlayerIndex): void => {
    const caller = this.callerOf(player);
    if (this.disposed || !this.window || !caller?.choosing) return;
    this.stopChoosing(caller);
    this.commit();
  };

  readonly start = (): void => {
    if (this.started || this.disposed) return;
    this.started = true;
    this.commit();
  };

  readonly setController = (player: PlayerIndex, controller: SeatController): void => {
    if (this.disposed) return;
    this.withdraw(player);
    const previous = this.controllers[player];
    this.controllers[player] = controller;
    if (previous !== controller) previous.dispose?.();
    this.commit();
  };

  readonly setConnected = (player: PlayerIndex, connected: boolean): void => {
    if (this.disposed || this.connected[player] === connected) return;
    this.connected[player] = connected;
    this.commit();
  };

  readonly save = (): SavedSession => ({
    version: SAVE_VERSION,
    config: { ...this.config },
    seed: this.seed,
    game: this.game,
    gameNumber: this.gameNumber,
    dealer: this.dealer,
    scores: [...this.scores],
    history: [...this.history],
    ...(this.actions ? { actions: [...this.actions] } : {}),
    savedAt: this.clock.now(),
  });

  // ───────────────────────────── Setup

  private deal(): GameState {
    return createGame({ card: this.config.card, rules: this.config.rules }, `${this.seed}:${this.gameNumber}`);
  }

  private seedBots(): void {
    this.botRngs = PLAYERS.map((p) => createRng(this.botKey(p)));
  }

  /** The same for one bot all through one game, also after a resume. */
  private botKey(player: PlayerIndex): string {
    return `${this.seed}:${this.gameNumber}:bot:${player}`;
  }

  private makeController(player: PlayerIndex): SeatController {
    const setup = this.config.players[player];
    if (setup.kind === 'human') return createHumanController();
    if (setup.kind === 'remote') throw new Error(`No controller was given for remote player ${player}.`);
    return createBotController({
      card: this.config.card,
      difficulty: setup.difficulty,
      rng: () => this.botRngs[player],
      temper: () => this.botKey(player),
      clock: this.clock,
      delayMs: (view) => this.delayFor(view),
    });
  }

  /** R15.3: put the rack away when the app goes to the background. */
  private watchVisibility(): void {
    if (typeof document === 'undefined') return;
    const page = document;
    const listener = () => {
      if (page.visibilityState !== 'hidden') return;
      this.putRackAway();
      this.flushSave();
    };
    // A reload or a closed tab: the last move must not be waiting on a timer.
    const leaving = () => this.flushSave();
    page.addEventListener('visibilitychange', listener);
    globalThis.addEventListener?.('pagehide', leaving);
    this.removeVisibilityListener = () => {
      page.removeEventListener('visibilitychange', listener);
      globalThis.removeEventListener?.('pagehide', leaving);
    };
  }

  /**
   * Pass-and-play: whoever looks next must go through the handoff again. Also called when the table screen is
   * left (its `onUpdate` listener goes), since the phone may change hands before anyone comes back. A claim
   * being considered is dropped, not passed.
   */
  private putRackAway(): void {
    if (this.disposed || !this.passAndPlay() || this.screens.revealed === null) return;
    this.screens.cover();
    this.commit();
  }

  // ───────────────────────────── Who is who

  private seatOf(player: PlayerIndex): Seat {
    return seatOfPlayer(player, this.dealer);
  }

  private playerAt(seat: Seat): PlayerIndex {
    return playerOfSeat(seat, this.dealer);
  }

  private isBot(player: PlayerIndex): boolean {
    return this.controllers[player].kind === 'bot';
  }

  private hasRemote(): boolean {
    return this.config.players.some((p) => p.kind === 'remote') || this.controllers.some((c) => c.kind === 'remote');
  }

  private localHumans(): PlayerIndex[] {
    return PLAYERS.filter((p) => this.controllers[p].kind === 'human');
  }

  private passAndPlay(): boolean {
    return this.localHumans().length > 1;
  }

  private running(): boolean {
    return this.started && !this.paused && !this.disposed;
  }

  /** The same beat before every move of every bot: how long one takes must never tell anything. */
  readonly delayFor = (view: SeatView): number => {
    const beat = this.config.beatMs ?? BEAT_MS;
    const { window } = this;
    if (view.phase.type !== 'callWindow' || !window) return beat;
    return window.closing ? 0 : Math.max(0, window.openedAt + beat - this.clock.now());
  };

  // ───────────────────────────── Changing the game

  private apply(action: Action): ActionResult {
    const result = applyAction(this.game, action);
    if (result.ok) {
      this.game = result.state;
      this.actions?.push(action);
      this.recordIfOver();
      this.deps.onAction?.(action, this.game);
    }
    return result;
  }

  /** Play an action, or keep it while a discard waits, if it answers that. Returns why it is refused, or null. */
  private take(player: PlayerIndex, action: SeatAction): string | null {
    const caller = action.type === 'claim' ? this.callerOf(player) : undefined;
    if (action.type !== 'claim' || !caller) {
      const result = this.apply(action);
      return result.ok ? null : result.error.message;
    }
    if (caller.answer) return 'You have already answered.';
    // Anyone may pass; the engine knows only the answers of those who can use the tile.
    if (action.claim.type !== 'pass') {
      const result = applyAction(this.game, action);
      if (!result.ok) return result.error.message;
    }
    this.stopChoosing(caller);
    caller.answer = action.claim;
    return null;
  }

  private callerOf(player: PlayerIndex): Caller | undefined {
    return this.window?.callers?.get(player);
  }

  /** Whether by a claim or by "never mind": the wait goes on in the same way, so the others cannot tell which. */
  private stopChoosing(caller: Caller): void {
    if (caller.choosing && this.window) this.window.atLeastMs = RESUME_MIN_MS;
    if (caller.cap) {
      caller.leftMs = Math.max(0, caller.leftMs - Math.max(CHOOSE_MIN_COST_MS, caller.leftMs - caller.cap.left));
      caller.cap.cancel();
      caller.cap = null;
    }
    caller.choosing = false;
  }

  /** Who a discard waits for changes when a bot takes over a chair, a guest comes back, or a hand is called dead. */
  private updateCallers(callers: Map<PlayerIndex, Caller>): void {
    const people = this.peopleToAsk();
    for (const [player, caller] of callers) {
      if (caller.answer || people.includes(player)) continue;
      this.stopChoosing(caller);
      callers.delete(player);
    }
    for (const player of people) if (!callers.has(player)) callers.set(player, this.newCaller());
  }

  private newCaller(): Caller {
    return { answer: null, choosing: false, leftMs: CHOOSE_CAP_MS, cap: null };
  }

  /** Everyone at the table, on any device, who may still speak up for the discard. Whether they can use it is not asked. */
  private peopleToAsk(): PlayerIndex[] {
    const { phase } = this.game;
    if (phase.type !== 'callWindow') return [];
    return PLAYERS.filter((p) => {
      const seat = this.seatOf(p);
      // A restored window may already hold answers.
      return !this.isBot(p) && seat !== phase.discarder && !this.game.seats[seat].dead && phase.responses[seat] === null;
    });
  }

  /** The people have had their say: play what they answered, and only then ask the bots. */
  private endWait(window: CallWindow): void {
    const { callers } = window;
    if (!callers) return;
    window.countdown?.cancel();
    Object.assign(window, { countdown: null, callers: null, closing: true, expired: true });
    for (const [player, caller] of callers) {
      caller.cap?.cancel();
      const claim: Claim | null = caller.answer;
      const seat = this.seatOf(player);
      // Mahjong first, then turn order: the engine sorts it out, and waits for every answer that could still win.
      if (claim && pendingSeats(this.game).includes(seat)) this.apply({ type: 'claim', seat, claim });
    }
  }

  private recordIfOver(): void {
    const { phase } = this.game;
    if (phase.type !== 'gameOver' || this.history.some((r) => r.gameNumber === this.gameNumber)) return;
    const record = recordOfGame(phase.result, this.dealer, this.gameNumber);
    this.history = [...this.history, record];
    this.scores = [0, 1, 2, 3].map((p) => this.scores[p] + record.deltas[p]) as [number, number, number, number];
  }

  /** Pass-and-play: this player has answered the prompt. */
  private finishClaim(player: PlayerIndex): void {
    this.window?.prompt?.delete(player);
    this.screens.claimant = null;
  }

  private passFor(player: PlayerIndex): void {
    const seat = this.seatOf(player);
    if (pendingSeats(this.game).includes(seat)) this.apply({ type: 'claim', seat, claim: { type: 'pass' } });
    this.finishClaim(player);
  }

  private expireWindow(key: string): void {
    const window = this.window;
    if (!window || window.key !== key) return;
    if (window.callers) {
      this.endWait(window);
      return this.commit();
    }
    Object.assign(window, { countdown: null, prompt: null, closing: true, expired: true });
    this.screens.claimant = null;
    this.commit();
  }

  // ───────────────────────────── Keeping screens, timers and requests in step with the state

  private commit(): void {
    this.reconcile();
    this.publish();
  }

  private reconcile(): void {
    if (this.disposed) return;
    this.trackWindow();
    if (this.window?.callers) {
      this.updateCallers(this.window.callers);
      if (![...this.window.callers.values()].some((caller) => caller.answer === null)) {
        this.endWait(this.window);
        this.trackWindow();
      }
    }
    this.arrangeScreens();
    if (!this.started || this.paused) return this.stop();

    const window = this.window;
    if (window) {
      if (window.prompt && window.prompt.size === 0) {
        window.prompt = null;
        window.closing = true;
      }
      for (const caller of window.callers?.values() ?? []) caller.cap?.resume();
      if (this.screens.claimant !== null || isChoosing(window)) window.countdown?.pause();
      else {
        window.countdown?.resume(window.atLeastMs);
        window.atLeastMs = 0;
      }
    }
    const pending = pendingSeats(this.game);
    this.schedule(this.autoMove(pending));
    this.askControllers(pending);
  }

  /** Stop every timer and withdraw every request. */
  private stop(): void {
    this.window?.countdown?.pause();
    for (const caller of this.window?.callers?.values() ?? []) caller.cap?.pause();
    this.schedule(null);
    for (const player of PLAYERS) this.withdraw(player);
  }

  private countdownFor(key: string, durationMs: number): Countdown {
    return new Countdown(this.clock, durationMs, () => this.expireWindow(key));
  }

  private trackWindow(): void {
    const { phase } = this.game;
    const key = `${this.gameNumber}:${this.game.discards.length}`;
    if (phase.type === 'callWindow' && this.window?.key === key) return;
    this.window?.countdown?.cancel();
    this.window = null;
    this.screens.claimant = null;
    if (phase.type !== 'callWindow') return;

    // Everyone but the discarder is asked, whether or not they can use the tile.
    const people = this.peopleToAsk();
    const party = this.passAndPlay();
    const { callTimerMs } = this.config;
    this.window = {
      key,
      tile: phase.tile,
      openedAt: this.clock.now(),
      callers: people.length > 0 && !party ? new Map(people.map((p) => [p, this.newCaller()])) : null,
      prompt: people.length > 0 && party ? new Set(people) : null,
      closing: false,
      expired: false,
      countdown: callTimerMs !== null && people.length > 0 ? this.countdownFor(key, callTimerMs) : null,
      atLeastMs: 0,
    };
  }

  private arrangeScreens(): void {
    const screens = this.screens;
    const humans = this.localHumans();
    if (humans.length < 2) {
      screens.revealed = humans[0] ?? null;
      screens.handoff = null;
      screens.perspective = humans[0] ?? 0;
      return;
    }
    const { phase } = this.game;
    switch (phase.type) {
      case 'gameOver':
        screens.cover();
        return;
      case 'callWindow':
        if (screens.claimant !== null && !this.window?.prompt?.has(screens.claimant)) screens.claimant = null;
        screens.updateCallWindow();
        return;
      default: {
        const drawsItself = phase.type === 'draw' && this.config.autoDraw;
        const needed = drawsItself
          ? []
          : pendingSeats(this.game)
              .map((seat) => this.playerAt(seat))
              .filter((p) => humans.includes(p));
        const reason: HandoffReason =
          phase.type === 'charleston' || phase.type === 'courtesy'
            ? phase.type
            : phase.type === 'charlestonVote'
              ? 'vote'
              : 'turn';
        screens.update(needed, reason);
      }
    }
  }

  private autoMove(pending: Seat[]): AutoMove | null {
    const { phase } = this.game;
    if (phase.type === 'draw') {
      const player = this.playerAt(phase.seat);
      if (!this.isBot(player) && !this.config.autoDraw) return null;
      const key = `draw:${this.gameNumber}:${this.game.log.length}`;
      return { key, delayMs: this.config.beatMs ?? BEAT_MS, action: { type: 'draw', seat: phase.seat } };
    }
    const window = this.window;
    if (phase.type !== 'callWindow' || !window || window.prompt || window.callers) return null;
    let delayMs: number;
    if (window.closing) {
      const waiting = pending.some((seat) => {
        const player = this.playerAt(seat);
        if (this.isBot(player)) return true;
        return !window.expired && this.controllers[player].kind === 'remote' && this.connected[player];
      });
      if (waiting) return null;
      delayMs = 0;
    } else {
      if (pending.length > 0) return null;
      delayMs = Math.max(0, window.openedAt + (this.config.beatMs ?? BEAT_MS) - this.clock.now());
    }
    return { key: `close:${window.key}`, delayMs, action: { type: 'closeCallWindow', tile: window.tile } };
  }

  /** Keep the running timer if it is for the same move. */
  private schedule(move: AutoMove | null): void {
    if (move && this.auto?.key === move.key) return;
    if (this.auto) this.clock.clearTimeout(this.auto.handle);
    this.auto = null;
    if (!move) return;
    const handle = this.clock.setTimeout(() => {
      this.auto = null;
      if (this.apply(move.action).ok) this.commit();
    }, move.delayMs);
    this.auto = { key: move.key, handle };
  }

  private askControllers(pending: Seat[]): void {
    for (const player of PLAYERS) {
      if (!this.wantsDecision(player, pending)) {
        this.withdraw(player);
        continue;
      }
      const key = this.decisionKey(player);
      if (this.requests.get(player)?.key === key) continue;
      this.withdraw(player);
      this.ask(player, key, 0);
    }
  }

  private wantsDecision(player: PlayerIndex, pending: Seat[]): boolean {
    const { phase } = this.game;
    const seat = this.seatOf(player);
    const kind = this.controllers[player].kind;
    if (phase.type === 'gameOver') return false;
    // Forced draws are made by the session itself.
    if (phase.type === 'draw' && (kind === 'bot' || this.config.autoDraw)) return false;
    const window = this.window;
    if (window) {
      if (window.callers) {
        // The bots are asked when the people have had their say, so that nobody sees a call before that. With manual
        // dead hands a guest may also challenge.
        const caller = window.callers.get(player);
        const owes = caller !== undefined && caller.answer === null;
        return kind !== 'bot' && (owes || (kind === 'remote' && legalActions(this.game, seat).some((l) => l.type === 'challenge')));
      }
      // While the prompt is open, local humans answer through it and bots wait, so nobody is cut short.
      if (window.prompt && kind !== 'remote') return false;
      if (window.expired && kind !== 'bot') return false;
      // With manual dead hands a guest may challenge even when the game is not waiting for them.
      if (kind === 'remote') return pending.includes(seat) || legalActions(this.game, seat).length > 0;
    }
    return pending.includes(seat);
  }

  /** Changes whenever an outstanding answer would be out of date. */
  private decisionKey(player: PlayerIndex): string {
    const { phase, log } = this.game;
    const base = `${this.gameNumber}:${this.connected[player]}:${phase.type}`;
    switch (phase.type) {
      case 'charleston':
        return `${base}:${phase.round}:${phase.direction}:${phase.mustPassOwn}`;
      case 'charlestonVote':
      case 'courtesy':
        return base;
      case 'callWindow':
        return `${base}:${this.window?.key}:${this.window?.closing}`;
      default:
        return `${base}:${log.length}`;
    }
  }

  private withdraw(player: PlayerIndex): void {
    const request = this.requests.get(player);
    if (!request) return;
    this.requests.delete(player);
    request.abort.abort();
  }

  private ask(player: PlayerIndex, key: string, attempts: number): void {
    const request: Request = { key, attempts, abort: new AbortController() };
    this.requests.set(player, request);
    const dropped = !this.connected[player] && !this.isBot(player);
    const controller = dropped ? this.fallback : this.controllers[player];
    const actionRequest = {
      view: this.viewOf(player),
      card: this.config.card,
      deadline: this.window?.countdown?.endsAt ?? null,
    };
    let answer: Promise<SeatAction>;
    try {
      answer = controller.requestAction(actionRequest, request.abort.signal);
    } catch (error) {
      answer = Promise.reject(error);
    }
    answer.then(
      (action) => this.answered(player, request, action),
      (error: unknown) => {
        if (!request.abort.signal.aborted) console.error(error);
        this.answered(player, request, null);
      },
    );
  }

  private answered(player: PlayerIndex, request: Request, action: SeatAction | null): void {
    if (this.disposed || this.requests.get(player) !== request || request.abort.signal.aborted) return;
    this.requests.delete(player);
    const seat = this.seatOf(player);
    const mine = action !== null && (action as Action).type !== 'closeCallWindow' && action.seat === seat;
    if (mine && this.take(player, action) === null) return this.commit();
    if (request.attempts + 1 < MAX_ATTEMPTS) return this.ask(player, request.key, request.attempts + 1);
    // A guest who was only free to challenge is not owed a move.
    const caller = this.callerOf(player);
    if (caller && !caller.answer) {
      this.take(player, { type: 'claim', seat, claim: { type: 'pass' } });
      return this.commit();
    }
    if (!pendingSeats(this.game).includes(seat) || !this.playFallback(seat)) {
      // Keep the entry so this is not asked for again and again.
      this.requests.set(player, request);
      return;
    }
    this.commit();
  }

  private playFallback(seat: Seat): boolean {
    try {
      if (this.apply(fallbackAction(viewFor(this.game, seat))).ok) return true;
    } catch (error) {
      console.error(error);
    }
    const { phase } = this.game;
    if (phase.type === 'callWindow' && this.apply({ type: 'closeCallWindow', tile: phase.tile }).ok) return true;
    console.error(`No move could be made for seat ${seat}.`);
    return false;
  }

  // ───────────────────────────── Publishing

  private publish(recap?: GameEvent[]): void {
    if (this.disposed) return;
    // Nothing is dealt, as far as listeners know, until start().
    const fresh = this.started ? this.game.log.slice(this.published) : [];
    if (this.started) this.published = this.game.log.length;
    this.snapshot = this.localSnapshot();
    const viewer = this.screens.revealed;
    const seat = viewer === null ? null : this.seatOf(viewer);
    if (viewer !== null) this.screens.markSeen(viewer, this.game.log.length);

    const events = recap ?? fresh.map((event) => redactEvent(event, seat));
    const forControllers = this.controllerUpdates(fresh);
    this.persist();
    this.emitter.emit(
      recap || events.length ? { seat, recap: recap !== undefined, events, snapshot: this.snapshot } : null,
      () => forControllers.forEach((send) => send()),
    );
  }

  /** Built now, delivered in order with the listeners. */
  private controllerUpdates(fresh: GameEvent[]): (() => void)[] {
    return PLAYERS.flatMap((player) => {
      const controller = this.controllers[player];
      if (!controller.onUpdate) return [];
      const seat = this.seatOf(player);
      const update: TableUpdate = {
        seat,
        recap: false,
        events: fresh.map((event) => redactEvent(event, seat)),
        snapshot: this.playerSnapshot(player),
      };
      return [() => controller.onUpdate?.(update)];
    });
  }

  /** Remote games are not saved: the guests' places cannot be restored. */
  private persist(): void {
    if (!this.started || this.deps.persist === false || this.hasRemote()) return;
    // At once when no later chance is certain: a hidden page may be discarded, and a finished game is in the stats.
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (hidden || this.game.phase.type === 'gameOver') return this.writeSave();
    this.saveTimer ??= this.clock.setTimeout(() => this.writeSave(), SAVE_DELAY_MS);
  }

  private flushSave(): void {
    if (this.saveTimer !== null) this.writeSave();
  }

  private writeSave(): void {
    if (this.saveTimer !== null) this.clock.clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (writeSavedSession(this.save()) || this.saveFailed) return;
    this.saveFailed = true;
    this.deps.onSaveFailed?.();
  }

  // ───────────────────────────── Snapshots

  /** What a player sees. While a discard waits, the choice to call or pass is there for everyone (see CallWait). */
  private viewOf(player: PlayerIndex): SeatView {
    const view = viewFor(this.game, this.seatOf(player));
    const caller = this.callerOf(player);
    if (!caller || view.phase.type !== 'callWindow') return view;
    const others = view.legal.filter((l) => l.type !== 'claim');
    const claim = view.legal.find((l) => l.type === 'claim') ?? { type: 'claim', exposures: [], mahjong: null };
    return { ...view, phase: { ...view.phase, mine: caller.answer }, legal: caller.answer ? others : [claim, ...others] };
  }

  private callWaitOf(player: PlayerIndex | null): CallWait | null {
    const caller = player === null ? undefined : this.callerOf(player);
    return caller ? { choosing: caller.choosing, held: isChoosing(this.window), spent: caller.leftMs <= 0 } : null;
  }

  /** What this device's screen may show. */
  private localSnapshot(): TableSnapshot {
    const { revealed, handoff, perspective, claimant } = this.screens;
    const window = this.window;
    return {
      ...this.sharedSnapshot(revealed),
      view: revealed === null ? null : this.viewOf(revealed),
      viewer: revealed,
      perspective,
      handoff,
      claimPrompt: window?.prompt && claimant === null ? { players: [...window.prompt] } : null,
      canStartNextGame: true,
    };
  }

  /** What a remote player's screen may show. */
  private playerSnapshot(player: PlayerIndex): TableSnapshot {
    return {
      ...this.sharedSnapshot(player),
      view: this.viewOf(player),
      viewer: player,
      perspective: player,
      handoff: null,
      claimPrompt: null,
      canStartNextGame: false,
    };
  }

  private sharedSnapshot(viewer: PlayerIndex | null) {
    const { window } = this;
    const mine = viewer === null ? undefined : this.callerOf(viewer);
    // In pass-and-play the countdown belongs to the public prompt. Otherwise everyone sees it, or their own time to choose.
    const shown = window?.callers ? true : !!window?.prompt && this.screens.claimant === null;
    const countdown = mine?.choosing ? mine.cap : shown ? window?.countdown : null;
    const players = PLAYERS.map((index): TablePlayer => {
      const setup = this.config.players[index];
      const kind = this.controllers[index].kind;
      return {
        index,
        name: setup.name,
        ...(setup.avatar === undefined ? {} : { avatar: setup.avatar }),
        kind,
        ...(kind === 'bot' && setup.kind === 'bot' ? { difficulty: setup.difficulty } : {}),
        seat: this.seatOf(index),
        score: this.scores[index],
        connected: this.connected[index],
      };
    }) as TableSnapshot['players'];
    return {
      table: tableViewFor(this.game),
      history: this.history,
      players,
      playerAtSeat: playersBySeat(this.dealer),
      card: this.config.card,
      gameNumber: this.gameNumber,
      gameId: createRng(`${this.seed}:${this.gameNumber}:id`).int(2 ** 32).toString(36),
      callWait: this.callWaitOf(viewer),
      timer: countdown && countdown.endsAt !== null ? { endsAt: countdown.endsAt, durationMs: countdown.durationMs } : null,
      callTimerMs: this.config.callTimerMs,
      autoDraw: this.config.autoDraw,
      paused: this.paused,
    };
  }
}
