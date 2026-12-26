import { describe, expect, it } from 'vitest';
import { createRng } from '../core';
import type { TileKind } from '../core';
import { BUNDLED_CARDS, analyzeCard, expandHand, handNote, handText, isSinglesAndPairs } from './index';
import { PRACTICE_CARD } from './practiceCard';
import { line } from './shorthand';
import { WALL } from './testing';

const HANDS = PRACTICE_CARD.hands;
/** Set VITE_CARD_SIM=2000 to print the balance report used to tune the card. */
const SIM = Number(import.meta.env.VITE_CARD_SIM ?? 0);

describe('practice card', () => {
  it('is the default card with 45-55 hands in the familiar categories', () => {
    expect(BUNDLED_CARDS[0]).toBe(PRACTICE_CARD);
    expect(HANDS.length).toBeGreaterThanOrEqual(45);
    expect(HANDS.length).toBeLessThanOrEqual(55);
    for (const s of PRACTICE_CARD.sections) expect(HANDS.filter((h) => h.section === s.id).length).toBeGreaterThanOrEqual(5);
  });
  it('mixes types and values sensibly', () => {
    const concealed = HANDS.filter((h) => h.concealed).length;
    expect(concealed / HANDS.length).toBeGreaterThan(0.2);
    expect(concealed / HANDS.length).toBeLessThan(0.4);
    for (const h of HANDS) {
      expect(h.value % 5).toBe(0);
      expect(h.value).toBeGreaterThanOrEqual(isSinglesAndPairs(h) ? 50 : 25);
      expect(h.value).toBeLessThanOrEqual(85);
      if (isSinglesAndPairs(h)) expect(h.concealed).toBe(true);
      expect(handText(h)).not.toContain('?');
      expect(handNote(h)).not.toBe('');
    }
  });
  it('has no hand that contains every version of another', () => {
    const keys = HANDS.map((h) => new Set(expandHand(h).map((v) => v.groups.map((g) => g.kind + g.size).sort().join())));
    HANDS.forEach((h, i) => HANDS.forEach((other, j) => {
      if (i !== j) expect([h.id, other.id, [...keys[i]].every((k) => keys[j].has(k))]).toEqual([h.id, other.id, false]);
    }));
  });
  it('shorthand rejects typos', () => {
    expect(() => line('a2')).toThrow();
    expect(() => line('q2*3')).toThrow();
  });
});

