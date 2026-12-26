/** Every hand of the bundled card can really be won at the table: drawn, claimed, with jokers, and with every legal exposure. */
import { describe, expect, it } from 'vitest';
import { expandHand, isSinglesAndPairs } from '../card';
import type { HandVariant } from '../card';
import { PRACTICE_CARD } from '../card/practiceCard';
import { rackFor } from '../card/testing';
import { createRng, kindOf } from '../core';
import type { TileKind } from '../core';
import type { GameResult, GameState } from './index';
import { checkInvariants, findLegal, play, position, tileOf, tilesOf } from './testing/kit';

const card = PRACTICE_CARD;
const text = (tiles: readonly TileKind[]): string => tiles.join(' ');
/** Real tiles first: the first tile of an exposure is the claimed one. */
const realFirst = (group: readonly TileKind[]): TileKind[] => [...group].sort((a, b) => Number(a === 'J') - Number(b === 'J'));
const without = (tiles: readonly TileKind[], kind: TileKind): TileKind[] => {
  const at = tiles.indexOf(kind);
  return [...tiles.slice(0, at), ...tiles.slice(at + 1)];
};
const won = (s: GameState): Extract<GameResult, { type: 'mahjong' }> => {
  checkInvariants(s);
  if (s.phase.type !== 'gameOver' || s.phase.result.type !== 'mahjong') throw new Error(`no win: ${s.phase.type}`);
  return s.phase.result;
};
/** The payment table of R13, straight from the rules. */
function expectPaid(result: ReturnType<typeof won>, jokers: number, minValue: number): void {
  const { match, score, winner, discarder } = result;
  expect(match.jokers).toBe(jokers);
  const unit = match.value * (jokers === 0 && !match.singlesAndPairs ? 2 : 1);
  expect(unit).toBeGreaterThanOrEqual(minValue); // R9.3: never less than the hand that was built
  score.deltas.forEach((delta, seat) => {
    if (seat === winner) expect(delta).toBe(discarder === null ? 6 * unit : 4 * unit);
    else expect(delta).toBe(discarder === null || seat === discarder ? -2 * unit : -unit);
  });
}

describe.each(card.hands.map((h) => [h.id, h] as const))('%s', (id, hand) => {
  const rng = createRng(`win ${id}`);
  const pairsOnly = isSinglesAndPairs(hand);
  const variants: HandVariant[] = [rng.pick(expandHand(hand)), rng.pick(expandHand(hand))];
  const fewest = variants.map((v) => rackFor(v, rng));
  const jokersIn = (groups: TileKind[][]): number => groups.flat().filter((t) => t === 'J').length;
  const worth = (jokers: number): number => hand.value * (jokers === 0 && !pairsOnly ? 2 : 1);

  it('self-pick with as few jokers as possible', () => {
    const suitedQuint = hand.groups.some((g) => g.size >= 5 && g.tile.t !== 'flower');
    for (const groups of fewest) {
      expect(jokersIn(groups) === 0).toBe(!suitedQuint);
      const s = position({ card, racks: { 0: text(groups.flat()) } });
      expect(findLegal(s, 0, 'mahjong')!.matches.map((m) => m.handId)).toContain(id);
      expectPaid(won(play(s, { type: 'mahjong', seat: 0 })), jokersIn(groups), worth(jokersIn(groups)));
    }
  });

  it.runIf(!pairsOnly)('with as many jokers as fit', () => {
    const groups = rackFor(variants[0], rng, 8);
    const large = hand.groups.reduce((n, g) => n + (g.size >= 3 ? g.size : 0), 0);
    expect(jokersIn(groups)).toBe(Math.min(8, large));
    expectPaid(won(play(position({ card, racks: { 0: text(groups.flat()) } }), { type: 'mahjong', seat: 0 })), jokersIn(groups), hand.value);
  });

  it('on any discard it needs, single or pair included', () => {
    const tiles = fewest[0].flat();
    for (const last of new Set(tiles)) {
      if (last === 'J') continue;
      let s = position({ card, racks: { 0: last, 2: text(without(tiles, last)) } });
      s = play(s, { type: 'discard', seat: 0, tile: tileOf(s, 0, last) }, { type: 'claim', seat: 2, claim: { type: 'mahjong' } });
      const result = won(s);
      expect(kindOf(result.winningTile!)).toBe(last);
      expect(result).toMatchObject({ winner: 2, discarder: 0, selfDrawn: false });
      expectPaid(result, jokersIn(fewest[0]), worth(jokersIn(fewest[0])));
    }
  });

  it.runIf(!hand.concealed)('with every group of 3 or more called in turn', () => {
    const groups = rackFor(variants[1], rng, 2).map(realFirst);
    const callable = groups.map((_, i) => i).filter((i) => groups[i].length >= 3 && groups[i][0] !== 'J');
    for (const last of callable) {
      const shown = callable.filter((i) => i !== last);
      const [claimed, ...own] = groups[last];
      const kept = groups.filter((_, i) => i !== last && !shown.includes(i)).flat();
      let s = position({
        card, racks: { 3: claimed, 1: text([...own, ...kept]) }, seat: 3, exposures: { 1: shown.map((i) => text(groups[i])) },
      });
      s = play(s, { type: 'discard', seat: 3, tile: tileOf(s, 3, claimed) });
      const legal = findLegal(s, 1, 'claim')!;
      expect(legal.mahjong!.map((m) => m.handId)).toContain(id);
      if (kept.length === 0) s = play(s, { type: 'claim', seat: 1, claim: { type: 'mahjong' } });
      else {
        expect(legal.exposures.find((o) => o.size === groups[last].length)!.fitsCard).toBe(true);
        s = play(s, { type: 'claim', seat: 1, claim: { type: 'expose', tiles: tilesOf(s, 1, text(own)) } });
        expect(s.seats[1].dead).toBeNull();
        s = play(s, { type: 'mahjong', seat: 1 });
      }
      const result = won(s);
      expect(result).toMatchObject({ winner: 1, discarder: 3 });
      expectPaid(result, jokersIn(groups), worth(jokersIn(groups)));
    }
  });

  it('never with a joker for a single or half a pair', () => {
    const small = variants[0].groups.filter((g) => g.size < 3);
    for (const { kind } of small) {
      const rack = [...without(fewest[0].flat(), kind), 'J' as const];
      if (rack.filter((t) => t === 'J').length > 8) continue;
      const s = position({ card, racks: { 0: text(rack) } });
      const matches = findLegal(s, 0, 'mahjong')?.matches ?? [];
      for (const m of matches) for (const g of m.groups) if (g.size < 3) expect(g.jokers).toBe(0);
      const inLarge = variants[0].groups.some((g) => g.size >= 3 && g.kind === kind);
      if (!inLarge) expect(matches.map((m) => m.handId)).not.toContain(id);
    }
  });
});
