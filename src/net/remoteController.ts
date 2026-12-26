/** The host-side SeatController for one guest: the session asks here, and the guest's action message answers. */
import type { SeatAction, SeatView } from '../engine/types';
import type { RemoteSeatController } from '../session';
import type { ActionRequest, SubmitResult, TableUpdate } from '../session/types';
import { isOffered } from './protocol';

export interface RemoteControllerHooks {
  /** A new update for this guest (already redacted by the session). */
  update(update: TableUpdate): void;
  /** What became of the guest's action `requestId`. */
  result(requestId: number, result: SubmitResult): void;
}

export interface GuestController extends RemoteSeatController {
  /** An action from the guest. Answered through `hooks.result`, at once or after the session applied it. */
  submit(requestId: number, action: SeatAction): void;
  /** What the guest sees while the game waits for them; the same object until that move is made or withdrawn. */
  owes(): SeatView | null;
  /** Make the move they owe. The session checks it like any answer; whatever the guest sends after it is too late. */
  playFor(action: SeatAction): void;
  /** The guest is being asked about a discard right now. */
  awaitingClaim(): boolean;
  onUpdate(update: TableUpdate): void;
  dispose(): void;
}

interface Pending {
  view: SeatView;
  resolve(action: SeatAction): void;
}

const refused = (message: string): SubmitResult => ({ ok: false, message });

export function createGuestController(hooks: RemoteControllerHooks): GuestController {
  let pending: Pending | null = null;
  /** Set while the session is applying an answer: true once it published a change. */
  let applying: { published: boolean } | null = null;
  let disposed = false;

  return {
    kind: 'remote',
    requestAction: ({ view }: ActionRequest, signal: AbortSignal) =>
      new Promise<SeatAction>((resolve, reject) => {
        if (disposed || signal.aborted) return reject(new Error('aborted'));
        const request: Pending = { view, resolve };
        pending = request;
        signal.addEventListener(
          'abort',
          () => {
            if (pending === request) pending = null;
            reject(new Error('aborted'));
          },
          { once: true },
        );
      }),
    onUpdate: (update) => {
      if (disposed) return;
      if (applying) applying.published = true;
      hooks.update(update);
    },
    submit: (requestId, action) => {
      if (disposed || !pending) return hooks.result(requestId, refused('Too late: it is not your move.'));
      // Checked here, because the session counts illegal answers and eventually plays for the guest.
      if (!isOffered(pending.view, action)) return hooks.result(requestId, refused('That move is not allowed.'));
      const { resolve } = pending;
      pending = null;
      const attempt = { published: false };
      applying = attempt;
      resolve(action);
      // Runs after the session has handled the answer: an accepted one has been published by then.
      queueMicrotask(() => {
        if (applying === attempt) applying = null;
        hooks.result(requestId, attempt.published ? { ok: true } : refused('That move was not accepted.'));
      });
    },
    // Someone who is only free to challenge holds nobody up.
    owes: () => (pending?.view.legal.some((l) => l.type !== 'challenge') ? pending.view : null),
    playFor: (action) => {
      const request = pending;
      pending = null;
      request?.resolve(action);
    },
    awaitingClaim: () => pending !== null && pending.view.legal.some((l) => l.type === 'claim'),
    dispose: () => {
      disposed = true;
      pending = null;
    },
  };
}
