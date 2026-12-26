/** A TableClient that shows one snapshot and plays along just enough for the gallery. Dev and tests only. */
import type { GameEvent, SeatAction } from '../../engine/types';
import type { TableClient, TableSnapshot, TableUpdate } from '../../session/types';

export interface MockClient extends TableClient {
  /** Everything submitted so far. */
  readonly submitted: SeatAction[];
  /** Replace the snapshot and tell the listeners what happened. */
  push(snapshot: TableSnapshot, events?: GameEvent[], recap?: boolean): void;
}

/** `respond` may return the snapshot that follows an action; by default nothing changes. */
export function createMockClient(
  initial: TableSnapshot,
  respond?: (action: SeatAction, snapshot: TableSnapshot) => { snapshot: TableSnapshot; events: GameEvent[] } | null,
): MockClient {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  const updates = new Set<(update: TableUpdate) => void>();
  const submitted: SeatAction[] = [];
  const push: MockClient['push'] = (next, events = [], recap = false) => {
    snapshot = next;
    for (const listener of [...updates]) listener({ seat: next.view?.seat ?? null, recap, events, snapshot: next });
    for (const listener of [...listeners]) listener();
  };
  const add = <T>(set: Set<T>, item: T) => {
    set.add(item);
    return () => void set.delete(item);
  };
  return {
    submitted,
    push,
    getSnapshot: () => snapshot,
    subscribe: (listener) => add(listeners, listener),
    onUpdate: (listener) => add(updates, listener),
    submit: (action) => {
      submitted.push(action);
      const next = respond?.(action, snapshot);
      if (next) push(next.snapshot, next.events);
      return Promise.resolve(next === null ? { ok: false, message: 'The gallery cannot play this move' } : { ok: true });
    },
    confirmHandoff: () => undefined,
    requestClaim: () => undefined,
    closeClaims: () => undefined,
    hideRack: () => undefined,
    holdTimer: () => {
      if (snapshot.timer) push({ ...snapshot, timer: null });
    },
    setPaused: (paused) => push({ ...snapshot, paused }),
    setSpeed: (speed) => push({ ...snapshot, speed }),
    nextGame: () => undefined,
    dispose: () => {
      listeners.clear();
      updates.clear();
    },
  };
}
