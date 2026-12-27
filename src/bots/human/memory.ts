/** What a human-like bot carries from one decision to the next. Plain JSON, one per bot and game. */
import type { Seat } from '../../core';

export interface BotMemory {
  seat: Seat;
  cardId: string;
  /** view.eventCount at the last decision. If it went backwards, this is another game. */
  events: number;
}
