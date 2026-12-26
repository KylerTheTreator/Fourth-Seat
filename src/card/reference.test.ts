/**
 * Checks the compiled matcher against a naive reading of the schema and of docs/RULES.md R10.3. Shares no code with it:
 * the only imports from the card module are the functions under test.
 */
import { describe, expect, it } from 'vitest';
import { createRng } from '../core';
import type { TileKind } from '../core';
import { EXAMPLE_CARD } from './fixtures';
import { expandHand, findWinningHands, handsMatchingExposures } from './index';
import { PRACTICE_CARD } from './practiceCard';
import type { CardHand, ExposedGroup } from './types';

interface Group { kind: string; size: number }
type Values = Record<string, string | number>;

const HANDS = [...EXAMPLE_CARD.hands, ...PRACTICE_CARD.hands];
const SUIT: Values = { bam: 'B', crak: 'C', dot: 'D' };
const DRAGON: Values = { red: 'RD', green: 'GD', white: 'WD' };
const SUIT_DRAGON: Values = { B: 'GD', C: 'RD', D: 'WD' }; // R1.3
const copies = (kind: string): number => (kind === 'F' || kind === 'J' ? 8 : 4);
const sum = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);

/** All values of the named variables: different variables never share a value, nor use one that is spelled out. */
function choices(names: string[], pool: (string | number)[], literal: (string | number)[]): Values[] {
  if (names.length === 0) return [{}];
  const [first, ...rest] = names;
  return pool
    .filter((v) => !literal.includes(v))
    .flatMap((v) => choices(rest, pool.filter((p) => p !== v), literal).map((c) => ({ ...c, [first]: v })));
}

function naiveVariants(hand: CardHand): Group[][] {
  const suits: string[] = [], numbers: (string | number)[] = [], winds: string[] = [], dragons: string[] = [];
  for (const { tile } of hand.groups) {
    if ('suit' in tile) suits.push(tile.suit);
    if (tile.t === 'number') numbers.push(typeof tile.n === 'number' ? tile.n : tile.n.v);
    if (tile.t === 'wind') winds.push(tile.wind);
    if (tile.t === 'dragon' && 'dragon' in tile) dragons.push(tile.dragon);
  }
  const vars = (used: (string | number)[], names: string[]) => names.filter((n) => used.includes(n));
  const found = new Map<string, Group[]>();
  for (const s of choices(vars(suits, ['a', 'b', 'c']), ['B', 'C', 'D'], suits.map((x) => SUIT[x])))
    for (const n of choices(vars(numbers, ['x', 'y']), [1, 2, 3, 4, 5, 6, 7, 8, 9], numbers))
      for (const w of choices(vars(winds, ['any1', 'any2', 'any3', 'any4']), ['N', 'E', 'W', 'S'], winds))
        for (const d of choices(vars(dragons, ['any1', 'any2', 'any3']), ['RD', 'GD', 'WD'], dragons.map((x) => DRAGON[x]))) {
          if (hand.numberIn?.x && !hand.numberIn.x.includes(n.x as 1)) continue;
          if (hand.numberIn?.y && !hand.numberIn.y.includes(n.y as 1)) continue;
          const suit = (x: string) => String(s[x] ?? SUIT[x]);
          const groups = hand.groups.map(({ size, tile }): Group => {
            if (tile.t === 'flower') return { size, kind: 'F' };
            if (tile.t === 'zero') return { size, kind: 'WD' }; // R1.4
            if (tile.t === 'wind') return { size, kind: String(w[tile.wind] ?? tile.wind) };
            if (tile.t === 'dragon') {
              return { size, kind: String('suit' in tile ? SUIT_DRAGON[suit(tile.suit)] : d[tile.dragon] ?? DRAGON[tile.dragon]) };
            }
            const value = typeof tile.n === 'number' ? tile.n : Number(n[tile.n.v]) + (tile.n.plus ?? 0);
            return { size, kind: value >= 1 && value <= 9 ? value + suit(tile.suit) : 'off the end' };
          });
          if (groups.some((g) => g.kind === 'off the end') || !possible(groups, new Map(), 8)) continue;
          found.set(keyOf(groups), groups);
        }
  return [...found.values()];
}
const keyOf = (groups: readonly { kind: string; size: number }[]): string => groups.map((g) => `${g.kind}x${g.size}`).sort().join(' ');

/** R10.3 word for word: `gone` = copies that can no longer be had, for these (unexposed) groups. */
function possible(open: Group[], gone: Map<string, number>, jokers: number): boolean {
  let shortfall = 0;
  for (const kind of new Set(open.map((g) => g.kind))) {
    const mine = open.filter((g) => g.kind === kind);
    const small = sum(mine.filter((g) => g.size < 3).map((g) => g.size));
    const large = sum(mine.filter((g) => g.size >= 3).map((g) => g.size));
    const remaining = copies(kind) - (gone.get(kind) ?? 0);
    if (small > 0 && small > remaining) return false;
    shortfall += Math.max(0, large - Math.max(0, remaining - small));
  }
  return shortfall <= jokers;
}

