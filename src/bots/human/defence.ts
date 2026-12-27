/** What others may be waiting for, as a person at the table judges it: who shows how much, and what fits with that. */
import type { Card } from '../../card/types';
import { KIND_COUNT, SEATS, kindIndex } from '../../core';
import type { Seat } from '../../core';
import { NATURAL_KINDS, kindAt, shape } from '../know';
import { plansFor } from '../plans';
import type { Plans } from '../plans';
import type { Mind } from './plan';

export interface Fear {
  /** By kind index: how likely the tile gives somebody the game, 0..1. */
  danger: Float64Array;
  /** By kind index: how sure it is that somebody needs the tile, where shown groups leave only a hand or two. 0..1. */
  read: Float64Array;
  /** How likely the player who seems closest to winning waits for the last tile. */
  threat: number;
}

const FLOWER = kindIndex('F');
/** Copies in sight from which a kind counts as safe: the last one completes no pair. */
const NEARLY_GONE = 3;
/** Tiles thrown this recently, and let go by everybody, are safe to follow. */
const RECENT = 6;
/** Hands left from which a player counts as read; two groups that point to one section of the card do as well. And how likely it still misses a kind of tile that its hand has. */
const READ = 2;
const STILL_MISSING = 0.6;
/** Hands this much less likely than the likeliest one do not come to mind. */
const UNLIKELY = 0.2;
/** From here on a strong player is careful even with those who show nothing. */
const MIDDLE = 65;

export const CALM: Fear = { danger: new Float64Array(KIND_COUNT), read: new Float64Array(KIND_COUNT), threat: 0 };

export function lookAround(mind: Mind): Fear {
  const { view, level } = mind;
  if (level.fears === Infinity) return CALM;
  const danger = new Float64Array(KIND_COUNT);
  const read = new Float64Array(KIND_COUNT);
  let threat = 0;
  const hot = level.fears <= 1 && view.wallCount < MIDDLE ? popular(mind.card) : null;
  for (const seat of SEATS) {
    const other = view.seats[seat];
    if (seat === view.seat || other.dead) continue;
    const seen = other.exposures.length;
    const near = seen >= level.fears ? closeness(seen, view.wallCount) : hot ? 0.4 * (1 - view.wallCount / 99) : 0;
    if (near === 0) continue;
    threat = Math.max(threat, near);
    const waits = seen > 0 ? guess(mind, seat) : null;
    const passedUp = letGo(mind, seat);
    for (let k = 0; k < NATURAL_KINDS; k++) {
      if (passedUp.has(k)) continue;
      const seenOf = inSight(mind, k);
      // Nothing to go by but the card: a tile many hands want, and of which few have been seen, is the one to worry about.
      const wanted = waits ? waits.wanted[k] : hot ? hot[k] * (1 - seenOf / (k === FLOWER ? 8 : 4)) : 0;
      const sight = seenOf >= NEARLY_GONE && k !== FLOWER ? 0.3 : 1;
      danger[k] = Math.max(danger[k], near * wanted * sight);
      if (waits?.read) read[k] = Math.max(read[k], waits.sure[k] * sight);
    }
  }
  return { danger, read, threat };
}

/** How likely a player showing this much waits for the last tile. */
function closeness(exposures: number, wall: number): number {
  if (exposures >= 4) return 0.95;
  const gone = 1 - wall / 99;
  return exposures === 3 ? 0.45 + 0.4 * gone : exposures === 2 ? 0.1 + 0.5 * gone : 0.35 * gone;
}

const popularity = new WeakMap<Card, Float64Array>();

/** By kind index: how much of what the card asks for is this kind. Experienced players know which tiles run hot. */
function popular(card: Card): Float64Array {
  let share = popularity.get(card);
  if (!share) {
    const plans = plansFor(card);
    const versions = new Float64Array(plans.hands.length);
    for (let p = 0; p < plans.count; p++) versions[plans.hand[p]]++;
    share = new Float64Array(KIND_COUNT);
    for (let p = 0; p < plans.count; p++) {
      const weight = 1 / versions[plans.hand[p]] / plans.hands.length / 14;
      for (let e = plans.start[p]; e < plans.start[p + 1]; e++) share[plans.kind[e]] += weight * (1.3 * plans.low[e] + plans.high[e]);
    }
    popularity.set(card, share);
  }
  return share;
}

/** Copies not hidden from this player, its own among them. */
const inSight = ({ knowledge }: Mind, k: number): number => (k === FLOWER ? 8 : 4) - knowledge.live[k];

