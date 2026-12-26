/** Properties every hand of every shipped card must have, checked with seeded random variants and racks. */
import { describe, expect, it } from 'vitest';
import { countKinds, createRng, kindIndex } from '../core';
import type { TileKind } from '../core';
import { EXAMPLE_CARD } from './fixtures';
import { BUNDLED_CARDS, analyzeCard, analyzeHand, expandHand, findWinningHands, handsMatchingExposures, winningTiles } from './index';
import { WALL, card, count, rackFor, slowDistance } from './testing';
import type { CardHand, ExposedGroup, GroupSize } from './types';

const CARDS = [...new Set([EXAMPLE_CARD, ...BUNDLED_CARDS])];
const HANDS = CARDS.flatMap((c) => c.hands.map((h): [string, CardHand] => [`${c.id} ${h.id}`, h]));
const ROUNDS = 12;

const wins = (hand: CardHand, tiles: TileKind[], exposures: ExposedGroup[] = []) =>
  findWinningHands(card(hand), tiles, exposures);
const expose = (group: TileKind[], kind: TileKind): ExposedGroup => ({
  kind, size: group.length as ExposedGroup['size'], jokers: count(group, 'J'),
});

describe.each(HANDS)('%s', (id, hand) => {
  const variants = expandHand(hand);

  it('wins with random variants, with and without jokers, and one tile short is one away', () => {
    const rng = createRng(id);
    for (let i = 0; i < ROUNDS; i++) {
      const variant = rng.pick(variants);
      const groups = rackFor(variant, rng, i % 6);
      const rack = rng.shuffle(groups.flat());
      const [win] = wins(hand, rack);
      expect(win).toBeDefined();
      expect(win.jokers).toBe(count(rack, 'J'));
      for (const g of win.groups) if (g.size < 3) expect(g.jokers).toBe(0);
      expect(analyzeHand(hand, rack, [])).toMatchObject({ possible: true, distance: 0, needed: [], improves: [], spare: [] });

      const gone = rack.pop()!;
      expect(analyzeHand(hand, rack, [])).toMatchObject({ possible: true, distance: 1 });
      const waits = winningTiles(card(hand), rack, []);
      expect(waits).toContain(gone);
      for (const t of WALL.filter((k, n) => WALL.indexOf(k) === n)) {
        if (count(rack, t) < count(WALL, t)) expect(wins(hand, [...rack, t]).length > 0).toBe(waits.includes(t));
      }
    }
  });

  it('never wins with a joker in place of a single or pair tile', () => {
    const rng = createRng(`${id} low`);
    for (let i = 0; i < ROUNDS; i++) {
      const variant = rng.pick(variants);
      const groups = rackFor(variant, rng);
      const low = groups.filter((g) => g.length < 3);
      if (low.length === 0 || count(groups.flat(), 'J') === 8) return;
      const kind = rng.pick(low)[0];
      // Take the tile out of every group, so no natural is left over to cover the pair.
      const need = variant.groups.filter((g) => g.kind === kind && g.size < 3).reduce((n, g) => n + g.size, 0);
      const rack = groups.flat();
      while (count(rack, kind) >= need) rack[rack.indexOf(kind)] = 'J';
      if (count(rack, 'J') > 8) continue;
      expect(slowDistance(variants, rack)).toBe(analyzeHand(hand, rack, []).distance);
      expect(wins(hand, rack).length > 0).toBe(slowDistance(variants, rack) === 0);
      if (variants.length === 1) expect(wins(hand, rack)).toEqual([]);
    }
  });

  it('handles exposures', () => {
    const rng = createRng(`${id} exposed`);
    for (let i = 0; i < ROUNDS; i++) {
      const variant = rng.pick(variants);
      const groups = rackFor(variant, rng, i % 4);
      const big = groups.map((_, g) => g).filter((g) => groups[g].length >= 3);
      if (big.length === 0) return;
      const shown = rng.shuffle(big).slice(0, 1 + rng.int(big.length));
      const exposures = shown.map((g) => expose(groups[g], variant.groups[g].kind));
      const rack = groups.filter((_, g) => !shown.includes(g)).flat();
      if (hand.concealed) {
        expect(wins(hand, rack, exposures)).toEqual([]);
        expect(analyzeHand(hand, rack, exposures)).toMatchObject({ possible: false, blockedBy: 'concealed' });
        expect(handsMatchingExposures(card(hand), exposures)).toEqual([]);
        continue;
      }
      const [win] = wins(hand, rack, exposures);
      expect(win.groups.filter((g) => g.exposed)).toHaveLength(shown.length);
      expect(win.jokers).toBe(count(groups.flat(), 'J'));
      expect(analyzeHand(hand, rack, exposures)).toMatchObject({ possible: true, distance: 0 });
      expect(handsMatchingExposures(card(hand), exposures, [])).toEqual([hand.id]);
      // The same tiles in a group size no variant has.
      const sizes = new Set<GroupSize>(variants.flatMap((v) => v.groups.filter((g) => g.kind === exposures[0].kind).map((g) => g.size)));
      const wrong = ([3, 4, 5, 6] as const).find((s) => !sizes.has(s));
      if (wrong) {
        expect(handsMatchingExposures(card(hand), [{ ...exposures[0], size: wrong, jokers: 0 }])).toEqual([]);
        expect(analyzeHand(hand, [], [{ ...exposures[0], size: wrong, jokers: 0 }]).blockedBy).toBe('exposures');
      }
    }
  });
});

