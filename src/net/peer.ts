/**
 * The real Network: WebRTC data channels via PeerJS, with the free public PeerJS service for matchmaking.
 * PeerJS is loaded only when a room is created or joined.
 */
import type { DataConnection, Peer } from 'peerjs';
import { NetError } from './types';
import type { NetMessage, Network, PeerId, Transport } from './types';

/** Room codes share the public service with everyone else's apps, so they get a prefix. */
const ID_PREFIX = 'fourthseat-v1-';
const SIGNAL_MS = 12_000;
const CONNECT_MS = 15_000;
/** Time for queued messages to leave before a connection is destroyed. */
const FLUSH_MS = 400;
/** Longest message accepted: guests only send small ones. */
const MAX_FROM_GUEST = 8_000;
const MAX_FROM_HOST = 2_000_000;

const SIGNAL_MESSAGE =
  'Cannot reach the matchmaking service. Check your internet connection, or try again in a minute.';
const BLOCKED_MESSAGE =
  'The two devices could not connect directly. Some networks (office, school, some mobile carriers) block this and ' +
  'would need a relay server (TURN), which this app does not have. Try the same Wi-Fi, or switch to mobile data.';

async function loadPeer(): Promise<typeof Peer> {
  if (typeof RTCPeerConnection === 'undefined') {
    throw new NetError('unsupported', 'This browser does not support online play.');
  }
  try {
    return (await import('peerjs')).Peer;
  } catch {
    throw new NetError('signalling', 'Online play could not be loaded. Check your connection and try again.');
  }
}

/** PeerJS error types, as ours. */
function toNetError(type: string): NetError {
  switch (type) {
    case 'unavailable-id':
      return new NetError('code-taken', 'That room code is in use.');
    case 'peer-unavailable':
      return new NetError('no-room', 'No room has that code. Check it, and that the host still has the lobby open.');
    case 'browser-incompatible':
      return new NetError('unsupported', 'This browser does not support online play.');
    case 'webrtc':
    case 'negotiation-failed':
      return new NetError('blocked', BLOCKED_MESSAGE);
    default:
      return new NetError('signalling', SIGNAL_MESSAGE);
  }
}

function encode(message: NetMessage): string {
  return JSON.stringify(message);
}

function decode(data: unknown, limit: number): unknown {
  if (typeof data !== 'string' || data.length > limit) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

class Listeners {
  readonly messages = new Set<(message: unknown, from: PeerId) => void>();
  readonly peers = new Set<(event: { type: 'joined' | 'left'; peer: PeerId }) => void>();

  onMessage = (listener: (message: unknown, from: PeerId) => void) => {
    this.messages.add(listener);
    return () => void this.messages.delete(listener);
  };
  onPeer = (listener: (event: { type: 'joined' | 'left'; peer: PeerId }) => void) => {
    this.peers.add(listener);
    return () => void this.peers.delete(listener);
  };
  message(message: unknown, from: PeerId): void {
    for (const listener of [...this.messages]) listener(message, from);
  }
  peer(type: 'joined' | 'left', peer: PeerId): void {
    for (const listener of [...this.peers]) listener({ type, peer });
  }
}

/** Resolves once the matchmaking service has accepted us. */
function opened(peer: Peer): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new NetError('signalling', SIGNAL_MESSAGE)), SIGNAL_MS);
    const onOpen = () => done();
    const onError = (error: { type: string }) => done(toNetError(error.type));
    const done = (failure?: NetError) => {
      clearTimeout(timer);
      peer.off('open', onOpen);
      peer.off('error', onError);
      if (!failure) return resolve();
      peer.destroy();
      reject(failure);
    };
    peer.on('open', onOpen);
    peer.on('error', onError);
  });
}

