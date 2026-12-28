/**
 * The TableClient of a guest's device. It holds no game state: it shows the redacted snapshots the host sends
 * and sends actions back. src/net owns the transport and feeds it.
 */
import type { SeatAction } from '../engine/types';
import { TableEmitter } from './emitter';
import type { SubmitResult, TableClient, TableSnapshot, TableUpdate } from './types';

/** How a remote client reaches its host. */
export interface RemoteLink {
  send(action: SeatAction): Promise<SubmitResult>;
  startCall(): void;
  cancelCall(): void;
  /** The guest left the table. */
  leave?(): void;
  /** Default Date.now. */
  now?(): number;
}

export interface RemoteTableClient extends TableClient {
  /**
   * A HostMessage 'update'. `timerRemainingMs` replaces the host-clock `snapshot.timer.endsAt`.
   * `snapshot.card` may be left out after the first update.
   */
  receive(update: TableUpdate, timerRemainingMs: number | null): void;
}

/** Create it from the first update the host sends. */
export function createRemoteClient(
  link: RemoteLink,
  first: TableUpdate,
  timerRemainingMs: number | null = null,
): RemoteTableClient {
  const emitter = new TableEmitter();
  const now = () => link.now?.() ?? Date.now();
  let disposed = false;

  const localise = (incoming: TableSnapshot, remaining: number | null, previous?: TableSnapshot): TableSnapshot => ({
    ...incoming,
    card: incoming.card ?? previous?.card,
    timer:
      incoming.timer && remaining !== null
        ? { durationMs: incoming.timer.durationMs, endsAt: now() + remaining }
        : null,
    canStartNextGame: false,
  });
  let snapshot = localise(first.snapshot, timerRemainingMs);

  // These are the host's to decide, or only exist in pass-and-play.
  const nothing = () => {};

  return {
    getSnapshot: () => snapshot,
    subscribe: emitter.subscribe,
    onUpdate: emitter.onUpdate,
    submit: (action) =>
      disposed ? Promise.resolve({ ok: false, message: 'You have left the table.' }) : link.send(action),
    confirmHandoff: nothing,
    requestClaim: nothing,
    closeClaims: nothing,
    hideRack: nothing,
    // Shown at once; the host's next update has the last word.
    startCall: () => {
      const wait = snapshot.callWait;
      if (disposed || !wait || wait.choosing || wait.spent) return;
      link.startCall();
      snapshot = { ...snapshot, callWait: { ...wait, choosing: true, held: true }, timer: null };
      emitter.emit(null);
    },
    cancelCall: () => {
      const wait = snapshot.callWait;
      if (disposed || !wait?.choosing) return;
      link.cancelCall();
      snapshot = { ...snapshot, callWait: { ...wait, choosing: false }, timer: null };
      emitter.emit(null);
    },
    setPaused: nothing,
    setCallTimer: nothing,
    nextGame: nothing,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      emitter.clear();
      link.leave?.();
    },
    receive: (update, remaining) => {
      if (disposed) return;
      snapshot = localise(update.snapshot, remaining, snapshot);
      emitter.emit(update.events.length || update.recap ? { ...update, snapshot } : null);
    },
  };
}
