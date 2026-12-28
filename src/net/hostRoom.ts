/**
 * The host's side of a room: the lobby, who sits where, and the bridge between guests and the GameSession.
 * The host's browser is the authority; guests get only what the session redacted for their chair.
 */
import { chooseBotAction, fallbackAction } from '../bots';
import type { BotDifficulty } from '../bots/types';
import { validateCard } from '../card';
import type { Card } from '../card/types';
import { createRng } from '../core';
import { DEFAULT_RULES } from '../engine';
import type { HouseRules, SeatAction, SeatView } from '../engine/types';
import { createBotController, createSession } from '../session';
import type {
  GameSession,
  PlayerIndex,
  PlayerSetup,
  SessionDeps,
  TableClient,
  TableSnapshot,
  TableUpdate,
} from '../session/types';
import { COVER_AFTER_MS, IDLE_MOVE_MS, NAME_LIMIT, SILENCE_MS, cleanName, makeToken, parseGuestMessage } from './protocol';
import { createGuestController } from './remoteController';
import type { GuestController } from './remoteController';
import { PROTOCOL_VERSION } from './types';
import type { GuestMessage, HostMessage, LobbyPlayer, LobbyState, PeerId, RejectReason, Transport } from './types';

type Clock = NonNullable<SessionDeps['clock']>;

export const PLAYER_INDEXES: readonly PlayerIndex[] = [0, 1, 2, 3];
export const BOT_NAMES = ['Rose', 'Walt', 'June'] as const;

const TICK_MS = 2_000;
/** A connection must introduce itself this fast. */
const HELLO_MS = 10_000;
const MAX_CONNECTIONS = 10;
/** Messages a guest may send at once, and per second after that. */
const BURST = 40;
const PER_SECOND = 10;
/** Unreadable messages before a connection is cut. */
const MAX_STRIKES = 20;
/** Messages over the limit before a connection is cut. */
const MAX_FLOOD = 300;
/** A full update is the biggest thing a guest can ask for. */
const RESYNC_GAP_MS = 1_000;
/** A dropped lobby chair is held this long: people lock their phones while waiting. */
const LOBBY_HOLD_MS = 120_000;

export interface HostRoomOptions {
  roomCode: string;
  hostName: string;
  cardName?: string;
  difficulty?: BotDifficulty;
  clock?: Clock;
  /** How long after a drop a bot takes over. */
  coverAfterMs?: number;
  /** How long a dropped guest keeps a lobby chair. */
  lobbyHoldMs?: number;
}

export interface StartOptions {
  card: Card;
  callTimerMs: number | null;
  /** For tests. */
  beatMs?: number;
  rules?: HouseRules;
  /** For tests. */
  seed?: string;
  firstDealer?: PlayerIndex;
}

/** The host's table. Call `start()` once something is listening; `dispose()` also closes the room. */
export interface HostTable extends TableClient {
  start(): void;
  /** A bot made one move for a connected guest who took too long. */
  onPlayedFor(listener: (player: PlayerIndex) => void): () => void;
}

interface Connection {
  peer: PeerId;
  player: PlayerIndex | null;
  openedAt: number;
  lastSeen: number;
  budget: number;
  budgetAt: number;
  strikes: number;
  flood: number;
  resyncAt: number;
  lastRequestId: number;
  seq: number;
  needsFull: boolean;
}

interface Guest {
  token: string;
  name: string;
  player: PlayerIndex;
  /** null = dropped. */
  peer: PeerId | null;
  controller: GuestController | null;
  /** A bot has taken over until they come back. */
  covered: boolean;
  coverTimer: unknown;
  lastUpdate: TableUpdate | null;
  /** The move the game last waited for them to make, and since when. */
  owed: string | null;
  owedSince: number;
  /** A bot has just called or exchanged for them, which leaves the rest of that turn to play. */
  unfinished: 'call' | 'exchange' | null;
}

/** Names the decision the table is at. It changes with every move of the player it waits for, and not before. */
function moveKey({ gameNumber, table }: TableSnapshot): string {
  const { phase, discards, eventCount } = table;
  switch (phase.type) {
    case 'charleston':
      return `${gameNumber}:${phase.round}:${phase.direction}:${phase.mustPassOwn}`;
    case 'callWindow':
      return `${gameNumber}:call:${discards.length}`;
    case 'turn':
      return `${gameNumber}:turn:${eventCount}`;
    default:
      return `${gameNumber}:${phase.type}`;
  }
}

