/** Everything that makes one difficulty play differently from another. Tuned with bot-vs-bot games. */
import type { BotDifficulty } from './types';

export interface Profile {
  /**
   * odds: estimates the chance of finishing each hand from the tiles still live and the draws left.
   * count: only counts missing tiles, as most players do.
   */
  judge: 'odds' | 'count';
  /** count: how much each missing tile lowers a hand's worth (0..1, higher = more patient with distant hands). */
  decay: number;
  /** count: how much scarce tiles matter (0 = never looks at the table). */
  scarcity: number;
  /** Card value counts as value ^ greed. */
  greed: number;
  /** How plans add up: 1 = flexible (sum), larger = only the best few hands matter. */
  focus: number;
  /** The same during the Charleston. */
  passFocus: number;
  /** Spread of the bot's private taste per card hand (0 = none). Causes tunnel vision on a pet hand. */
  taste: number;
  /** Share of the remaining draws it expects to get before somebody wins. */
  horizon: number;
  /** The same when the wall is nearly gone; in between it changes evenly. */
  lateHorizon: number;
  /** A call must make the position at least this many times better. */
  callEdge: number;
  /** Chance of overlooking a call or a joker exchange. */
  missCall: number;
  missExchange: number;
  /** Chance of discarding or passing a slightly worse tile. */
  slip: number;
  /** Weight of the danger of a discard (0 = never defends). */
  caution: number;
  /** Notices danger only from players with at least this many exposed tiles. */
  wary: number;
  /** Largest share of the position it gives up for one own tile rather than passing blind. */
  blindAt: number;
  /** Stops the Charleston when giving up three tiles would cost more than this. */
  stopAt: number;
  /** Offers a tile across when losing it costs at most this. */
  courtesyAt: number;
  /** Chance per turn of pointing out a dead hand (manual mode). Keep below 1. */
  vigilance: number;
  /** Also notices hands that died because their tiles are gone. */
  countsDead: boolean;
}

/**
 * A slip never costs more than this. A step back from a hand that lacks one or two tiles costs more, whatever the
 * taste (it leaves at most 0.45 x 1.5 of the worth): even beginners do not break such a hand up by accident.
 */
export const BLUNDER = 0.7;

export const PROFILES: Record<BotDifficulty, Profile> = {
  beginner: {
    judge: 'count', decay: 0.45, scarcity: 0, greed: 0.3, focus: 12, passFocus: 12, taste: 2.2, horizon: 1, lateHorizon: 1,
    callEdge: 1, missCall: 0.6, missExchange: 0.5, slip: 0.3, caution: 0, wary: 0, blindAt: 0.5, stopAt: 0.6,
    courtesyAt: 0.3, vigilance: 0.2, countsDead: false,
  },
  intermediate: {
    judge: 'count', decay: 0.35, scarcity: 0.5, greed: 0.5, focus: 3, passFocus: 2, taste: 0.2, horizon: 1, lateHorizon: 1,
    callEdge: 1, missCall: 0.05, missExchange: 0.05, slip: 0.02, caution: 0.4, wary: 6, blindAt: 0.3, stopAt: 0.5,
    courtesyAt: 0.2, vigilance: 0.7, countsDead: false,
  },
  expert: {
    judge: 'odds', decay: 0, scarcity: 1, greed: 0.8, focus: 2, passFocus: 1.3, taste: 0, horizon: 0.7, lateHorizon: 0.7,
    callEdge: 1, missCall: 0, missExchange: 0, slip: 0, caution: 1, wary: 0, blindAt: 0.25, stopAt: 0.4,
    courtesyAt: 0.15, vigilance: 0.9, countsDead: true,
  },
};
