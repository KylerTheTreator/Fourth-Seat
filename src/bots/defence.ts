/** What a discard might give the other players. Uses only exposures, discards and the bot's own rack. */
import { KIND_COUNT, SEATS } from '../core';
import type { Seat } from '../core';
import type { SeatView } from '../engine/types';
import { NATURAL_KINDS, kindAt, shape } from './know';
import type { Mind } from './mind';
import { plansFor } from './plans';

export interface Danger {
  /** Chance that a discard of the kind (by kind index) is somebody's winning tile. */
  wins: Float64Array;
  /** Expected card value lost with it. */
  cost: Float64Array;
  /** Chance that somebody calls it for an exposure. */
  feeds: Float64Array;
}

/**
 * Chance that a player with this many exposed tiles waits for one last tile when the hand is `progress` (0..1) through
 * the wall. Rough fit to bot-vs-bot games.
 */
export function readiness(exposedTiles: number, progress: number): number {
  const byExposure = exposedTiles === 0 ? 0.12 : exposedTiles <= 4 ? 0.25 : exposedTiles <= 8 ? 0.45 : 0.75;
  return byExposure * Math.min(1, 0.15 + 1.2 * progress);
}

/** Kinds this player let go by, or threw away, since its rack last changed: it cannot be waiting for them. */
export function refusedBy(view: SeatView, seat: Seat): Set<number> {
  const refused = new Set<number>();
  for (let i = view.discards.length - 1; i >= 0; i--) {
    const d = view.discards[i];
    if (d.claimedBy === seat) break;
    refused.add(kindAt(d.tile));
    if (d.by === seat) break;
  }
  return refused;
}

export function assessDanger(mind: Mind): Danger {
  const { view, card, knowledge } = mind;
  const { live } = knowledge;
  const wins = new Float64Array(KIND_COUNT);
  const cost = new Float64Array(KIND_COUNT);
  const feeds = new Float64Array(KIND_COUNT);
  const progress = Math.max(0, 1 - view.wallCount / 99);

  for (const seat of SEATS) {
    const other = view.seats[seat];
    if (seat === view.seat || other.dead) continue;
    const plans = plansFor(card, other.exposures.map(shape));
    const thrown = new Uint8Array(KIND_COUNT);
    for (const d of view.discards) if (d.by === seat && d.claimedBy === null) thrown[kindAt(d.tile)] = 1;

    const waits = new Float64Array(KIND_COUNT);
    const calls = new Float64Array(KIND_COUNT);
    let total = 0;
    let value = 0;
    for (let p = 0; p < plans.count; p++) {
      let weight = 1;
      const from = plans.start[p];
      const to = plans.start[p + 1];
      for (let e = from; e < to && weight > 0; e++) {
        const k = plans.kind[e];
        // They hold these from what I cannot see; jokers may help in larger groups.
        if (live[k] < plans.low[e]) weight = 0;
        for (let i = 0; i < plans.low[e]; i++) weight *= (live[k] - i) / 4;
        for (let i = 0; i < plans.high[e]; i++) weight *= Math.max(0.15, Math.min(1, (live[k] + 1.5 - i) / 4));
        if (thrown[k]) weight *= 0.25;
      }
      if (weight === 0) continue;
      total += weight;
      const cardValue = plans.hands[plans.hand[p]].value;
      value += weight * cardValue;
      const missing = other.rackCount + 1;
      for (let e = from; e < to; e++) {
        const k = plans.kind[e];
        waits[k] += (weight * (1.3 * plans.low[e] + plans.high[e])) / missing;
        if (plans.high[e] > 0 && !plans.hands[plans.hand[p]].concealed) calls[k] += weight;
      }
    }
    if (total === 0) continue;
    const ready = readiness(14 - 1 - other.rackCount, progress);
    const refused = refusedBy(view, seat);
    for (let k = 0; k < NATURAL_KINDS; k++) {
      if (waits[k] === 0) continue;
      if (!refused.has(k)) {
        const chance = (ready * waits[k]) / total;
        wins[k] += chance;
        cost[k] += (chance * value) / total;
      }
      feeds[k] += (0.3 * calls[k]) / total;
    }
  }
  return { wins, cost, feeds };
}
