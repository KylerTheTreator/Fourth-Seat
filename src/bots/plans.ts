/**
 * The card as flat number arrays, so that thousands of concrete hands can be scored in well under a millisecond.
 *
 * A "plan" is one concrete version of a card hand (all placeholders filled in). For each plan we store what is still
 * to be collected per tile kind: `low` copies for singles and pairs (never jokers) and `high` copies for groups of
 * 3 or more (jokers welcome). Exposed groups are already taken off.
 */
import { expandHand } from '../card';
import type { Card, CardHand } from '../card/types';
import { kindIndex } from '../core';
import type { TileKind } from '../core';

export interface Plans {
  hands: readonly CardHand[];
  count: number;
  /** Index into `hands`, per plan. */
  hand: Uint16Array;
  /** Entries of plan p are start[p] .. start[p + 1]. */
  start: Uint32Array;
  kind: Uint8Array;
  low: Uint8Array;
  high: Uint8Array;
}

/** The part of an exposure that matters for fitting it to a card hand. */
export interface ExposedShape {
  kind: TileKind;
  size: number;
}

/** Plans per card and exposures. The full set (key '') is kept; the small ones after exposures come and go. */
const cache = new WeakMap<Card, Map<string, Plans>>();
const REMEMBERED = 32;

/** Every plan that contains all the exposures as whole groups. With exposures, concealed hands are out. */
export function plansFor(card: Card, exposures: readonly ExposedShape[] = []): Plans {
  let known = cache.get(card);
  if (!known) cache.set(card, (known = new Map()));
  const key = exposures.map((e) => e.kind + e.size).sort().join();
  let plans = known.get(key);
  if (!plans) {
    plans = build(card, exposures);
    if (known.size > REMEMBERED) known.delete([...known.keys()].find((k) => k !== '')!);
    known.set(key, plans);
  }
  return plans;
}

function build(card: Card, exposures: readonly ExposedShape[]): Plans {
  const hand: number[] = [];
  const start = [0];
  const kind: number[] = [];
  const low: number[] = [];
  const high: number[] = [];
  card.hands.forEach((cardHand, h) => {
    if (exposures.length > 0 && !couldHold(cardHand, exposures)) return;
    for (const { groups } of expandHand(cardHand)) {
      const taken: number[] = [];
      const fits = exposures.every((e) => {
        const g = groups.findIndex((group, i) => group.kind === e.kind && group.size === e.size && !taken.includes(i));
        return g >= 0 && taken.push(g) > 0;
      });
      if (!fits) continue;
      const first = kind.length;
      groups.forEach((group, i) => {
        if (taken.includes(i)) return;
        const k = kindIndex(group.kind);
        let e = kind.indexOf(k, first);
        if (e < 0) {
          e = kind.push(k) - 1;
          low.push(0);
          high.push(0);
        }
        (group.size < 3 ? low : high)[e] += group.size;
      });
      hand.push(h);
      start.push(kind.length);
    }
  });
  return {
    hands: card.hands,
    count: hand.length,
    hand: Uint16Array.from(hand),
    start: Uint32Array.from(start),
    kind: Uint8Array.from(kind),
    low: Uint8Array.from(low),
    high: Uint8Array.from(high),
  };
}

/** Cheap first check before trying every version of a hand. */
const couldHold = (hand: CardHand, exposures: readonly ExposedShape[]): boolean =>
  !hand.concealed && exposures.every((e) => hand.groups.some((g) => g.size === e.size));
