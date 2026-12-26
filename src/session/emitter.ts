/** Listener bookkeeping shared by the local session and the remote client. */
import type { TableUpdate, Unsubscribe } from './types';

/** A listener that throws must not stop the game. */
function safely(run: () => void): void {
  try {
    run();
  } catch (error) {
    console.error(error);
  }
}

export class TableEmitter {
  private readonly changes = new Set<() => void>();
  private readonly updates = new Set<(update: TableUpdate) => void>();
  private readonly queue: (() => void)[] = [];
  private delivering = false;

  /** `onUnwatched` runs when the last `onUpdate` listener unsubscribes: no table screen is open any more. */
  constructor(private readonly onUnwatched: () => void = () => {}) {}

  readonly subscribe = (listener: () => void): Unsubscribe => {
    this.changes.add(listener);
    return () => void this.changes.delete(listener);
  };

  readonly onUpdate = (listener: (update: TableUpdate) => void): Unsubscribe => {
    this.updates.add(listener);
    return () => {
      if (this.updates.delete(listener) && this.updates.size === 0) this.onUnwatched();
    };
  };

  /**
   * Tell everyone the snapshot changed; `update` as well when there is something to animate, then run `also`.
   * A listener may act on the table from inside its callback: what that causes is delivered afterwards, so order
   * is kept.
   */
  emit(update: TableUpdate | null, also?: () => void): void {
    this.enqueue(() => {
      for (const listener of [...this.changes]) safely(listener);
      if (update) for (const listener of [...this.updates]) safely(() => listener(update));
      if (also) safely(also);
    });
  }

  private enqueue(deliver: () => void): void {
    this.queue.push(deliver);
    if (this.delivering) return;
    this.delivering = true;
    for (let next = this.queue.shift(); next; next = this.queue.shift()) safely(next);
    this.delivering = false;
  }

  clear(): void {
    this.changes.clear();
    this.updates.clear();
    this.queue.length = 0;
  }
}