async function host(roomCode: string): Promise<Transport> {
  const PeerClass = await loadPeer();
  const peer = new PeerClass(ID_PREFIX + roomCode);
  await opened(peer);
  const listeners = new Listeners();
  const status = new Set<(online: boolean) => void>();
  const links = new Map<PeerId, DataConnection>();
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | null = null;

  const report = (online: boolean) => {
    for (const listener of [...status]) listener(online);
  };
  // Losing matchmaking does not touch open game connections; it only stops people (re)joining, so keep trying.
  const reconnect = () => {
    if (retry !== null || closed) return;
    retry = setTimeout(() => {
      retry = null;
      if (closed || peer.destroyed || !peer.disconnected) return;
      peer.reconnect();
      reconnect();
    }, 3_000);
  };
  const onVisible = () => {
    if (!closed && !document.hidden && peer.disconnected && !peer.destroyed) peer.reconnect();
  };
  document.addEventListener('visibilitychange', onVisible);
  peer.on('open', () => report(true));
  peer.on('disconnected', () => {
    report(false);
    reconnect();
  });
  peer.on('error', (error) => console.warn('peer:', error.type));

  peer.on('connection', (link) => {
    const id = link.connectionId;
    const gone = () => {
      if (links.get(id) !== link) return;
      links.delete(id);
      listeners.peer('left', id);
    };
    link.on('open', () => {
      if (closed) return;
      links.set(id, link);
      listeners.peer('joined', id);
    });
    link.on('data', (data) => {
      if (links.get(id) === link) listeners.message(decode(data, MAX_FROM_GUEST), id);
    });
    link.on('close', gone);
    link.on('error', gone);
  });

  const drop = (link: DataConnection) => setTimeout(() => link.close(), FLUSH_MS);

  return {
    role: 'host',
    send: (message, to) => {
      const data = encode(message);
      for (const [id, link] of links) if ((to === undefined || to === id) && link.open) void link.send(data);
    },
    onMessage: listeners.onMessage,
    onPeer: listeners.onPeer,
    onStatus: (listener) => {
      status.add(listener);
      return () => void status.delete(listener);
    },
    disconnect: (id) => {
      const link = links.get(id);
      if (!link) return;
      links.delete(id);
      drop(link);
    },
    close: () => {
      if (closed) return;
      closed = true;
      if (retry !== null) clearTimeout(retry);
      document.removeEventListener('visibilitychange', onVisible);
      links.clear();
      setTimeout(() => peer.destroy(), FLUSH_MS);
    },
  };
}

async function join(roomCode: string): Promise<Transport> {
  const PeerClass = await loadPeer();
  const peer = new PeerClass();
  await opened(peer);
  const listeners = new Listeners();
  const link = peer.connect(ID_PREFIX + roomCode, { reliable: true });
  const hostId: PeerId = 'host';

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => done(new NetError('blocked', BLOCKED_MESSAGE)), CONNECT_MS);
    const onError = (error: { type: string }) => done(toNetError(error.type));
    const onOpen = () => done();
    const done = (failure?: NetError) => {
      clearTimeout(timer);
      peer.off('error', onError);
      link.off('error', onError);
      link.off('open', onOpen);
      if (!failure) return resolve();
      peer.destroy();
      reject(failure);
    };
    peer.on('error', onError);
    link.on('error', onError);
    link.on('open', onOpen);
  });

  let closed = false;
  const gone = () => {
    if (!closed) listeners.peer('left', hostId);
  };
  link.on('data', (data) => listeners.message(decode(data, MAX_FROM_HOST), hostId));
  link.on('close', gone);
  link.on('error', gone);
  peer.on('error', (error) => console.warn('peer:', error.type));

  return {
    role: 'guest',
    send: (message) => {
      if (!closed && link.open) void link.send(encode(message));
    },
    onMessage: listeners.onMessage,
    onPeer: listeners.onPeer,
    disconnect: () => {},
    close: () => {
      if (closed) return;
      closed = true;
      setTimeout(() => peer.destroy(), FLUSH_MS);
    },
  };
}

export const peerNetwork: Network = { host, join };