export class HostRoom {
  private readonly clock: Clock;
  private readonly coverAfterMs: number;
  private readonly lobbyHoldMs: number;
  /** Tokens the host has removed. */
  private readonly removed = new Set<string>();
  private readonly connections = new Map<PeerId, Connection>();
  private guests: Guest[] = [];
  private hostPlayer: PlayerIndex = 0;
  private hostName: string;
  private difficulty: BotDifficulty;
  private cardName: string;
  private session: GameSession | null = null;
  private options: StartOptions | null = null;
  private seed = '';
  private lobby!: LobbyState;
  private readonly listeners = new Set<() => void>();
  /** Fired when a guest drops or returns during a game. */
  private readonly awayListeners = new Set<() => void>();
  private awayVersion = 0;
  private readonly playedForListeners = new Set<(player: PlayerIndex) => void>();
  private tickTimer: unknown = null;
  private lastTick: number;
  private closed = false;
  private readonly unlisten: (() => void)[];

  constructor(
    private readonly transport: Transport,
    private readonly setup: HostRoomOptions,
  ) {
    this.clock = setup.clock ?? {
      now: () => Date.now(),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    };
    this.coverAfterMs = setup.coverAfterMs ?? COVER_AFTER_MS;
    this.lobbyHoldMs = setup.lobbyHoldMs ?? LOBBY_HOLD_MS;
    this.hostName = cleanName(setup.hostName) || 'Host';
    this.difficulty = setup.difficulty ?? 'intermediate';
    this.cardName = setup.cardName ?? '';
    this.lastTick = this.clock.now();
    this.unlisten = [
      transport.onPeer(({ type, peer }) => {
        if (type === 'joined') this.connection(peer);
        else this.lose(peer);
      }),
      transport.onMessage((message, peer) => this.receive(message, peer)),
    ];
    this.buildLobby();
    this.tick();
  }

  // ───────────────────────────── Lobby

  readonly getLobby = (): LobbyState => this.lobby;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** The host's own chair. */
  get player(): PlayerIndex {
    return this.hostPlayer;
  }

  setChoices(choices: { difficulty?: BotDifficulty; cardName?: string }): void {
    this.difficulty = choices.difficulty ?? this.difficulty;
    this.cardName = choices.cardName ?? this.cardName;
    this.changed();
  }

  moveHost(player: PlayerIndex): void {
    if (this.session || !this.isOpen(player)) return;
    this.hostPlayer = player;
    this.changed();
  }

  /** Lobby only: take a guest out of the room. */
  remove(player: PlayerIndex): void {
    const guest = this.guestAt(player);
    if (this.session || !guest) return;
    const peer = guest.peer;
    this.removed.add(guest.token);
    this.forget(guest);
    if (peer !== null) this.reject(peer, 'removed');
    this.changed();
  }

  // ───────────────────────────── Starting

  start(options: StartOptions): HostTable {
    if (this.closed || this.session) throw new Error('This room cannot start a game.');
    // Guests refuse a card that fails this, which would leave them waiting for a game that never appears.
    if (!validateCard(options.card).ok) throw new Error('This card has problems and cannot be used online.');
    this.options = options;
    this.seed = options.seed ?? makeToken();
    const names: string[] = [...BOT_NAMES];
    const players = PLAYER_INDEXES.map((index): PlayerSetup => {
      if (index === this.hostPlayer) return { kind: 'human', name: this.hostName };
      const guest = this.guestAt(index);
      if (guest) return { kind: 'remote', name: guest.name };
      return { kind: 'bot', name: names.shift() ?? 'Bot', difficulty: this.difficulty };
    }) as [PlayerSetup, PlayerSetup, PlayerSetup, PlayerSetup];
    const controllers: NonNullable<SessionDeps['controllers']> = {};
    for (const guest of this.guests) {
      this.clearCover(guest);
      controllers[guest.player] = guest.controller = this.controllerFor(guest);
    }
    const session = createSession(
      {
        players,
        card: options.card,
        rules: options.rules ?? { ...DEFAULT_RULES },
        callTimerMs: options.callTimerMs,
        ...(options.beatMs === undefined ? {} : { beatMs: options.beatMs }),
        autoDraw: true,
        seed: this.seed,
        ...(options.firstDealer === undefined ? {} : { firstDealer: options.firstDealer }),
      },
      // Never saved: it would overwrite the host's own saved game, and guests could not be restored.
      { controllers, persist: false, clock: this.clock },
    );
    this.session = session;
    this.cardName = options.card.name;
    this.changed();
    for (const guest of this.guests) if (guest.peer === null) this.startCover(guest);
    return this.tableFor(session);
  }

