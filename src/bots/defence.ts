/** What a discard might give the other players. Uses only exposures, discards and the bot's own rack. */
import { KIND_COUNT, SEATS } from '../core';
import type { Seat } from '../core';
import type { SeatView } from '../engine/types';
import { NATURAL_KINDS, kindAt, shape } from './know';
import type { Mind } from './mind';
import { plansFor } from './plans';
import type { Plans } from './plans';

/** A player who wants a kind for a group can use one discard about this often. */
const CALL_RATE = 0.3;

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
  // Four groups shown: one concealed tile, nearly always waiting for its partner.
  if (exposedTiles >= 12) return 0.95;
  const byExposure = exposedTiles === 0 ? 0.12 : exposedTiles <= 5 ? 0.22 : exposedTiles <= 8 ? 0.5 : 0.6;
  const ready = byExposure * Math.min(1, 0.05 + 1.3 * progress);
  return exposedTiles >= 9 ? Math.max(0.4, ready) : ready;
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

/** What a player with this plan set is probably collecting, judged from the tiles I cannot see. */
interface Reading {
  /** Share of the missing tiles that are of the kind. */
  waits: Float64Array;
  /** Chance that a group of 3 or more of the kind is wanted for a hand that may be exposed. */
  calls: Float64Array;
  /** Average card value. */
  value: number;
}

function read(plans: Plans, live: Int8Array, thrown: Uint8Array): Reading | null {
  const waits = new Float64Array(KIND_COUNT);
  const calls = new Float64Array(KIND_COUNT);
  let total = 0;
  let value = 0;
  for (let p = 0; p < plans.count; p++) {
    let weight = 1;
    let size = 0;
    const from = plans.start[p];
    const to = plans.start[p + 1];
    for (let e = from; e < to && weight > 0; e++) {
      const k = plans.kind[e];
      const low = plans.low[e];
      const high = plans.high[e];
      size += low + high;
      // Whatever they have or still need comes from the unseen tiles; jokers may help in larger groups.
      for (let i = 0; i < low; i++) weight *= Math.max(0, live[k] - i) / 4;
      for (let i = 0; i < high; i++) weight *= Math.max(0.15, Math.min(1, (live[k] + 1.5 - i) / 4));
      if (thrown[k]) weight *= 0.25;
    }
    if (weight === 0) continue;
    const hand = plans.hands[plans.hand[p]];
    total += weight;
    value += weight * hand.value;
    for (let e = from; e < to; e++) {
      const k = plans.kind[e];
      waits[k] += (weight * (1.3 * plans.low[e] + plans.high[e])) / size;
      if (plans.high[e] > 0 && !hand.concealed) calls[k] += weight;
    }
  }
  if (total === 0) return null;
  for (let k = 0; k < KIND_COUNT; k++) {
    waits[k] /= total;
    calls[k] /= total;
  }
  return { waits, calls, value: value / total };
}

/** Before this much of the wall is gone, players without exposures are no threat worth calculating. */
const EARLY = 0.25;
const NOTHING_THROWN = new Uint8Array(KIND_COUNT);

export function assessDanger({ view, card, knowledge, profile }: Mind): Danger {
  const { live } = knowledge;
  const wins = new Float64Array(KIND_COUNT);
  const cost = new Float64Array(KIND_COUNT);
  const feeds = new Float64Array(KIND_COUNT);
  const progress = Math.max(0, 1 - view.wallCount / 99);
  /** Shared by everybody who has shown nothing. */
  let hidden: Reading | null | undefined;

  for (const seat of SEATS) {
    const other = view.seats[seat];
    const exposed = 13 - other.rackCount;
    if (seat === view.seat || other.dead || exposed < profile.wary) continue;
    const thrown = new Uint8Array(KIND_COUNT);
    for (const d of view.discards) if (d.by === seat && d.claimedBy === null) thrown[kindAt(d.tile)] = 1;

    let reading: Reading | null;
    if (other.exposures.length > 0) reading = read(plansFor(card, other.exposures.map(shape)), live, thrown);
    else if (progress < EARLY) continue;
    else reading = hidden === undefined ? (hidden = read(plansFor(card), live, NOTHING_THROWN)) : hidden;
    if (!reading) continue;

    const ready = readiness(exposed, progress);
    const refused = refusedBy(view, seat);
    for (let k = 0; k < NATURAL_KINDS; k++) {
      const doubt = other.exposures.length === 0 && thrown[k] ? 0.25 : 1;
      if (!refused.has(k)) {
        const chance = ready * reading.waits[k] * doubt;
        wins[k] += chance;
        cost[k] += chance * reading.value;
      }
      feeds[k] += CALL_RATE * reading.calls[k] * doubt;
    }
  }
  return { wins, cost, feeds };
}
