/** What a human-like bot carries from one decision to the next. Plain JSON, one per bot and game. */
import type { PerSeat, Seat } from '../../core';

/**
 * explore: the Charleston, anything goes · lean: a favourite and something to fall back on · committed: groups shown or
 * the wall running down · dogging: no longer trying to win, only not to lose; there is no way back.
 */
export type Stage = 'explore' | 'lean' | 'committed' | 'dogging';

export interface BotMemory {
  seat: Seat;
  cardId: string;
  /** view.eventCount at the last decision. If it went backwards, this is another game. */
  events: number;
  stage: Stage;
  /** CardHand.id of the hand it is going for; null = there is none left. */
  lead: string | null;
  /** What it could still turn to, best first. */
  backups: string[];
  /** Hands it has given up. A person does not come back to those. */
  dropped: string[];
  /** Fewest tiles the lead has been away, and own turns since that got better. */
  nearest: number;
  stalled: number;
  /** Own turns since the lead became impossible, for those who do not look around. */
  hopeless: number;
  /** Own discards so far, and the kinds of the last few (-1 = one it still had a use for), newest last. */
  turns: number;
  thrown: number[];
  /** Exposures per seat at its last own turn. */
  exposures: PerSeat<number>;
  /** Accusations made (manual dead hands), as seat:exposures. Nobody repeats one. */
  accused: string[];
  /** The plan changed since the last own discard. */
  changed: boolean;
}
