import { describe, expect, it } from 'vitest';
import { EXAMPLE_CARD } from '../card/fixtures';
import { SEATS, isJoker, kindOf, passTarget, perSeat } from '../core';
import type { PerSeat, Seat, TileId } from '../core';
import { movePackets } from './charleston';
import { DEFAULT_RULES, applyAction, createGame, legalActions, pendingSeats, viewFor } from './index';
import type { CharlestonPhase, GameState, HouseRules, PassSelection } from './index';
import { checkInvariants, errorOf, play } from './testing/kit';

const deal = (rules: Partial<HouseRules> = {}, seed = 'charleston'): GameState =>
  createGame({ card: EXAMPLE_CARD, rules: { ...DEFAULT_RULES, ...rules } }, seed);
const naturals = (s: GameState, seat: Seat): TileId[] => s.seats[seat].rack.filter((t) => !isJoker(t));
const own = (s: GameState, seat: Seat, blind: 0 | 1 | 2 | 3 = 0) =>
  ({ type: 'pass', seat, tiles: naturals(s, seat).slice(0, 3 - blind), blind }) as const;
const passAll = (s: GameState, blind: PerSeat<0 | 1 | 2 | 3> = [0, 0, 0, 0]): GameState =>
  play(s, ...SEATS.map((seat) => own(s, seat, blind[seat])));
const toBlindPass = (rules: Partial<HouseRules> = {}): GameState => passAll(passAll(deal(rules)));
const vote = (s: GameState, stop: PerSeat<boolean>): GameState =>
  play(s, ...SEATS.map((seat) => ({ type: 'charlestonVote', seat, stop: stop[seat] }) as const));

describe('deal', () => {
  it('EC-01: 152 tiles, East 14, others 13, wall 99', () => {
    const s = deal();
    expect(s.seats.map((x) => x.rack.length)).toEqual([14, 13, 13, 13]);
    expect(s.wall).toHaveLength(99);
    checkInvariants(s);
    expect(deal({ blanks: 4 }).wall).toHaveLength(103);
    expect(s.log).toHaveLength(1);
  });
  it('is the same for the same seed only', () => {
    expect(deal()).toEqual(deal());
    expect(deal({}, 'other').wall).not.toEqual(deal().wall);
  });
});

describe('passes', () => {
  it('EC-02: rejects a joker', () => {
    const s = deal();
    const seat = SEATS.find((x) => s.seats[x].rack.some(isJoker))!;
    const joker = s.seats[seat].rack.find(isJoker)!;
    expect(errorOf(s, { type: 'pass', seat, tiles: [joker, ...naturals(s, seat).slice(0, 2)], blind: 0 })).toBe('illegal-tile');
    const [l] = legalActions(s, seat);
    expect(l.type === 'pass' && l.tiles.some(isJoker)).toBe(false);
  });
  it('EC-03: rejects 2 or 4 tiles, foreign tiles and repeats', () => {
    const s = deal();
    const mine = naturals(s, 0);
    expect(errorOf(s, { type: 'pass', seat: 0, tiles: mine.slice(0, 2), blind: 0 })).toBe('illegal-tile');
    expect(errorOf(s, { type: 'pass', seat: 0, tiles: mine.slice(0, 4), blind: 0 })).toBe('illegal-tile');
    expect(errorOf(s, { type: 'pass', seat: 0, tiles: naturals(s, 1).slice(0, 3), blind: 0 })).toBe('not-in-rack');
    expect(errorOf(s, { type: 'pass', seat: 0, tiles: [mine[0], mine[0], mine[1]], blind: 0 })).toBe('malformed');
  });
  it('EC-04: right goes to the next seat, and nothing moves before all four have chosen', () => {
    const s = deal();
    const sent = own(s, 0).tiles;
    const three = play(s, own(s, 0), own(s, 1), own(s, 2));
    expect(three.seats).toEqual(s.seats);
    expect(pendingSeats(three)).toEqual([3]);
    expect(errorOf(three, own(s, 0))).toBe('already-submitted');
    const done = passAll(s);
    for (const t of sent) expect(done.seats[1].rack).toContain(t);
    expect(done.phase).toMatchObject({ type: 'charleston', round: 1, direction: 'across', blindAllowed: false });
  });
  it('EC-05: blind only on the last pass of a round, and only when the rule is on', () => {
    const first = deal();
    expect(errorOf(first, own(first, 0, 1))).toBe('illegal-tile');
    const across = passAll(first);
    expect(errorOf(across, own(across, 0, 1))).toBe('illegal-tile');
    const left = passAll(across);
    expect(errorOf(left, own(left, 0, 1))).toBeNull();
    const off = toBlindPass({ blindPass: false });
    expect(errorOf(off, own(off, 0, 1))).toBe('illegal-tile');
  });
});

