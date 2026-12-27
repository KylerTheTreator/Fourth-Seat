/** The sources of decisions: a local human, a bot, and (implemented by src/net) a remote human. */
import { decideBot, fallbackAction } from '../bots';
import type { BotMemory } from '../bots';
import type { BotDifficulty, BotStyle } from '../bots/types';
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

interface Answer {
  action: SeatAction;
  /** How long it should seem to have taken. */
  delayMs: number;
  /** Called when the answer is given, not if it is withdrawn while the player still seems to think. */
  given?(): void;
}

/** Decide on a fresh task, so the UI can paint between decisions, then keep the answer back for as long as it says. */
function decideLater(clock: Clock, signal: AbortSignal, decide: () => Answer): Promise<SeatAction> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error('aborted'));
    let handle = clock.setTimeout(() => {
      try {
        const { action, delayMs, given } = decide();
        const answer = (): void => {
          given?.();
          resolve(action);
        };
        if (delayMs > 0) handle = clock.setTimeout(answer, delayMs);
        else answer();
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }, 0);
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
  /** For comparisons only; the app always plays the default. */
  style?: BotStyle;
  /**
   * How long this decision should seem to take. `effort` says how hard it was (BotDecision): 1 = normal. In a call
   * window it is always 1, whatever the bot says: a longer wait there would tell who holds the tile.
   */
  delayMs: (view: SeatView, effort: number) => number;
}

export function createBotController(options: BotControllerOptions): SeatController {
  const { card, difficulty, rng, temper, style, clock, delayMs } = options;
  /** What the bot remembers of this game. A new deal has a new temper; the bot itself also sees when a log starts anew. */
  let memory: BotMemory | null = null;
  let game: string | undefined;
  return {
    kind: 'bot',
    requestAction: ({ view }: ActionRequest, signal) =>
      decideLater(clock, signal, () => {
        const now = temper?.();
        if (now !== game) memory = null;
        game = now;
        const decision = decideBot({ view, card, difficulty, rng: rng(), temper: now, style, memory });
        return {
          action: decision.action,
          delayMs: delayMs(view, view.phase.type === 'callWindow' ? 1 : decision.effort),
          given: () => (memory = decision.memory),
        };
      }),
  };
}

/** Plays the cheapest safe action for a player who dropped out. */
export function createFallbackController(clock: Clock, delayMs: (view: SeatView) => number): SeatController {
  return {
    kind: 'bot',
    requestAction: ({ view }: ActionRequest, signal) =>
      decideLater(clock, signal, () => ({ action: fallbackAction(view), delayMs: delayMs(view) })),
  };
}