describe('analyzer against a slow reference', () => {
  it.each(CARDS.map((c) => [c.id, c] as const))('%s', { timeout: 60_000 }, (id, c) => {
    const rng = createRng(`slow ${id}`);
    for (let i = 0; i < 40; i++) {
      // Biased racks: half the tiles come from a real hand, so that small distances appear too.
      const wall = rng.shuffle(WALL);
      const groups = rackFor(rng.pick(expandHand(rng.pick(c.hands))), rng, rng.int(3));
      const start = rng.shuffle(groups.flat()).slice(0, rng.int(13));
      const taken = countKinds(start);
      const rest = wall.filter((t) => (taken[kindIndex(t)] > 0 ? (taken[kindIndex(t)]--, false) : true));
      const rack = [...start, ...rest.splice(0, 14 - start.length)];
      const dead = rest.splice(0, rng.int(60));
      const all = analyzeCard(c, rack, []);
      expect(all).toHaveLength(c.hands.length);
      for (let n = 1; n < all.length; n++) expect(all[n].distance).toBeGreaterThanOrEqual(all[n - 1].distance);
      for (const a of all) {
        const hand = c.hands.find((h) => h.id === a.handId)!;
        expect(a.distance).toBe(slowDistance(expandHand(hand), rack));
        expect(a).toEqual(analyzeHand(hand, rack, []));
        expect(a.needed.reduce((n, x) => n + x.count, 0)).toBe(a.distance);
        expect(a.keep).toHaveLength(14 - a.distance);
        expect([...a.keep, ...a.spare].sort()).toEqual([...rack].sort());
        // Adding an improving tile brings the hand exactly one closer; any other tile does not help this variant.
        for (const k of a.improves!) expect(slowDistance([a.variant!], [...rack, k])).toBe(a.distance - 1);
        for (const k of rack) if (!a.improves!.includes(k)) expect(slowDistance([a.variant!], [...rack, k])).toBe(a.distance);

        const later = analyzeHand(hand, rack, [], dead);
        if (later.possible) {
          expect(later.distance).toBeGreaterThanOrEqual(a.distance);
          for (const need of later.needed) if (!need.jokerOk) expect(need.live).toBeGreaterThanOrEqual(need.count);
        } else expect(later.blockedBy).toBe('tiles');
      }
    }
  });
});
