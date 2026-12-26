/**
 * Test only: small independent versions of the card functions the engine uses (straight from RULES.md R9.1, R10.3).
 * Written for clarity, not speed. Supports suit a/b/c, number x, any1/any2 dragons, named winds, flowers.
 */
import { SUITS, NUMBERS, DRAGONS, countKinds, copiesOf, dragonKind, kindIndex, matchingDragon, suited, ALL_KINDS } from '../../core';
import type { Suit, TileKind, TileNumber } from '../../core';
import type { Card, CardHand, ConcreteGroup, ExposedGroup, WinMatch } from '../../card/types';

const cache = new WeakMap<CardHand, ConcreteGroup[][]>();

function variants(hand: CardHand): ConcreteGroup[][] {
  const hit = cache.get(hand);
  if (hit) return hit;
  const seen = new Map<string, ConcreteGroup[]>();
  for (const a of SUITS) for (const b of SUITS) for (const c of SUITS) {
    if (a === b || b === c || a === c) continue;
    for (const x of NUMBERS) for (const d1 of DRAGONS) for (const d2 of DRAGONS) {
      if (d1 === d2) continue;
      const suits: Record<string, Suit> = { a, b, c };
      const kinds = hand.groups.map(({ tile: t }): TileKind | null => {
        switch (t.t) {
          case 'flower':
            return 'F';
          case 'zero':
            return 'WD';
          case 'wind':
            return t.wind as TileKind;
          case 'dragon':
            return 'suit' in t
              ? dragonKind(matchingDragon(suits[t.suit] ?? t.suit))
              : dragonKind(t.dragon === 'any1' ? d1 : t.dragon === 'any2' ? d2 : (t.dragon as 'red'));
          case 'number': {
            const n = typeof t.n === 'number' ? t.n : x + (t.n.plus ?? 0);
            return n > 9 ? null : suited(n as TileNumber, suits[t.suit] ?? t.suit);
          }
        }
      });
      if (kinds.includes(null)) continue;
      const v = kinds.map((kind, i) => ({ kind: kind!, size: hand.groups[i].size }));
      seen.set(JSON.stringify(v), v);
    }
  }
  const out = [...seen.values()];
  cache.set(hand, out);
  return out;
}

/** Which group each exposure fills; null if they do not fit. */
function place(groups: ConcreteGroup[], exposures: readonly ExposedGroup[]): Map<number, ExposedGroup> | null {
  const used = new Map<number, ExposedGroup>();
  for (const e of exposures) {
    const i = groups.findIndex((g, at) => !used.has(at) && g.kind === e.kind && g.size === e.size);
    if (i < 0) return null;
    used.set(i, e);
  }
  return used;
}

export function findWinningHands(card: Card, rack: readonly TileKind[], exposures: readonly ExposedGroup[]): WinMatch[] {
  const have = countKinds(rack);
  const jokers = have[kindIndex('J')];
  const wins: WinMatch[] = [];
  for (const hand of card.hands) {
    if (hand.concealed && exposures.length > 0) continue;
    for (const groups of variants(hand)) {
      const used = place(groups, exposures);
      if (!used) continue;
      const small = new Array<number>(ALL_KINDS.length).fill(0);
      const big = new Array<number>(ALL_KINDS.length).fill(0);
      groups.forEach((g, i) => {
        if (!used.has(i)) (g.size < 3 ? small : big)[kindIndex(g.kind)] += g.size;
      });
      let need = 0;
      const ok = ALL_KINDS.every((k, i) => {
        if (k === 'J') return true;
        const spare = have[i] - small[i];
        need += big[i] - spare;
        return spare >= 0 && spare <= big[i];
      });
      if (!ok || need !== jokers) continue;
      wins.push({
        handId: hand.id, section: hand.section, value: hand.value, concealed: hand.concealed,
        groups: groups.map((g, groupIndex) => ({ ...g, groupIndex, jokers: used.get(groupIndex)?.jokers ?? 0, exposed: used.has(groupIndex) })),
        jokers: jokers + exposures.reduce((n, e) => n + e.jokers, 0),
        singlesAndPairs: hand.groups.every((g) => g.size < 3),
      });
      break;
    }
  }
  return wins.sort((a, b) => b.value - a.value);
}

export function handsMatchingExposures(card: Card, exposures: readonly ExposedGroup[], publicTiles?: readonly TileKind[]): string[] {
  const gone = countKinds(publicTiles ?? []);
  for (const e of exposures) if (publicTiles) gone[kindIndex(e.kind)] += e.size - e.jokers;
  const left = (k: TileKind): number => copiesOf(k) - gone[kindIndex(k)];
  const alive = (groups: ConcreteGroup[]): boolean => {
    const used = place(groups, exposures);
    if (!used) return false;
    if (!publicTiles) return true;
    const open = groups.filter((_, i) => !used.has(i));
    let short = 0;
    for (const k of new Set(open.map((g) => g.kind))) {
      const sum = (big: boolean): number => open.filter((g) => g.kind === k && g.size >= 3 === big).reduce((n, g) => n + g.size, 0);
      if (sum(false) > left(k)) return false;
      short += Math.max(0, sum(true) - (left(k) - sum(false)));
    }
    return short <= left('J');
  };
  return card.hands.filter((h) => !h.concealed && variants(h).some(alive)).map((h) => h.id);
}
