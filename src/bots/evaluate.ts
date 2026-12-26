/** How good is a rack? Weighs every plan by its worth and its chance of being finished, then adds them up. */
import { KIND_COUNT, isJoker } from '../core';
import type { SeatView } from '../engine/types';
import { JOKER, NATURAL_KINDS } from './know';
import type { Knowledge } from './know';
import type { Plans } from './plans';
import type { Profile } from './profiles';

/** Opponents discard a useful tile somewhat less often than a random one. */
const DISCARD_SHARE = 0.7;
/** Extra worth of a hand that uses no joker so far (a jokerless win pays double). */
const JOKERLESS_HOPE = 0.35;
const MAX_MISSING = 14;
const MAX_LIVE = 16;
/** Plans weaker than this share of the best one are not looked at again within a decision. */
const NEGLIGIBLE = 5e-3;

/**
 * ODDS[(x * (MAX_LIVE + 1) + live) * (MAX_MISSING + 1) + n]: chance of getting n of `live` copies before the end, when
 * every x-th useful discard of the others can be claimed. Rebuilt per evaluator.
 */
type Odds = Float64Array;
const ROW = MAX_MISSING + 1;
const BLOCK = (MAX_LIVE + 1) * ROW;

function oddsTable(drawRate: number, claimRate: number): Odds {
  const odds = new Float64Array((MAX_MISSING + 1) * BLOCK);
  for (let x = 1; x <= MAX_MISSING; x++) {
    const p = 1 - Math.exp(-(drawRate + claimRate / x));
    for (let live = 0; live <= MAX_LIVE; live++) {
      const row = x * BLOCK + live * ROW;
      odds[row] = 1;
      // P(live, n) = p * P(live - 1, n - 1) + (1 - p) * P(live - 1, n)
      for (let n = 1; n <= Math.min(live, MAX_MISSING); n++) {
        odds[row + n] = p * odds[row - ROW + n - 1] + (1 - p) * odds[row - ROW + n];
      }
    }
  }
  return odds;
}

/** Taste fades as a hand gets close, fastest near the end: full weight from this many missing tiles on, none with one missing. */
const FADE = 5;

export interface EvaluatorOptions {
  /** Draws to count on top of the wall (passes still to come). */
  extraDraws?: number;
  focus?: number;
  /** The call being judged puts a joker on the table. */
  jokerShown?: boolean;
  /** Copies still to be had per kind, if not those of the knowledge. */
  live?: Int8Array;
}

export class Evaluator {
  private readonly worth: Float64Array;
  /** Taste per card hand and distance: FADE entries per hand. */
  private readonly liking: Float64Array;
  private readonly odds: Odds;
  private readonly live: Int8Array;
  private readonly jokersToCome: number;
  /** Share of a joker's reach (own draws only) compared with a tile that can also be claimed, per x. */
  private readonly jokerShare: Float64Array;
  /** Factor per card hand while it needs no joker. */
  private readonly bonus: Float64Array;
  private readonly focus: number;
  private readonly gaps = new Uint8Array(MAX_MISSING);
  private readonly gapKinds = new Uint8Array(MAX_MISSING);

  constructor(
    readonly knowledge: Knowledge,
    readonly plans: Plans,
    private readonly profile: Profile,
    taste: (handId: string) => number,
    options: EvaluatorOptions = {},
  ) {
    const { unseen, draws, view, swappable } = knowledge;
    const live = options.live ?? knowledge.live;
    this.live = live;
    this.focus = options.focus ?? profile.focus;
    const late = 1 - Math.min(1, view.wallCount / 99);
    const horizon = profile.horizon + (profile.lateHorizon - profile.horizon) * late;
    const turns = Math.max(0.4, draws * horizon + (options.extraDraws ?? 0));
    const drawRate = turns / unseen;
    const claimRate = 3 * DISCARD_SHARE * drawRate;
    this.odds = oddsTable(drawRate, claimRate);
    this.jokerShare = Float64Array.from({ length: MAX_MISSING + 1 }, (_, x) => drawRate / (drawRate + claimRate / Math.max(1, x)));
    let jokers = live[JOKER];
    for (let k = 0; k < NATURAL_KINDS; k++) jokers += Math.min(live[k], 2 * swappable[k]);
    this.jokersToCome = jokers;
    this.worth = Float64Array.from(plans.hands, (h) => (h.value / 25) ** profile.greed);
    this.liking = Float64Array.from({ length: plans.hands.length * FADE }, (_, i) => taste(plans.hands[Math.floor(i / FADE)].id) ** (((i % FADE) / (FADE - 1)) ** 2));
    const shown = options.jokerShown || ownJokers(view);
    this.bonus = Float64Array.from(plans.hands, (h) => (!shown && h.groups.some((g) => g.size >= 3) ? 1 + JOKERLESS_HOPE : 1));
  }

