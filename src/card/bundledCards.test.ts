/** The Starter and Challenge cards keep their promises, and every hand can really be won through the engine. */
import { describe, expect, it } from 'vitest';
import { createRng, kindOf } from '../core';
import type { TileKind } from '../core';
import type { GameResult, GameState } from '../engine';
import { checkInvariants, findLegal, play, position, tileOf, tilesOf } from '../engine/testing/kit';
import { CHALLENGE_CARD } from './challengeCard';
import { handSignature } from './compile';
import { BUNDLED_CARDS, expandHand, handNote, handText, isSinglesAndPairs, validateCard } from './index';
import type { Card, CardHand } from './index';
import { STARTER_CARD } from './starterCard';
import { rackFor } from './testing';

const concealed = (card: Card): number => card.hands.filter((h) => h.concealed).length;
const pairs = (hand: CardHand): number => hand.groups.filter((g) => g.size === 2 && g.tile.t !== 'flower').length;

describe('bundled cards', () => {
  it('come after the practice card, with ids and names of their own', () => {
    expect(BUNDLED_CARDS.map((c) => c.id)).toEqual(['bundled:practice', 'bundled:starter', 'bundled:challenge']);
    expect(new Set(BUNDLED_CARDS.map((c) => c.name)).size).toBe(BUNDLED_CARDS.length);
  });

  it.each([STARTER_CARD, CHALLENGE_CARD].map((c) => [c.name, c] as const))('%s is valid, without warnings', (_name, card) => {
    expect(validateCard(card)).toEqual({ ok: true, card, issues: [] });
    for (const s of card.sections) expect(card.hands.filter((h) => h.section === s.id).length).toBeGreaterThanOrEqual(3);
    for (const h of card.hands) {
      expect(h.value % 5).toBe(0);
      expect(handText(h)).not.toContain('?');
      expect(handNote(h).length).toBeLessThanOrEqual(100);
      if (isSinglesAndPairs(h)) expect(h.concealed).toBe(true);
    }
  });

  it.each([STARTER_CARD, CHALLENGE_CARD].map((c) => [c.name, c] as const))('%s: no hand is a special case of another', (_name, card) => {
    const keys = card.hands.map((h) => new Set(expandHand(h).map((v) => v.groups.map((g) => g.kind + g.size).sort().join())));
    card.hands.forEach((h, i) => card.hands.forEach((other, j) => {
      if (i !== j) expect([h.id, other.id, [...keys[i]].every((k) => keys[j].has(k))]).toEqual([h.id, other.id, false]);
    }));
  });

  it('share no hand with each other', () => {
    const all = BUNDLED_CARDS.flatMap((c) => c.hands);
    const seen = new Map<string, string>();
    for (const h of all) {
      const signature = handSignature(h);
      expect([h.id, seen.get(signature)]).toEqual([h.id, undefined]);
      seen.set(signature, h.id);
    }
  });

  it('Starter Card is small and simple', () => {
    const { hands } = STARTER_CARD;
    expect(hands.length).toBeGreaterThanOrEqual(18);
    expect(hands.length).toBeLessThanOrEqual(22);
    expect(concealed(STARTER_CARD)).toBeLessThanOrEqual(2);
    for (const h of hands) {
      expect(h.value).toBeGreaterThanOrEqual(25);
      expect(h.value).toBeLessThanOrEqual(35);
      expect(pairs(h)).toBeLessThanOrEqual(1);
      for (const g of h.groups) {
        if (g.tile.t === 'flower') continue;
        expect(g.size).toBeGreaterThanOrEqual(2);
        expect(g.size).toBeLessThanOrEqual(4);
      }
    }
  });

  it('Challenge Card is large and hard', () => {
    const { hands } = CHALLENGE_CARD;
    expect(hands.length).toBeGreaterThanOrEqual(45);
    expect(hands.length).toBeLessThanOrEqual(55);
    expect(concealed(CHALLENGE_CARD) / hands.length).toBeGreaterThan(0.4);
    expect(hands.filter((h) => h.groups.some((g) => g.size >= 5 && g.tile.t !== 'flower')).length).toBeGreaterThanOrEqual(4);
    for (const h of hands) {
      expect(h.value).toBeGreaterThanOrEqual(isSinglesAndPairs(h) ? 50 : 25);
      expect(h.value).toBeLessThanOrEqual(75);
    }
  });
});

