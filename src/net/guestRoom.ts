/**
 * The guest's side of a room: connect, stay connected (heartbeat, rejoin), and feed a remote TableClient.
 * It holds no game state beyond what the host sends for this player's chair.
 */
import type { SeatAction } from '../engine/types';
import { createRemoteClient } from '../session';
import type { RemoteTableClient } from '../session';
import type { PlayerIndex, SessionDeps, SubmitResult, TableUpdate } from '../session/types';
import { PING_MS, REJOIN_FOR_MS, SILENCE_MS, parseHostMessage } from './protocol';
import { PROTOCOL_VERSION } from './types';
import type { GuestMessage, HostMessage, LobbyState, Network, RejectReason, Transport } from './types';

type Clock = NonNullable<SessionDeps['clock']>;

const TICK_MS = 1_000;
/** How long the host has to answer after this device wakes up. */
const WAKE_GRACE_MS = 4_000;
const REPLY_MS = 8_000;
/** Ask again for a full update if it has not come. */
const RESYNC_RETRY_MS = 3_000;
/** A device that wakes up gets at least this long to find the host again. */
const WAKE_REJOIN_MS = 20_000;
const RETRY_MS = [500, 1_500, 3_000, 5_000, 8_000];

export type EndReason = RejectReason | 'host-closed' | 'host-lost' | 'left';

export interface GuestState {
  phase: 'connecting' | 'lobby' | 'playing' | 'reconnecting' | 'ended';
  /** This guest's chair; null until the host has said. */
  player: PlayerIndex | null;
  lobby: LobbyState | null;
  endReason: EndReason | null;
}

export interface GuestRoomOptions {
  roomCode: string;
  name: string;
  token: string;
  clock?: Clock;
  rejoinForMs?: number;
}

export class GuestRoom {
  private readonly clock: Clock;
  private readonly rejoinForMs: number;
  private transport: Transport | null = null;
  private unlisten: (() => void)[] = [];
  private state: GuestState = { phase: 'connecting', player: null, lobby: null, endReason: null };
  private readonly listeners = new Set<() => void>();
  private readonly playedForListeners = new Set<(player: PlayerIndex) => void>();
  private remote: RemoteTableClient | null = null;
  /** Sequence number of the last update applied; null = waiting for a full one. */
  private seq: number | null = null;
  /** When a full update was last asked for because one was missed; null = not waiting. */
  private resyncAt: number | null = null;
  private requestId = 0;
  private readonly pending = new Map<number, (result: SubmitResult) => void>();
  private lastHeard = 0;
  private lastPing = 0;
  private lastTick = 0;
  private tickTimer: unknown = null;
  private retryTimer: unknown = null;
  private attempts = 0;
  /** Set while reconnecting. */
  private giveUpAt: number | null = null;

  constructor(
    private readonly network: Network,
    private readonly options: GuestRoomOptions,
  ) {
    this.clock = options.clock ?? {
      now: () => Date.now(),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    };
    this.rejoinForMs = options.rejoinForMs ?? REJOIN_FOR_MS;
  }

  readonly getState = (): GuestState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** A bot made one move for a connected guest, perhaps this one, who took too long. */
  readonly onPlayedFor = (listener: (player: PlayerIndex) => void): (() => void) => {
    this.playedForListeners.add(listener);
    return () => void this.playedForListeners.delete(listener);
  };

  /** The table, once the game has started. */
  get client(): RemoteTableClient | null {
    return this.remote;
  }

  /** First connection. Rejects with a NetError; a refusal by the host shows up in the state instead. */
  async connect(): Promise<void> {
    const transport = await this.network.join(this.options.roomCode);
    if (this.ended()) return transport.close();
    this.attach(transport);
    this.tick();
  }

  chooseSeat(player: PlayerIndex): void {
    this.send({ type: 'seat', player });
  }

  /** The page is visible again: check the link now rather than waiting. */
  wake(): void {
    if (this.ended()) return;
    if (this.state.phase === 'reconnecting') {
      // Time spent asleep must not count against the rejoin deadline.
      if (this.giveUpAt !== null) this.giveUpAt = Math.max(this.giveUpAt, this.clock.now() + WAKE_REJOIN_MS);
      this.lastTick = this.clock.now();
      if (this.retryTimer !== null) {
        this.clock.clearTimeout(this.retryTimer);
        this.retryTimer = null;
        this.attempts = 0;
        void this.retry();
      }
      return;
    }
    const now = this.clock.now();
    this.lastTick = now;
    this.lastHeard = Math.min(this.lastHeard, now - SILENCE_MS + WAKE_GRACE_MS);
    this.lastPing = now;
    this.send({ type: 'ping' });
    if (this.remote) this.send({ type: 'resync' });
  }

  /** Leave on purpose. */
  leave(): void {
    if (this.ended()) return;
    this.send({ type: 'leave' });
    this.end('left');
  }

  // ───────────────────────────── Connection

  private ended(): boolean {
    return this.state.phase === 'ended';
  }