describe('blind passes', () => {
  it('EC-06: a seat with blind 3 keeps its rack and sees nothing', () => {
    const s = toBlindPass();
    const done = passAll(s, [0, 3, 0, 0]);
    expect(done.seats[1].rack).toEqual(s.seats[1].rack);
    // Left: seat 2 passes to 1, which forwards to 0.
    for (const t of own(s, 2).tiles) expect(done.seats[0].rack).toContain(t);
    const event = done.log.find((e) => e.type === 'charlestonPassed' && e.blind[1] === 3);
    expect(event).toMatchObject({ sent: { 1: [] }, received: { 1: [] } });
  });
  it('EC-07: three seats blind 3: the packet comes back to its owner', () => {
    const s = toBlindPass();
    expect(passAll(s, [3, 3, 0, 3]).seats).toEqual(s.seats);
  });
  it('EC-08: all blind: the smallest blind, then the first seat, must pass 3 own tiles', () => {
    const s = toBlindPass();
    const stuck = passAll(s, [1, 1, 2, 3]);
    expect(stuck.seats).toEqual(s.seats);
    expect((stuck.phase as CharlestonPhase).mustPassOwn).toBe(0);
    expect(pendingSeats(stuck)).toEqual([0]);
    expect(legalActions(stuck, 0)).toMatchObject([{ type: 'pass', maxBlind: 0 }]);
    expect(errorOf(stuck, own(stuck, 0, 1))).toBe('illegal-tile');
    const done = play(stuck, own(stuck, 0));
    expect(done.phase.type).toBe('charlestonVote');
    checkInvariants(done);
    expect((passAll(s, [3, 2, 1, 1]).phase as CharlestonPhase).mustPassOwn).toBe(2);
  });
  it('EC-09: every combination conserves tiles and rack sizes', () => {
    const tiles = perSeat((s) => [s * 10, s * 10 + 1, s * 10 + 2]);
    for (const direction of ['left', 'right'] as const) {
      for (let code = 0; code < 256; code++) {
        const picks = perSeat<PassSelection>((s) => {
          const blind = ((code >> (2 * s)) & 3) as PassSelection['blind'];
          return { tiles: tiles[s].slice(blind), blind };
        });
        if (picks.every((p) => p.blind > 0)) continue;
        const kept = movePackets(picks, direction, `seed${code}`);
        expect(kept.map((k) => k.length)).toEqual(picks.map((p) => p.tiles.length));
        expect(kept.flat().sort()).toEqual(picks.flatMap((p) => p.tiles).sort());
        for (const s of SEATS) {
          const to = passTarget(s, direction);
          if (picks[to].blind === 0 && picks[s].blind === 0) expect(kept[to]).toEqual(picks[s].tiles);
        }
      }
    }
  });
});