/** Kinds the player did not want lately: its own throws and what it let pass. */
function letGo({ view, level }: Mind, seat: Seat): Set<number> {
  const out = new Set<number>();
  const strong = level.fears <= 1;
  for (let i = view.discards.length - 1, seen = 0; i >= 0; i--, seen++) {
    const d = view.discards[i];
    if (d.claimedBy === seat) break;
    if (seen >= RECENT && !strong) break;
    out.add(kindAt(d.tile));
    // What it is waiting for may have changed with the tile it kept then.
    if (d.by === seat) break;
  }
  return out;
}

interface Guess {
  /** By kind index: how likely this is the tile it waits for. */
  wanted: Float64Array;
  /** By kind index: how likely the tile belongs to its hand. */
  sure: Float64Array;
  /** Its groups fit so few hands, or hands so much alike, that anybody can look them up. */
  read: boolean;
}

/** What the player needs, if it is making one of the hands that fit its groups best. */
function guess({ view, card, level, knowledge }: Mind, seat: Seat): Guess | null {
  const plans = plansFor(card, view.seats[seat].exposures.map(shape));
  const thrown = new Set(view.discards.filter((d) => d.by === seat && d.claimedBy === null).map((d) => kindAt(d.tile)));
  const weights = new Float64Array(plans.count);
  const lines = new Float64Array(plans.hands.length);
  const best = new Float64Array(plans.hands.length);
  for (let p = 0; p < plans.count; p++) {
    const h = plans.hand[p];
    weights[p] = plausible(plans, p, knowledge.live, thrown);
    lines[h] += weights[p];
    best[h] = Math.max(best[h], weights[p]);
  }
  const top = Math.max(...best);
  const open = [...best.keys()].filter((h) => best[h] > 0 && best[h] >= UNLIKELY * top);
  const familiar = view.seats[seat].exposures.length >= 2 ? leading(open.map((h) => [plans.hands[h].section, best[h]])) : null;
  const read = open.length <= READ || familiar !== null;
  const likely = read ? open : [...lines.keys()].filter((h) => lines[h] > 0).sort((a, b) => lines[b] - lines[a]).slice(0, level.guesses);
  const waits = new Float64Array(KIND_COUNT);
  const sure = new Float64Array(KIND_COUNT);
  /** The same within the section the groups point to. */
  const there = new Float64Array(KIND_COUNT);
  let total = 0;
  let share = 0;
  for (let p = 0; p < plans.count; p++) {
    if (weights[p] === 0 || !likely.includes(plans.hand[p])) continue;
    // Read: hand by hand, however many versions each has.
    const weight = read ? (weights[p] * best[plans.hand[p]]) / lines[plans.hand[p]] : weights[p];
    total += weight;
    const inside = plans.hands[plans.hand[p]].section === familiar;
    if (inside) share += weight;
    let size = 0;
    for (let e = plans.start[p]; e < plans.start[p + 1]; e++) size += plans.low[e] + plans.high[e];
    for (let e = plans.start[p]; e < plans.start[p + 1]; e++) {
      const k = plans.kind[e];
      waits[k] += (weight * (1.3 * plans.low[e] + plans.high[e])) / size;
      sure[k] += weight;
      if (inside) there[k] += weight;
    }
  }
  if (total === 0) return null;
  for (let k = 0; k < KIND_COUNT; k++) {
    sure[k] = Math.max(sure[k] / total, share > 0 ? there[k] / share : 0);
    waits[k] = read ? Math.max(waits[k] / total, STILL_MISSING * sure[k]) : waits[k] / total;
  }
  return { wanted: waits, sure, read };
}

/** The section that has at least half of the weight, if any. */
function leading(hands: readonly (readonly [section: string, weight: number])[]): string | null {
  const all = hands.reduce((sum, [, w]) => sum + w, 0);
  const of = (section: string): number => hands.reduce((sum, [s, w]) => sum + (s === section ? w : 0), 0);
  return hands.map(([s]) => s).find((s) => of(s) >= all / 2) ?? null;
}

/** Could they be making this? Not if the tiles are gone, and hardly if they threw some of it away. */
function plausible(plans: Plans, p: number, live: Int8Array, thrown: ReadonlySet<number>): number {
  let weight = 1;
  for (let e = plans.start[p]; e < plans.start[p + 1]; e++) {
    const k = plans.kind[e];
    if (live[k] < plans.low[e]) return 0;
    if (live[k] === 0) weight *= 0.2;
    else if (live[k] <= 1 && plans.high[e] > 0) weight *= 0.5;
    if (thrown.has(k)) weight *= 0.3;
  }
  return weight;
}