  private attach(transport: Transport): void {
    this.transport = transport;
    this.seq = null;
    this.resyncAt = null;
    this.lastHeard = this.lastPing = this.lastTick = this.clock.now();
    this.unlisten = [
      transport.onMessage((raw) => this.receive(raw)),
      transport.onPeer(({ type }) => {
        if (type === 'left') this.lost();
      }),
    ];
    this.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: this.options.name, token: this.options.token });
  }

  private detach(): void {
    for (const stop of this.unlisten) stop();
    this.unlisten = [];
    this.transport?.close();
    this.transport = null;
    for (const resolve of this.pending.values()) resolve({ ok: false, message: 'The connection dropped.' });
    this.pending.clear();
  }

  private lost(): void {
    if (this.ended() || !this.transport) return;
    this.detach();
    // Never got in: there is no chair to go back to.
    if (this.state.player === null) return this.end('host-lost');
    if (this.giveUpAt === null) {
      this.giveUpAt = this.clock.now() + this.rejoinForMs;
      this.attempts = 0;
    }
    this.update({ phase: 'reconnecting' });
    this.scheduleRetry();
  }

  private scheduleRetry(): void {
    if (this.ended() || this.retryTimer !== null) return;
    const delay = RETRY_MS[Math.min(this.attempts, RETRY_MS.length - 1)];
    this.attempts += 1;
    this.retryTimer = this.clock.setTimeout(() => {
      this.retryTimer = null;
      void this.retry();
    }, delay);
  }

  private async retry(): Promise<void> {
    if (this.ended() || this.transport) return;
    // This timer may be the first thing to run after a long sleep.
    if (this.slept()) this.wake();
    if (this.giveUpAt !== null && this.clock.now() > this.giveUpAt) return this.end('host-lost');
    let transport: Transport;
    try {
      transport = await this.network.join(this.options.roomCode);
    } catch {
      return this.scheduleRetry();
    }
    if (this.ended() || this.transport) return transport.close();
    this.attach(transport);
  }

  /** The ticks stopped for a while: the device was locked or the tab frozen. */
  private slept(): boolean {
    return this.clock.now() - this.lastTick > TICK_MS * 4;
  }

  private tick(): void {
    if (this.ended()) return;
    const now = this.clock.now();
    const slept = this.slept();
    this.lastTick = now;
    if (slept) {
      this.wake();
    } else if (this.giveUpAt !== null && now > this.giveUpAt) {
      return this.end('host-lost');
    } else if (this.transport) {
      if (now - this.lastHeard > SILENCE_MS) {
        this.lost();
      } else if (now - this.lastPing >= PING_MS) {
        this.lastPing = now;
        this.send({ type: 'ping' });
      }
      if (this.resyncAt !== null && now - this.resyncAt > RESYNC_RETRY_MS) this.askResync();
    }
    this.tickTimer = this.clock.setTimeout(() => this.tick(), TICK_MS);
  }

  private end(reason: EndReason): void {
    if (this.ended()) return;
    this.clock.clearTimeout(this.tickTimer);
    if (this.retryTimer !== null) this.clock.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.state = { ...this.state, phase: 'ended', endReason: reason };
    this.detach();
    for (const listener of [...this.listeners]) listener();
  }

  // ───────────────────────────── Messages

  private askResync(): void {
    this.resyncAt = this.clock.now();
    this.send({ type: 'resync' });
  }

  private send(message: GuestMessage): void {
    this.transport?.send(message);
  }

  private update(patch: Partial<GuestState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  private receive(raw: unknown): void {
    if (this.ended()) return;
    const message = parseHostMessage(raw);
    if (!message) return;
    this.lastHeard = this.clock.now();
    switch (message.type) {
      case 'welcome':
        if (message.protocol !== PROTOCOL_VERSION) return this.end('version');
        this.giveUpAt = null;
        return this.update({ player: message.player, phase: this.remote ? 'playing' : 'lobby' });
      case 'rejected':
        return this.end(message.reason);
      case 'closed':
        return this.end('host-closed');
      case 'lobby':
        return this.update({ lobby: message.lobby });
      case 'update':
        return this.applyUpdate(message);
      case 'playedFor':
        for (const listener of [...this.playedForListeners]) listener(message.player);
        return;
      case 'actionResult': {
        const resolve = this.pending.get(message.requestId);
        this.pending.delete(message.requestId);
        return resolve?.(message.result);
      }
    }
  }

  private applyUpdate(message: Extract<HostMessage, { type: 'update' }>): void {
    const inOrder = message.full || (this.seq !== null && message.seq === this.seq + 1);
    if (!inOrder || (!this.remote && !message.update.snapshot.card)) {
      // Something was missed: ask once for the whole picture.
      this.seq = null;
      if (this.resyncAt === null) this.askResync();
      return;
    }
    this.seq = message.seq;
    this.resyncAt = null;
    const update: TableUpdate = message.update;
    if (this.remote) this.remote.receive(update, message.timerRemainingMs);
    else this.remote = this.createClient(update, message.timerRemainingMs);
    if (this.state.phase !== 'playing') this.update({ phase: 'playing' });
  }

  private createClient(first: TableUpdate, remaining: number | null): RemoteTableClient {
    return createRemoteClient(
      {
        send: (action) => this.submit(action),
        startCall: () => this.send({ type: 'startCall' }),
        cancelCall: () => this.send({ type: 'cancelCall' }),
        leave: () => this.leave(),
        now: () => this.clock.now(),
      },
      first,
      remaining,
    );
  }

  private submit(action: SeatAction): Promise<SubmitResult> {
    if (this.state.phase !== 'playing' || !this.transport) {
      const message = this.ended() ? 'The game is over.' : 'Reconnecting to the host…';
      return Promise.resolve({ ok: false, message });
    }
    const requestId = ++this.requestId;
    return new Promise((resolve) => {
      const timeout = this.clock.setTimeout(() => {
        this.pending.delete(requestId);
        resolve({ ok: false, message: 'The host did not answer.' });
      }, REPLY_MS);
      this.pending.set(requestId, (result) => {
        this.clock.clearTimeout(timeout);
        resolve(result);
      });
      this.send({ type: 'action', requestId, action });
    });
  }
}
