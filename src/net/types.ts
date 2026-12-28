/**
 * MULTIPLAYER CONTRACTS.  Owner: Multiplayer team (stretch; may refine this file freely).
 *
 * Host-authoritative star topology. The host runs a GameSession with a RemoteController per guest; each guest runs a
 * TableClient that turns messages into snapshots. Everything goes through Transport, so PeerJS can be swapped out and
 * tests can use an in-memory pair. All incoming messages are untrusted: check the shape (protocol.ts), and make sure
 * action.seat belongs to the sending peer before it reaches the session.
 */
import type { BotDifficulty } from '../bots/types';
import type { SeatAction } from '../engine/types';
import type { PlayerIndex, SubmitResult, TableUpdate } from '../session/types';

/** Bump on any incompatible change; host and guest must match. */
export const PROTOCOL_VERSION = 2;
export type PeerId = string;

export interface Transport {
  readonly role: 'host' | 'guest';
  /** Guests can only address the host; `to` is ignored for them. A host without `to` sends to every guest. */
  send(message: NetMessage, to?: PeerId): void;
  onMessage(listener: (message: unknown, from: PeerId) => void): () => void;
  /** For a guest, `left` means the link to the host is gone. */
  onPeer(listener: (event: { type: 'joined' | 'left'; peer: PeerId }) => void): () => void;
  /** Host: cut one guest off, after what was already sent to it has gone. No `left` event follows. */
  disconnect(peer: PeerId): void;
  /** Host: false = the matchmaking service is unreachable, so nobody new can join. */
  onStatus?(listener: (online: boolean) => void): () => void;
  close(): void;
}

/** Makes transports. PeerJS in the app, an in-memory one in tests. Both reject with a NetError. */
export interface Network {
  host(roomCode: string): Promise<Transport>;
  join(roomCode: string): Promise<Transport>;
}

export type NetErrorCode =
  /** host(): somebody is already using this code. */
  | 'code-taken'
  /** join(): no room with this code. */
  | 'no-room'
  /** The matchmaking service cannot be reached. */
  | 'signalling'
  /** Matchmaking worked, but the two devices could not connect directly (would need a TURN relay). */
  | 'blocked'
  /** This browser has no WebRTC. */
  | 'unsupported';

export class NetError extends Error {
  constructor(
    readonly code: NetErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'NetError';
  }
}

export interface LobbyPlayer {
  index: PlayerIndex;
  name: string;
  /** 'human' is the host, 'remote' a guest. 'open' chairs get bots when the game starts. */
  kind: 'human' | 'bot' | 'remote' | 'open';
  connected: boolean;
}

export interface LobbyState {
  roomCode: string;
  players: LobbyPlayer[];
  botDifficulty: BotDifficulty;
  cardName: string;
  /** The host has pressed Start. */
  started: boolean;
}

export type RejectReason =
  | 'full'
  | 'version'
  | 'started'
  /** The host removed this player. */
  | 'removed'
  /** The same player connected again from elsewhere; this connection is retired. */
  | 'replaced';

export type GuestMessage =
  /** `token` identifies a returning player so they get their chair back. */
  | { type: 'hello'; protocol: number; name: string; token: string }
  /** Lobby only: move to an open chair. */
  | { type: 'seat'; player: PlayerIndex }
  /** `requestId` must increase with every action on a connection. */
  | { type: 'action'; requestId: number; action: SeatAction }
  /** Pressed Call on the waiting discard; "never mind". */
  | { type: 'startCall' }
  | { type: 'cancelCall' }
  /** An update was missed; send a full one. */
  | { type: 'resync' }
  | { type: 'ping' }
  | { type: 'leave' };

export type HostMessage =
  | { type: 'welcome'; protocol: number; player: PlayerIndex }
  | { type: 'rejected'; reason: RejectReason }
  | { type: 'lobby'; lobby: LobbyState }
  /**
   * `seq` rises by one per update on a connection. A `full` update (first one, rejoin, resync) carries the card and
   * may restart anywhere; later ones leave `snapshot.card` out.
   * snapshot.timer.endsAt is host time: `timerRemainingMs` lets guests apply their own clock.
   */
  | { type: 'update'; seq: number; full: boolean; update: TableUpdate; timerRemainingMs: number | null }
  | { type: 'actionResult'; requestId: number; result: SubmitResult }
  /** A bot made one move for a connected player who took too long. */
  | { type: 'playedFor'; player: PlayerIndex }
  | { type: 'pong' }
  /** The host closed the room. */
  | { type: 'closed' };

export type NetMessage = GuestMessage | HostMessage;
