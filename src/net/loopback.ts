/**
 * An in-memory Network for tests (and local experiments). Messages are copied through JSON and delivered
 * asynchronously, in order, like a real data channel.
 */
import { NetError } from './types';
import type { NetMessage, Network, PeerId, Transport } from './types';

type MessageListener = (message: unknown, from: PeerId) => void;
type PeerListener = (event: { type: 'joined' | 'left'; peer: PeerId }) => void;

class Endpoint implements Transport {
  readonly messages = new Set<MessageListener>();
  readonly peers = new Set<PeerListener>();
  closed = false;

  constructor(
    readonly role: 'host' | 'guest',
    private readonly sendImpl: (message: NetMessage, to?: PeerId) => void,
    readonly disconnect: (peer: PeerId) => void,
    private readonly closeImpl: () => void,
  ) {}

  send(message: NetMessage, to?: PeerId): void {
    if (!this.closed) this.sendImpl(message, to);
  }
  onMessage(listener: MessageListener): () => void {
    this.messages.add(listener);
    return () => void this.messages.delete(listener);
  }
  onPeer(listener: PeerListener): () => void {
    this.peers.add(listener);
    return () => void this.peers.delete(listener);
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.closeImpl();
  }
  deliver(data: string, from: PeerId): void {
    if (this.closed) return;
    for (const listener of [...this.messages]) listener(JSON.parse(data), from);
  }
  emit(type: 'joined' | 'left', peer: PeerId): void {
    if (this.closed) return;
    for (const listener of [...this.peers]) listener({ type, peer });
  }
}

export const HOST_PEER: PeerId = 'host';

interface Room {
  host: Endpoint;
  guests: Map<PeerId, Endpoint>;
}

export class LoopbackNetwork implements Network {
  private readonly rooms = new Map<string, Room>();
  /** Peers whose traffic silently vanishes both ways, like a locked phone. */
  private readonly muted = new Set<PeerId>();
  private counter = 0;
  /** Every delivered message, as JSON, by recipient. For privacy assertions. */
  readonly traffic: { to: PeerId; data: string }[] = [];
  /** Return true to lose a message. */
  drop: (message: NetMessage, to: PeerId) => boolean = () => false;
  /** Make join() and host() fail. */
  failWith: NetError | null = null;

  /** Peer ids in the order they joined. */
  readonly joined: PeerId[] = [];

  host = (code: string): Promise<Transport> => {
    if (this.failWith) return Promise.reject(this.failWith);
    if (this.rooms.has(code)) return Promise.reject(new NetError('code-taken', 'That code is in use.'));
    const guests = new Map<PeerId, Endpoint>();
    const host: Endpoint = new Endpoint(
      'host',
      (message, to) => {
        for (const [peer, guest] of guests) if (to === undefined || to === peer) this.post(guest, message, HOST_PEER, peer);
      },
      (peer) => {
        const guest = guests.get(peer);
        if (!guest) return;
        guests.delete(peer);
        queueMicrotask(() => guest.emit('left', HOST_PEER));
      },
      () => {
        this.rooms.delete(code);
        for (const guest of guests.values()) queueMicrotask(() => guest.emit('left', HOST_PEER));
        guests.clear();
      },
    );
    this.rooms.set(code, { host, guests });
    return Promise.resolve(host);
  };

  join = (code: string): Promise<Transport> => {
    if (this.failWith) return Promise.reject(this.failWith);
    const room = this.rooms.get(code);
    if (!room) return Promise.reject(new NetError('no-room', 'No room has that code.'));
    const id = `peer-${++this.counter}`;
    const guest: Endpoint = new Endpoint(
      'guest',
      (message) => {
        if (room.guests.get(id) === guest) this.post(room.host, message, id, HOST_PEER, id);
      },
      () => {},
      () => {
        if (room.guests.delete(id) && !this.muted.has(id)) queueMicrotask(() => room.host.emit('left', id));
      },
    );
    room.guests.set(id, guest);
    this.joined.push(id);
    queueMicrotask(() => room.host.emit('joined', id));
    return Promise.resolve(guest);
  };

  /** From now on nothing passes to or from this guest, and neither side is told. */
  mute(peer: PeerId): void {
    this.muted.add(peer);
  }

  private post(target: Endpoint, message: NetMessage, from: PeerId, to: PeerId, sender?: PeerId): void {
    if (this.muted.has(to) || (sender && this.muted.has(sender)) || this.drop(message, to)) return;
    const data = JSON.stringify(message);
    queueMicrotask(() => {
      this.traffic.push({ to, data });
      target.deliver(data, from);
    });
  }
}
