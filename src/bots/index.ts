/** Public API of the bots.  Owner: Bots team. */
import { notImplemented } from '../core';
import type { SeatAction, SeatView } from '../engine/types';
import type { BotContext } from './types';

export * from './types';

/** Decide for a seat at the given difficulty. */
export function chooseBotAction(_ctx: BotContext): SeatAction {
  return notImplemented('Bots', 'chooseBotAction');
}

/**
 * Cheapest safe legal action, no card needed: pass on claims, stop the Charleston, offer no courtesy tiles, draw,
 * discard the drawn tile, pass the first legal tiles. Used when a human times out or disconnects.
 */
export function fallbackAction(_view: SeatView): SeatAction {
  return notImplemented('Bots', 'fallbackAction');
}
