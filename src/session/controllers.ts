/** The sources of decisions: a local human, a bot, and (implemented by src/net) a remote human. */
import { chooseBotAction, fallbackAction } from '../bots';
import type { BotDifficulty } from '../bots/types';
import type { Card } from '../card/types';
import type { Rng } from '../core';
import type { SeatAction, SeatView } from '../engine/types';
import type { Clock } from './clock';
import type { ActionRequest, SeatController } from './types';

/**
 * A guest on another device. src/net implements it: `requestAction` waits for that guest's action message and
 * `onUpdate` sends them their (already redacted) update. The session aborts `signal` when the answer is moot.
 */
export interface RemoteSeatController extends SeatController {
  readonly kind: 'remote';
}

/**
 * A human holding this device. They answer through `TableClient.submit`, which the session applies directly,
 * so this request only waits until the session withdraws it.
 */
export function createHumanController(): SeatController {
  return {
    kind: 'human',
    requestAction: (_request, signal) =>
      new Promise<SeatAction>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      }),
  };
}

/** Decide after `delayMs`, on a fresh task so the UI can paint between decisions. */
function decideLater(
  clock: Clock,
  delayMs: number,
  signal: AbortSignal,
  decide: () => SeatAction,
): Promise<SeatAction> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error('aborted'));
    const handle = clock.setTimeout(() => {
      try {
        resolve(decide());
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }, delayMs);
    signal.addEventListener(
      'abort',
      () => {
        clock.clearTimeout(handle);
        reject(new Error('aborted'));
      },
      { once: true },
    );
  });
}

export interface BotControllerOptions {
  card: Card;
  difficulty: BotDifficulty;
  /** The bot's only randomness. Read again for each decision, so it can be reseeded between games. */
  rng: () => Rng;
  /** Fixed for one game, different in the next: which hands the bot likes (see BotContext). Never shown to players. */
  temper?: () => string;
  clock: Clock;
  /** How long this decision should seem to take. */
  delayMs: (view: SeatView) => number;
}

export function createBotController(options: BotControllerOptions): SeatController {
  const { card, difficulty, rng, temper, clock, delayMs } = options;
  return {
    kind: 'bot',
    requestAction: ({ view }: ActionRequest, signal) =>
      decideLater(clock, delayMs(view), signal, () => chooseBotAction({ view, card, difficulty, rng: rng(), temper: temper?.() })),
  };
}

/** Plays the cheapest safe action for a player who dropped out. */
export function createFallbackController(clock: Clock, delayMs: (view: SeatView) => number): SeatController {
  return {
    kind: 'bot',
    requestAction: ({ view }: ActionRequest, signal) =>
      decideLater(clock, delayMs(view), signal, () => fallbackAction(view)),
  };
}
