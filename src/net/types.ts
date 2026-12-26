/**
 * MULTIPLAYER CONTRACTS.  Owner: Multiplayer team (stretch; may refine this file freely).
 *
 * Host-authoritative star topology. The host runs a GameSession with a RemoteController per guest; each guest runs a
 * TableClient that turns messages into snapshots. Everything goes through Transport, so PeerJS can be swapped out and
 * tests can use an in-memory pair. All incoming messages are untrusted: check the shape, and make sure action.seat
 * belongs to the sending peer before it reaches the session.
 */
import type { SeatAction } from '../engine/types';
import type { PlayerIndex, SubmitResult, TableUpdate } from '../session/types';

export const PROTOCOL_VERSION = 1;
export type PeerId = string;

export interface Transport {
  readonly role: 'host' | 'guest';
  /** Guests can only address the host; `to` is ignored for them. */
  send(message: NetMessage, to?: PeerId): void;
  onMessage(listener: (message: unknown, from: PeerId) => void): () => void;
  onPeer(listener: (event: { type: 'joined' | 'left'; peer: PeerId }) => void): () => void;
  close(): void;
}

export interface LobbyState {
  roomCode: string;
  players: { index: PlayerIndex; name: string; kind: 'human' | 'bot' | 'remote' | 'open'; connected: boolean }[];
}

export type GuestMessage =
  /** `token` identifies a returning player so they get their chair back. */
  | { type: 'hello'; protocol: number; name: string; token: string }
  | { type: 'action'; requestId: number; action: SeatAction }
  | { type: 'holdTimer' }
  | { type: 'leave' };

export type HostMessage =
  | { type: 'welcome'; protocol: number; player: PlayerIndex }
  | { type: 'rejected'; reason: 'full' | 'version' | 'started' }
  | { type: 'lobby'; lobby: LobbyState }
  /**
   * `snapshot.card` is included in the first update after joining and whenever the card changes.
   * snapshot.timer.endsAt is host time: send the time remaining so guests can apply their own clock.
   */
  | { type: 'update'; update: TableUpdate; timerRemainingMs: number | null }
  | { type: 'actionResult'; requestId: number; result: SubmitResult }
  | { type: 'closed' };

export type NetMessage = GuestMessage | HostMessage;