describe('vote and second Charleston', () => {
  it('EC-10: one stop vote ends it; votes stay secret until all are in', () => {
    const s = passAll(toBlindPass());
    const partial = play(s, { type: 'charlestonVote', seat: 2, stop: true });
    expect(viewFor(partial, 0).phase).toMatchObject({ ready: [false, false, true, false], mine: null });
    const stopped = vote(s, [false, false, true, false]);
    expect(stopped.phase.type).toBe('courtesy');
    expect(stopped.log.at(-1)).toMatchObject({ type: 'charlestonStopped', by: [2] });
  });
  it('runs left, across, right, then courtesy', () => {
    let s = vote(passAll(toBlindPass()), [false, false, false, false]);
    for (const direction of ['left', 'across', 'right']) {
      expect(s.phase).toMatchObject({ type: 'charleston', round: 2, direction, blindAllowed: direction === 'right' });
      s = passAll(s);
    }
    expect(s.phase.type).toBe('courtesy');
  });
  it('R4.12: no vote with secondCharleston off; no courtesy phase with courtesyPass off', () => {
    expect(passAll(toBlindPass({ secondCharleston: false })).phase.type).toBe('courtesy');
    expect(passAll(toBlindPass({ secondCharleston: false, courtesyPass: false })).phase).toEqual({
      type: 'turn', seat: 0, after: 'deal', drawn: null,
    });
  });
});

describe('courtesy pass', () => {
  const start = (): GameState => passAll(toBlindPass({ secondCharleston: false }));
  const offer = (s: GameState, counts: PerSeat<number>): GameState =>
    play(s, ...SEATS.map((seat) => ({ type: 'courtesy', seat, tiles: naturals(s, seat).slice(0, counts[seat]) }) as const));

  it('EC-11: 3 and 1 trades only the first offered tile', () => {
    const s = start();
    const done = offer(s, [3, 0, 1, 0]);
    expect(done.seats[2].rack).toContain(naturals(s, 0)[0]);
    expect(done.seats[0].rack).toContain(naturals(s, 2)[0]);
    expect(done.seats[0].rack).toContain(naturals(s, 0)[1]);
    expect(done.log.at(-1)).toMatchObject({ type: 'courtesyPassed', counts: [1, 0, 1, 0] });
    expect(done.phase).toMatchObject({ type: 'turn', seat: 0, after: 'deal' });
  });
  it('EC-12: 0 and 3 trades nothing; the other pair still trades', () => {
    const s = start();
    const done = offer(s, [0, 2, 3, 2]);
    expect(done.seats[0]).toEqual(s.seats[0]);
    expect(done.seats[2]).toEqual(s.seats[2]);
    expect(done.seats[1].rack).toContain(naturals(s, 3)[1]);
  });
  it('rejects 4 tiles and jokers', () => {
    const s = start();
    expect(errorOf(s, { type: 'courtesy', seat: 0, tiles: naturals(s, 0).slice(0, 4) })).toBe('illegal-tile');
    const seat = SEATS.find((x) => s.seats[x].rack.some((t) => kindOf(t) === 'J'))!;
    expect(errorOf(s, { type: 'courtesy', seat, tiles: [s.seats[seat].rack.find(isJoker)] })).toBe('illegal-tile');
  });
});

describe('applyAction input', () => {
  it('survives anything and never mutates', () => {
    const s = deal();
    const before = JSON.stringify(s);
    for (const junk of [
      null, undefined, 5, 'x', [], {}, { type: 'nope', seat: 0 }, { type: 'pass' }, { type: 'pass', seat: 9, tiles: [], blind: 0 },
      { type: 'pass', seat: 0, tiles: 'abc', blind: 0 }, { type: 'pass', seat: 0, tiles: [1.5, 2, 3], blind: 0 },
      { type: 'pass', seat: 0, tiles: [], blind: 7 }, { type: 'claim', seat: 0 }, { type: 'claim', seat: 0, claim: { type: 'expose' } },
      { type: 'discard', seat: 0, tile: null }, { type: 'exchangeJoker', seat: 0, tile: 1, owner: 'x', exposureId: 0 },
      { type: 'charlestonVote', seat: 0, stop: 1 }, { type: 'closeCallWindow' }, { type: 'challenge', seat: 0 },
    ]) {
      expect(errorOf(s, junk)).toBe('malformed');
    }
    expect(errorOf(s, { type: 'draw', seat: 0 })).toBe('wrong-phase');
    expect(errorOf(s, { type: 'pass', seat: 0, tiles: [9999, 9998, -4], blind: 0 })).toBe('not-in-rack');
    applyAction(s, own(s, 0));
    expect(JSON.stringify(s)).toBe(before);
  });
});