  /** Worth of one plan with these concealed tiles: value x chance. 0 = hopeless. */
  weigh(p: number, have: Uint8Array): number {
    const { start, kind, low, high, hand, hands } = this.plans;
    const { live, gaps, gapKinds } = this;
    let missingLow = 0;
    let missingHigh = 0;
    let open = 0;
    for (let e = start[p], end = start[p + 1]; e < end; e++) {
      const k = kind[e];
      const spare = have[k] - low[e];
      if (spare < 0) {
        if (live[k] < -spare) return 0;
        missingLow -= spare;
      }
      const gap = high[e] - (spare > 0 ? spare : 0);
      if (gap > 0) {
        gaps[open] = gap;
        gapKinds[open++] = k;
        missingHigh += gap;
      }
    }
    const jokers = have[JOKER] < missingHigh ? have[JOKER] : missingHigh;
    const distance = missingLow + missingHigh - jokers;
    const nearness = distance <= 1 ? 0 : distance >= FADE ? FADE - 1 : distance - 1;
    let worth = this.worth[hand[p]] * this.liking[hand[p] * FADE + nearness];
    if (this.profile.judge === 'count') {
      // Tiles that no longer exist must all be jokers.
      let gone = 0;
      for (let i = 0; i < open; i++) gone += Math.max(0, gaps[i] - live[gapKinds[i]]);
      if (gone > have[JOKER] + this.jokersToCome) return 0;
      return worth * this.countOdds(p, have, distance + Math.max(0, gone - have[JOKER]));
    }
    if (jokers === 0) worth *= this.bonus[hand[p]];
    if (distance === 0) return worth;

    // Jokers go where naturals are scarcest.
    for (let j = 0; j < jokers; j++) {
      let worst = -1;
      let most = -1;
      for (let i = 0; i < open; i++) {
        if (gaps[i] === 0) continue;
        const need = gaps[i] / (live[gapKinds[i]] + 0.5);
        if (need > most) {
          most = need;
          worst = i;
        }
      }
      gaps[worst]--;
    }
    let openNow = 0;
    for (let i = 0; i < open; i++) if (gaps[i] > 0) openNow++;

    const { odds } = this;
    const claimable = !hands[hand[p]].concealed;
    let chance = 1;
    if (missingLow > 0) {
      for (let e = start[p], end = start[p + 1]; e < end; e++) {
        const n = low[e] - have[kind[e]];
        if (n > 0) chance *= odds[distance * BLOCK + live[kind[e]] * ROW + n];
      }
    }
    for (let i = 0; i < open; i++) {
      const n = gaps[i];
      if (n === 0) continue;
      const x = claimable ? n : distance;
      let copies = live[gapKinds[i]] + (this.jokersToCome * this.jokerShare[x]) / openNow;
      if (copies > MAX_LIVE - 1) copies = MAX_LIVE - 1;
      const whole = Math.floor(copies);
      const at = x * BLOCK + whole * ROW + n;
      chance *= odds[at] + (odds[at + ROW] - odds[at]) * (copies - whole);
    }
    return worth * chance;
  }

  private countOdds(p: number, have: Uint8Array, distance: number): number {
    const { decay, scarcity } = this.profile;
    let chance = decay ** distance;
    if (scarcity === 0) return chance;
    const { start, kind, low, high } = this.plans;
    for (let e = start[p], end = start[p + 1]; e < end; e++) {
      const k = kind[e];
      if (have[k] < low[e] + high[e] && this.live[k] <= 1) chance *= 1 - scarcity * (this.live[k] === 0 ? 1 : 0.5);
    }
    return chance;
  }

  /** Do these concealed tiles complete a plan? */
  completes(have: Uint8Array): boolean {
    const { count, start, kind, low, high } = this.plans;
    for (let p = 0; p < count; p++) {
      let jokers = have[JOKER];
      for (let e = start[p], end = start[p + 1]; e < end && jokers >= 0; e++) {
        const spare = have[kind[e]] - low[e];
        jokers -= spare < 0 ? Infinity : Math.max(0, high[e] - spare);
      }
      if (jokers >= 0) return true;
    }
    return false;
  }

  /** Plans worth looking at for this rack and for racks that differ by a tile or two. */
  shortlist(have: Uint8Array): Uint32Array {
    const { count } = this.plans;
    const weights = new Float64Array(count);
    let best = 0;
    for (let p = 0; p < count; p++) {
      const w = this.weigh(p, have);
      weights[p] = w;
      if (w > best) best = w;
    }
    const keep: number[] = [];
    if (best > 0) for (let p = 0; p < count; p++) if (weights[p] > best * NEGLIGIBLE) keep.push(p);
    return Uint32Array.from(keep);
  }

  /** Worth of a rack: all plans together, the best ones counting most. */
  score(have: Uint8Array, shortlist: Uint32Array): number {
    let sum = 0;
    for (let i = 0; i < shortlist.length; i++) sum += this.raise(this.weigh(shortlist[i], have));
    return this.lower(sum);
  }

  /** Score of the rack without one tile of each kind (by kind index); NaN for kinds not held. */
  withoutEach(have: Uint8Array, shortlist: Uint32Array): Float64Array {
    const { start, kind, low, high } = this.plans;
    const rack = have.slice();
    let sum = 0;
    /** What the sum loses without the tile. Only plans that use the tile need another look. */
    const loss = new Float64Array(KIND_COUNT);
    for (let i = 0; i < shortlist.length; i++) {
      const p = shortlist[i];
      const w = this.raise(this.weigh(p, have));
      if (w === 0) continue;
      sum += w;
      for (let e = start[p], end = start[p + 1]; e < end; e++) {
        const k = kind[e];
        if (have[k] === 0 || have[k] > low[e] + high[e]) continue;
        rack[k]--;
        loss[k] += w - this.raise(this.weigh(p, rack));
        rack[k]++;
      }
      if (have[JOKER] > 0) {
        rack[JOKER]--;
        loss[JOKER] += w - this.raise(this.weigh(p, rack));
        rack[JOKER]++;
      }
    }
    return loss.map((l, k) => (have[k] === 0 ? NaN : this.lower(Math.max(0, sum - l))));
  }

  private raise(w: number): number {
    const { focus } = this;
    return w === 0 ? 0 : focus === 2 ? w * w : focus === 1 ? w : w ** focus;
  }

  private lower(sum: number): number {
    return this.focus === 2 ? Math.sqrt(sum) : sum ** (1 / this.focus);
  }
}

/** Does any own exposure hold a joker? Then the jokerless bonus is out of reach for now. */
const ownJokers = (view: SeatView): boolean =>
  view.seats[view.seat].exposures.some((e) => e.tiles.some(isJoker));
