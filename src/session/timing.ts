/** The table's pace: how long a discard waits for a call, and the beat between automatic moves. */
import type { CallTime } from './types';

/** The one timing choice players have: how long another player's discard waits (R6.19). null = no limit. */
export const CALL_TIME_MS: Readonly<Record<CallTime, number | null>> = {
  fast: 2000,
  normal: 5000,
  slow: 10_000,
  none: null,
};

/**
 * The pause before every automatic move, so the eye can follow it. The same for every bot and every decision: a pause
 * that varied would tell how hard the choice was, or who holds a tile.
 */
export const BEAT_MS = 350;

/** After "never mind" a discard waits at least this long again. */
export const RESUME_MIN_MS = 2000;

/** Online only: how long one player may keep the table waiting per discard while choosing what to call. */
export const CHOOSE_CAP_MS = 20_000;
/** What even the shortest look costs of that, so that calling and taking it back over and over ends as well. */
export const CHOOSE_MIN_COST_MS = 2000;