  /** The session with dropped guests shown as disconnected at once, before a bot takes over. */
  private tableFor(session: GameSession): HostTable {
    let cache: { from: TableSnapshot; version: number; out: TableSnapshot } | null = null;
    const getSnapshot = (): TableSnapshot => {
      const from = session.getSnapshot();
      if (cache?.from !== from || cache.version !== this.awayVersion) {
        cache = { from, version: this.awayVersion, out: this.decorate(from) };
      }
      return cache.out;
    };
    return {
      getSnapshot,
      subscribe: (listener) => {
        const stop = session.subscribe(listener);
        this.awayListeners.add(listener);
        return () => {
          stop();
          this.awayListeners.delete(listener);
        };
      },
      onUpdate: (listener) => session.onUpdate((update) => listener({ ...update, snapshot: getSnapshot() })),
      submit: session.submit,
      confirmHandoff: session.confirmHandoff,
      requestClaim: session.requestClaim,
      closeClaims: session.closeClaims,
      hideRack: session.hideRack,
      startCall: session.startCall,
      cancelCall: session.cancelCall,
      setPaused: session.setPaused,
      setCallTimer: session.setCallTimer,
      nextGame: session.nextGame,
      start: session.start,
      onPlayedFor: (listener) => {
        this.playedForListeners.add(listener);
        return () => void this.playedForListeners.delete(listener);
      },
      dispose: () => this.close(),
    };
  }