const VARIANTS = new Map(HANDS.map((h) => [h, naiveVariants(h)]));

describe('against a naive reference', () => {
  it('expands every hand to the same versions', () => {
    for (const h of HANDS) {
      expect([h.id, expandHand(h).map((v) => keyOf(v.groups)).sort()]).toEqual([h.id, VARIANTS.get(h)!.map(keyOf).sort()]);
    }
  });

  it('R10.1, R10.3: agrees on which hands exposures and public tiles leave alive', () => {
    const rng = createRng('r10.3');
    const outcome = { dead: 0, alive: 0 };
    for (let i = 0; i < 1500; i++) {
      const variant = rng.pick(VARIANTS.get(rng.pick(PRACTICE_CARD.hands))!);
      const shown = rng.shuffle(variant.filter((g) => g.size >= 3)).slice(0, 1 + rng.int(2));
      if (shown.length === 0) continue;
      const exposures = shown.map((g): ExposedGroup => {
        const size = rng.int(12) === 0 ? 3 + rng.int(4) : g.size;
        const jokers = Math.min(size - 1, Math.max(size - copies(g.kind), rng.int(3)));
        return { kind: g.kind as TileKind, size: size as 3, jokers };
      });
      // Discards that hurt: mostly tiles of this very hand, and jokers. Never more than exist.
      const gone = new Map<string, number>();
      for (const e of exposures) gone.set(e.kind, (gone.get(e.kind) ?? 0) + e.size - e.jokers);
      if ([...gone].some(([kind, n]) => n > copies(kind))) continue;
      const shownJokers = sum(exposures.map((e) => e.jokers));
      const discards: TileKind[] = [];
      for (let n = rng.int(30); n > 0; n--) {
        const kind = rng.int(3) === 0 ? 'J' : rng.pick(variant).kind;
        if ((gone.get(kind) ?? 0) >= copies(kind) - (kind === 'J' ? shownJokers : 0)) continue;
        gone.set(kind, (gone.get(kind) ?? 0) + 1);
        discards.push(kind as TileKind);
      }
      const jokers = 8 - (gone.get('J') ?? 0);
      const alive = PRACTICE_CARD.hands.filter((h) => !h.concealed && VARIANTS.get(h)!.some((groups) => {
        const open = [...groups];
        for (const e of exposures) {
          const at = open.findIndex((g) => g.kind === e.kind && g.size === e.size);
          if (at < 0) return false;
          open.splice(at, 1);
        }
        return possible(open, gone, jokers);
      })).map((h) => h.id);
      expect(handsMatchingExposures(PRACTICE_CARD, exposures, discards)).toEqual(alive);
      outcome[alive.length > 0 ? 'alive' : 'dead']++;
    }
    expect(Math.min(outcome.dead, outcome.alive)).toBeGreaterThan(100);
  });

  it('R9.1: one wrong tile never wins, unless the reference finds another hand', () => {
    const rng = createRng('r9.1');
    const isWin = (tiles: string[]): boolean => HANDS.slice(EXAMPLE_CARD.hands.length).some((h) => VARIANTS.get(h)!.some((groups) => {
      const left = [...tiles];
      const take = (kind: string): boolean => {
        const at = left.indexOf(kind);
        if (at >= 0) left.splice(at, 1);
        return at >= 0;
      };
      for (const g of groups) if (g.size < 3) for (let n = 0; n < g.size; n++) if (!take(g.kind)) return false;
      for (const g of groups) if (g.size >= 3) for (let n = 0; n < g.size; n++) if (!take(g.kind) && !take('J')) return false;
      return true;
    }));
    let wins = 0;
    for (let i = 0; i < 300; i++) {
      const tiles = rng.pick(VARIANTS.get(rng.pick(PRACTICE_CARD.hands))!).flatMap((g) => Array<string>(g.size).fill(g.kind));
      for (let n = rng.int(3); n >= 0; n--) tiles[rng.int(14)] = rng.int(2) ? 'J' : rng.pick(tiles);
      if ([...new Set(tiles)].some((k) => tiles.filter((t) => t === k).length > copies(k))) continue;
      const expected = isWin(tiles);
      expect([tiles, findWinningHands(PRACTICE_CARD, tiles as TileKind[], []).length > 0]).toEqual([tiles, expected]);
      wins += Number(expected);
    }
    expect(wins).toBeGreaterThan(20);
  });
});