/** Deals 4 racks and plays a simple Charleston: everyone passes the 3 tiles their best hands miss least, 6 times. */
function charleston(seed: string): { dealt: TileKind[][]; after: TileKind[][]; wall: TileKind[] } {
  const wall = createRng(seed).shuffle(WALL);
  let racks = [0, 1, 2, 3].map(() => wall.splice(0, 13));
  const dealt = racks.map((r) => [...r]);
  for (const to of [1, 2, 3, 3, 2, 1]) {
    const passes = racks.map((rack) => {
      const top = analyzeCard(PRACTICE_CARD, rack, [], [], { limit: 4 });
      const need = new Map<TileKind, number>();
      top.forEach((a, i) => a.keep.forEach((k) => need.set(k, (need.get(k) ?? 0) + 4 - i)));
      return rack.filter((k) => k !== 'J').sort((a, b) => (need.get(a) ?? 0) - (need.get(b) ?? 0)).slice(0, 3);
    });
    racks = racks.map((rack, seat) => {
      const rest = [...rack];
      for (const k of passes[seat]) rest.splice(rest.indexOf(k), 1);
      return [...rest, ...passes[(seat + 4 - to) % 4]];
    });
  }
  return { dealt, after: racks, wall };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('playability', () => {
  it('a dealt rack has hands within reach, and a Charleston improves it', () => {
    const dealt: number[] = [];
    const after: number[] = [];
    const near: number[] = [];
    for (let i = 0; i < 40; i++) {
      const deal = charleston(`play ${i}`);
      for (const r of deal.dealt) dealt.push(analyzeCard(PRACTICE_CARD, r, [], [], { limit: 1 })[0].distance);
      for (const r of deal.after) {
        const all = analyzeCard(PRACTICE_CARD, r, []);
        after.push(all[0].distance);
        near.push(all.filter((a) => a.distance <= all[0].distance + 1).length);
      }
    }
    expect(mean(dealt)).toBeLessThan(7.5);
    expect(mean(after)).toBeLessThan(mean(dealt) - 1);
    expect(mean(near)).toBeGreaterThan(3);
  });

  it.runIf(SIM > 0)('balance report', { timeout: 3_600_000 }, () => {
    const hist = (xs: number[]) =>
      [...new Set(xs)].sort((a, b) => a - b)
        .map((k) => `${k}: ${((xs.filter((x) => x === k).length / xs.length) * 100).toFixed(1)}%`).join('  ');
    const dealt: number[] = [];
    const after: number[] = [];
    const second: number[] = [];
    const turns: number[] = [];
    const best = new Map(HANDS.map((h) => [h.id, 0]));
    const won = new Map(HANDS.map((h) => [h.id, 0]));
    const reach = new Map(HANDS.map((h) => [h.id, [] as number[]]));
    for (let i = 0; i < SIM; i++) {
      const deal = charleston(`sim ${i}`);
      for (const r of deal.dealt) dealt.push(analyzeCard(PRACTICE_CARD, r, [], [], { limit: 1 })[0].distance);
      deal.after.forEach((r) => {
        const all = analyzeCard(PRACTICE_CARD, r, []);
        after.push(all[0].distance);
        second.push(all.filter((a) => a.distance <= all[0].distance + 1).length);
        best.set(all[0].handId, best.get(all[0].handId)! + 1);
        for (const a of all) reach.get(a.handId)!.push(a.distance);
      });
      // Solitaire from seat 0: a draw each turn, plus one discard that may be called for a group of 3+ of an X hand.
      const rack = [...deal.after[0]];
      const wall = [...deal.wall];
      for (let turn = 1; wall.length > 1; turn++) {
        const pair = wall.splice(0, 2);
        const b = pair[1];
        let done = false;
        for (const [n, t] of pair.entries()) {
          if (n === 1) {
            const [now] = analyzeCard(PRACTICE_CARD, rack, [], [], { limit: 1 });
            const helps = now.needed.some((x) => x.kind === b && x.jokerOk) && !now.concealed;
            if (now.distance > 1 && !helps) continue; // the last tile may be called for any hand
          }
          rack.push(t);
          const [top, next] = analyzeCard(PRACTICE_CARD, rack, [], [], { limit: 2 });
          if (top.distance === 0) {
            won.set(top.handId, won.get(top.handId)! + 1);
            turns.push(turn);
            done = true;
            break;
          }
          const out = top.spare.filter((k) => k !== 'J').find((k) => next.spare.includes(k)) ?? top.spare[0];
          rack.splice(rack.indexOf(out), 1);
        }
        if (done) break;
      }
    }
    const total = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
    const pct = (m: Map<string, number>, id: string) => ((m.get(id)! / total(m)) * 100).toFixed(1).padStart(5);
    console.log(
      [
        `dealt   mean ${mean(dealt).toFixed(2)}  ${hist(dealt)}`,
        `after   mean ${mean(after).toFixed(2)}  ${hist(after)}`,
        `hands within 1 of best: ${mean(second).toFixed(1)}`,
        `solitaire wins ${turns.length}/${SIM}, mean turn ${mean(turns).toFixed(1)}`,
        '  best%  won%  reach  versions',
        ...HANDS.map((h) => `${pct(best, h.id)} ${pct(won, h.id)}  ${mean(reach.get(h.id)!).toFixed(2).padStart(5)}  ${String(expandHand(h).length).padStart(4)}  ${h.concealed ? 'C' : 'X'}${h.value} ${h.id.padEnd(18)} ${handText(h)}  (${handNote(h)})`),
      ].join('\n'),
    );
  });
});