  private decorate(snapshot: TableSnapshot): TableSnapshot {
    if (!this.guests.some((g) => g.peer === null)) return snapshot;
    return {
      ...snapshot,
      players: snapshot.players.map((p) =>
        this.guestAt(p.index)?.peer === null ? { ...p, connected: false } : p,
      ) as TableSnapshot['players'],
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clock.clearTimeout(this.tickTimer);
    for (const guest of this.guests) this.clearCover(guest);
    this.transport.send({ type: 'closed' });
    for (const stop of this.unlisten) stop();
    this.transport.close();
    this.session?.dispose();
    this.listeners.clear();
    this.awayListeners.clear();
    this.playedForListeners.clear();
  }

  // ───────────────────────────── Connections

  private connection(peer: PeerId): Connection {
    const known = this.connections.get(peer);
    if (known) return known;
    if (this.connections.size >= MAX_CONNECTIONS) {
      // Make room by dropping the oldest stranger, so idle connections cannot lock a real player out.
      const stranger = [...this.connections.values()].find((c) => c.player === null);
      if (stranger) this.cut(stranger.peer);
    }
    const now = this.clock.now();
    const fresh: Connection = {
      peer,
      player: null,
      openedAt: now,
      lastSeen: now,
      budget: BURST,
      budgetAt: now,
      strikes: 0,
      flood: 0,
      resyncAt: -Infinity,
      lastRequestId: 0,
      seq: 0,
      needsFull: true,
    };
    this.connections.set(peer, fresh);
    return fresh;
  }

  private send(peer: PeerId, message: HostMessage): void {
    this.transport.send(message, peer);
  }

  private reject(peer: PeerId, reason: RejectReason): void {
    this.send(peer, { type: 'rejected', reason });
    this.connections.delete(peer);
    this.transport.disconnect(peer);
  }

  private cut(peer: PeerId): void {
    this.transport.disconnect(peer);
    this.lose(peer);
  }

  /** The link is gone, or the guest went silent. */
  private lose(peer: PeerId): void {
    const connection = this.connections.get(peer);
    if (!connection) return;
    this.connections.delete(peer);
    const guest = connection.player === null ? undefined : this.guestAt(connection.player);
    if (!guest || guest.peer !== peer) return;
    guest.peer = null;
    this.startCover(guest);
    this.awayChanged();
  }

  private tick(): void {
    if (this.closed) return;
    const now = this.clock.now();
    // If this device was asleep, everyone looks silent: give them a fresh start instead.
    const slept = now - this.lastTick > TICK_MS * 3;
    this.lastTick = now;
    for (const connection of [...this.connections.values()]) {
      if (slept) connection.lastSeen = now;
      const silent = now - connection.lastSeen > SILENCE_MS;
      const mute = connection.player === null && now - connection.openedAt > HELLO_MS && !slept;
      if (silent || mute) this.cut(connection.peer);
    }
    for (const guest of [...this.guests]) this.checkIdle(guest, now, slept);
    this.tickTimer = this.clock.setTimeout(() => this.tick(), TICK_MS);
  }

  // ───────────────────────────── Messages

  private receive(raw: unknown, peer: PeerId): void {
    if (this.closed) return;
    const connection = this.connection(peer);
    const now = this.clock.now();
    connection.budget = Math.min(BURST, connection.budget + ((now - connection.budgetAt) / 1000) * PER_SECOND);
    connection.budgetAt = now;
    if (connection.budget < 1) {
      if (++connection.flood > MAX_FLOOD) this.cut(peer);
      return;
    }
    connection.budget -= 1;

    const message = parseGuestMessage(raw);
    if (!message) {
      if (++connection.strikes > MAX_STRIKES) this.cut(peer);
      return;
    }
    connection.lastSeen = now;
    if (message.type === 'ping') return this.send(peer, { type: 'pong' });
    if (message.type === 'hello') return this.hello(connection, message);
    const guest = connection.player === null ? undefined : this.guestAt(connection.player);
    if (!guest || guest.peer !== peer) return;
    switch (message.type) {
      case 'seat':
        return this.moveGuest(connection, guest, message.player);
      case 'action':
        return this.action(connection, guest, message);
      case 'startCall':
        return this.session?.startCallFor(guest.player);
      case 'cancelCall':
        return this.session?.cancelCallFor(guest.player);
      case 'resync':
        // Too soon after the last one: the guest asks again if it is still waiting.
        if (now - connection.resyncAt < RESYNC_GAP_MS) return;
        connection.resyncAt = now;
        connection.needsFull = true;
        if (this.session) this.resend(guest);
        else this.send(peer, { type: 'lobby', lobby: this.lobby });
        return;
      case 'leave':
        return this.leave(guest);
    }
  }

  private hello(connection: Connection, message: Extract<GuestMessage, { type: 'hello' }>): void {
    const { peer } = connection;
    if (connection.player !== null) return;
    if (message.protocol !== PROTOCOL_VERSION) return this.reject(peer, 'version');
    if (this.removed.has(message.token)) return this.reject(peer, 'removed');
    const returning = this.guests.find((g) => g.token === message.token);
    if (returning) return this.rejoin(connection, returning);
    if (this.session) return this.reject(peer, 'started');
    const player = PLAYER_INDEXES.find((p) => this.isOpen(p));
    if (player === undefined) return this.reject(peer, 'full');
    this.guests.push({
      token: message.token,
      name: this.uniqueName(message.name),
      player,
      peer,
      controller: null,
      covered: false,
      coverTimer: null,
      lastUpdate: null,
      owed: null,
      owedSince: this.clock.now(),
      unfinished: null,
    });
    connection.player = player;
    this.send(peer, { type: 'welcome', protocol: PROTOCOL_VERSION, player });
    this.changed();
  }

  private rejoin(connection: Connection, guest: Guest): void {
    const previous = guest.peer;
    if (previous !== null && previous !== connection.peer) this.reject(previous, 'replaced');
    this.clearCover(guest);
    guest.peer = connection.peer;
    connection.player = guest.player;
    this.send(connection.peer, { type: 'welcome', protocol: PROTOCOL_VERSION, player: guest.player });
    this.changed();
    const session = this.session;
    if (!session) return;
    this.awayChanged();
    if (guest.covered) {
      guest.covered = false;
      session.setConnected(guest.player, true);
      // Publishes, which sends the guest a full update.
      session.setController(guest.player, (guest.controller = this.controllerFor(guest)));
    } else {
      this.resend(guest);
    }
  }

  private moveGuest(connection: Connection, guest: Guest, player: PlayerIndex): void {
    if (this.session || !this.isOpen(player)) return;
    guest.player = connection.player = player;
    this.send(connection.peer, { type: 'welcome', protocol: PROTOCOL_VERSION, player });
    this.changed();
  }

  private action(connection: Connection, guest: Guest, message: Extract<GuestMessage, { type: 'action' }>): void {
    const { requestId, action } = message;
    // Old or repeated ids are replays.
    if (requestId <= connection.lastRequestId) return;
    connection.lastRequestId = requestId;
    // Online tables draw automatically, so a tap on the wall that arrives around then is fine and does nothing.
    if (action.type === 'draw' && this.session) {
      return this.send(connection.peer, { type: 'actionResult', requestId, result: { ok: true } });
    }
    const paused = this.session?.getSnapshot().paused;
    if (!guest.controller || paused) {
      const text = paused ? 'The host has paused the game.' : 'The game has not started.';
      return this.send(connection.peer, { type: 'actionResult', requestId, result: { ok: false, message: text } });
    }
    guest.controller.submit(requestId, action);
  }

  /** They chose to leave. In a game the chair is kept for them, but a bot plays it straight away. */
  private leave(guest: Guest): void {
    const peer = guest.peer;
    if (peer !== null) {
      this.connections.delete(peer);
      this.transport.disconnect(peer);
    }
    guest.peer = null;
    if (!this.session) {
      this.forget(guest);
      this.changed();
      return;
    }
    this.cover(guest);
    this.awayChanged();
  }

  // ───────────────────────────── Updates

  private controllerFor(guest: Guest): GuestController {
    return createGuestController({
      update: (update) => {
        guest.lastUpdate = update;
        this.sendUpdate(guest, update);
      },
      result: (requestId, result) => {
        // They are back: what is left of a turn is theirs again.
        if (result.ok) guest.unfinished = null;
        if (guest.peer !== null) this.send(guest.peer, { type: 'actionResult', requestId, result });
      },
    });
  }

  private sendUpdate(guest: Guest, update: TableUpdate): void {
    const connection = guest.peer === null ? undefined : this.connections.get(guest.peer);
    if (!connection) return;
    const full = connection.needsFull;
    connection.needsFull = false;
    const { card, ...rest } = this.decorate(update.snapshot);
    const snapshot = (full ? { ...rest, card } : rest) as TableSnapshot;
    this.send(connection.peer, {
      type: 'update',
      seq: ++connection.seq,
      full,
      update: { ...update, snapshot },
      timerRemainingMs: snapshot.timer ? Math.max(0, snapshot.timer.endsAt - this.clock.now()) : null,
    });
  }

  /** The latest state again, with nothing to animate. */
  private resend(guest: Guest): void {
    if (guest.lastUpdate) this.sendUpdate(guest, { ...guest.lastUpdate, recap: false, events: [] });
  }

  private awayChanged(): void {
    this.awayVersion += 1;
    for (const listener of [...this.awayListeners]) listener();
    // Guests who did not just (re)connect need to see it too.
    for (const guest of this.guests) {
      const connection = guest.peer === null ? undefined : this.connections.get(guest.peer);
      if (connection && !connection.needsFull && !guest.covered) this.resend(guest);
    }
    this.changed();
  }

  // ───────────────────────────── Dropped players

  private startCover(guest: Guest): void {
    this.clearCover(guest);
    if (guest.covered) return;
    guest.coverTimer = this.clock.setTimeout(() => {
      guest.coverTimer = null;
      if (this.session) return this.cover(guest);
      this.forget(guest);
      this.changed();
    }, this.session ? this.coverAfterMs : this.lobbyHoldMs);
  }

  private clearCover(guest: Guest): void {
    if (guest.coverTimer !== null) this.clock.clearTimeout(guest.coverTimer);
    guest.coverTimer = null;
  }

  private cover(guest: Guest): void {
    const { session, options } = this;
    if (!session || !options || guest.covered) return;
    this.clearCover(guest);
    guest.covered = true;
    guest.controller = null;
    const rng = createRng(`${this.seed}:cover:${guest.player}:${session.getSnapshot().table.eventCount}`);
    session.setController(
      guest.player,
      createBotController({
        card: options.card,
        difficulty: this.difficulty,
        rng: () => rng,
        temper: () => `${this.seed}:cover:${guest.player}:${session.getSnapshot().gameNumber}`,
        clock: this.clock,
        delayMs: session.delayFor,
      }),
    );
    session.setConnected(guest.player, false);
  }

  // ───────────────────────────── Players who are there but do nothing

  /**
   * Connected, so nobody covers the chair, yet the game waits for them: after a while a bot makes this one move. It
   * answers the session's open request, as the guest would, and all in one go: a drop, a cover or the guest's own move
   * comes entirely before it or after it. Only a move ends the wait. Refused actions, pressing Call and coming back
   * after a drop do not, or a guest could stall the table for ever.
   */
  private checkIdle(guest: Guest, now: number, slept: boolean): void {
    const { session, options } = this;
    if (!session || !options) return;
    if (session.getSnapshot().paused) {
      guest.owed = null;
      return;
    }
    // While a bot covers the chair nothing is owed, but the wait is kept: leaving and coming back buys no time.
    const owed = guest.controller?.owes();
    if (!owed) return;
    const { phase } = owed;
    const { unfinished } = guest;
    const sameTurn =
      phase.type === 'turn' && (unfinished === 'exchange' || (unfinished === 'call' && phase.after === 'call'));
    const move = moveKey(session.getSnapshot());
    if (move !== guest.owed || slept) {
      guest.owed = move;
      guest.owedSince = now;
      if (!sameTurn) guest.unfinished = null;
    }
    if (guest.peer === null || (!sameTurn && now - guest.owedSince < IDLE_MOVE_MS)) return;

    const action = this.botMove(owed, options.card, guest.player);
    guest.unfinished =
      action.type === 'exchangeJoker' || action.type === 'exchangeBlank'
        ? 'exchange'
        : action.type === 'claim' && action.claim.type === 'expose'
          ? 'call'
          : null;
    guest.controller!.playFor(action);
    if (sameTurn) return;
    for (const other of this.guests) if (other.peer !== null) this.send(other.peer, { type: 'playedFor', player: guest.player });
    for (const listener of [...this.playedForListeners]) listener(guest.player);
  }

  private botMove(view: SeatView, card: Card, player: PlayerIndex): SeatAction {
    try {
      const rng = createRng(`${this.seed}:idle:${player}:${this.session!.getSnapshot().table.eventCount}`);
      return chooseBotAction({ view, card, difficulty: 'intermediate', rng });
    } catch (error) {
      console.error(error);
      return fallbackAction(view);
    }
  }

  // ───────────────────────────── Bookkeeping

  private guestAt(player: PlayerIndex): Guest | undefined {
    return this.guests.find((g) => g.player === player);
  }

  private isOpen(player: PlayerIndex): boolean {
    return player !== this.hostPlayer && !this.guestAt(player);
  }

  private forget(guest: Guest): void {
    this.clearCover(guest);
    this.guests = this.guests.filter((g) => g !== guest);
  }

  private uniqueName(wanted: string): string {
    const base = wanted || 'Guest';
    const taken = [this.hostName, ...this.guests.map((g) => g.name), ...BOT_NAMES];
    let name = base;
    for (let n = 2; taken.includes(name); n++) name = `${[...base].slice(0, NAME_LIMIT - 3).join('')} ${n}`;
    return name;
  }

  private buildLobby(): void {
    const players = PLAYER_INDEXES.map((index): LobbyPlayer => {
      if (index === this.hostPlayer) return { index, name: this.hostName, kind: 'human', connected: true };
      const guest = this.guestAt(index);
      if (guest) return { index, name: guest.name, kind: 'remote', connected: guest.peer !== null };
      return { index, name: '', kind: 'open', connected: false };
    });
    this.lobby = {
      roomCode: this.setup.roomCode,
      players,
      botDifficulty: this.difficulty,
      cardName: this.cardName,
      started: this.session !== null,
    };
  }

  private changed(): void {
    this.buildLobby();
    for (const connection of this.connections.values()) {
      if (connection.player !== null) this.send(connection.peer, { type: 'lobby', lobby: this.lobby });
    }
    for (const listener of [...this.listeners]) listener();
  }
}