// ───────────────────────────── Every hand at the table; the same checks as src/engine/practiceCard.test.ts

const text = (tiles: readonly TileKind[]): string => tiles.join(' ');
/** Real tiles first: the first tile of an exposure is the claimed one. */
const realFirst = (group: readonly TileKind[]): TileKind[] => [...group].sort((a, b) => Number(a === 'J') - Number(b === 'J'));
const without = (tiles: readonly TileKind[], kind: TileKind): TileKind[] => {
  const at = tiles.indexOf(kind);
  return [...tiles.slice(0, at), ...tiles.slice(at + 1)];
};
const jokersIn = (groups: TileKind[][]): number => groups.flat().filter((t) => t === 'J').length;

function won(s: GameState): Extract<GameResult, { type: 'mahjong' }> {
  checkInvariants(s);
  if (s.phase.type !== 'gameOver' || s.phase.result.type !== 'mahjong') throw new Error(`no win: ${s.phase.type}`);
  return s.phase.result;
}

/** The payment table of R13, straight from the rules; the player never gets less than the hand that was built. */
function expectPaid(result: ReturnType<typeof won>, jokers: number, hand: CardHand): void {
  const { match, score, winner, discarder } = result;
  expect(match.jokers).toBe(jokers);
  const unit = match.value * (jokers === 0 && !match.singlesAndPairs ? 2 : 1);
  expect(unit).toBeGreaterThanOrEqual(hand.value * (jokers === 0 && !isSinglesAndPairs(hand) ? 2 : 1));
  score.deltas.forEach((delta, seat) => {
    if (seat === winner) expect(delta).toBe(discarder === null ? 6 * unit : 4 * unit);
    else expect(delta).toBe(discarder === null || seat === discarder ? -2 * unit : -unit);
  });
}

const HANDS = [STARTER_CARD, CHALLENGE_CARD].flatMap((card) => card.hands.map((h) => [`${card.name}: ${h.id}`, card, h] as const));

describe.each(HANDS)('%s', (_name, card, hand) => {
  const rng = createRng(`win ${card.id} ${hand.id}`);
  const variants = [rng.pick(expandHand(hand)), rng.pick(expandHand(hand))];
  const fewest = variants.map((v) => rackFor(v, rng));

  it('wins by self-pick, with few and with many jokers', () => {
    const racks = isSinglesAndPairs(hand) ? fewest : [...fewest, rackFor(variants[0], rng, 8)];
    for (const groups of racks) {
      const s = position({ card, racks: { 0: text(groups.flat()) } });
      expect(findLegal(s, 0, 'mahjong')!.matches.map((m) => m.handId)).toContain(hand.id);
      expectPaid(won(play(s, { type: 'mahjong', seat: 0 })), jokersIn(groups), hand);
    }
  });

  it('wins on any discard it needs', () => {
    const tiles = fewest[0].flat();
    for (const last of new Set(tiles)) {
      if (last === 'J') continue;
      let s = position({ card, racks: { 0: last, 2: text(without(tiles, last)) } });
      s = play(s, { type: 'discard', seat: 0, tile: tileOf(s, 0, last) }, { type: 'claim', seat: 2, claim: { type: 'mahjong' } });
      const result = won(s);
      expect(kindOf(result.winningTile!)).toBe(last);
      expect(result).toMatchObject({ winner: 2, discarder: 0, selfDrawn: false });
      expectPaid(result, jokersIn(fewest[0]), hand);
    }
  });

  it.runIf(!hand.concealed)('wins with every group of 3 or more called in turn', () => {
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
      expect(legal.mahjong!.map((m) => m.handId)).toContain(hand.id);
      if (kept.length === 0) s = play(s, { type: 'claim', seat: 1, claim: { type: 'mahjong' } });
      else {
        expect(legal.exposures.find((o) => o.size === groups[last].length)!.fitsCard).toBe(true);
        s = play(s, { type: 'claim', seat: 1, claim: { type: 'expose', tiles: tilesOf(s, 1, text(own)) } });
        expect(s.seats[1].dead).toBeNull();
        s = play(s, { type: 'mahjong', seat: 1 });
      }
      expect(won(s)).toMatchObject({ winner: 1, discarder: 3 });
      expectPaid(won(s), jokersIn(groups), hand);
    }
  });
});
