import { describe, expect, it } from 'vitest';
import { EXAMPLE_CARD, PAIRS_HAND, RUN_HAND } from '../card/fixtures';
import type { Card, CardHand } from '../card';
import { SEATS, isJoker, kindOf } from '../core';
import type { Seat } from '../core';
import { applyAction, legalActions, pendingSeats, scoreWin, viewFor } from './index';
import type { Action, CallWindowPhase, GameResult, GameState } from './index';
import { checkInvariants, errorOf, findLegal, nobody, play, position, tileOf, tilesOf } from './testing/kit';

// Example card: FF 222 444 666 888 (X 25) · 1111 22 3333 DDDD run (X 30) · NEWS 11 11 11 DD DD (C 50)
const EVENS_13 = 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B'; // needs 8B
const PAIRS_13 = 'N E W S 7B 7B 7C 7C 7D 7D RD RD WD'; // needs WD (pair)

const throwTile = (s: GameState, seat: Seat, kind: string): GameState => play(s, { type: 'discard', seat, tile: tileOf(s, seat, kind) });
const say = (seat: Seat, type: 'pass' | 'mahjong'): Action => ({ type: 'claim', seat, claim: { type } });
const call = (s: GameState, seat: Seat, tiles: string): Action => ({ type: 'claim', seat, claim: { type: 'expose', tiles: tilesOf(s, seat, tiles) } });
const resultOf = (s: GameState): Extract<GameResult, { type: 'mahjong' }> => {
  if (s.phase.type !== 'gameOver' || s.phase.result.type !== 'mahjong') throw new Error(`no win: ${s.phase.type}`);
  return s.phase.result;
};
const withHands = (...hands: CardHand[]): Card => ({ ...EXAMPLE_CARD, id: 'test', hands });

describe('refusals', () => {
  it('tells a late player so in plain words', () => {
    const s = throwTile(position({ racks: { 0: '1D' } }), 0, '1D');
    const said = (action: unknown): string => {
      const result = applyAction(s, action as Action);
      return result.ok ? 'accepted' : result.error.message;
    };
    expect(said({ type: 'draw', seat: 1 })).toBe('It is too late for that now.');
    expect(said({ type: 'closeCallWindow', tile: 0 })).toBe('Too late: that discard can no longer be called.');
    expect(said({ type: 'dance', seat: 1 })).toBe('That move did not work. Please try again.');
  });
});

describe('call window', () => {
  it('opens after every normal discard, even when nobody can use it', () => {
    const s = throwTile(position({ racks: { 0: '1D' } }), 0, '1D');
    expect(s.phase).toMatchObject({ type: 'callWindow', eligible: [] });
    expect(pendingSeats(s)).toEqual([]);
    expect(viewFor(s, 1).legal).toEqual([]);
    expect(errorOf(s, say(1, 'pass'))).toBe('illegal-claim');
    expect(errorOf(s, { type: 'closeCallWindow', tile: 0 })).toBe('wrong-phase');
    expect(nobody(s).phase).toEqual({ type: 'draw', seat: 1 });
  });
  it('EC-14: a discarded joker is dead and the next player draws', () => {
    const s = throwTile(position({ racks: { 0: 'J', 1: 'J J' } }), 0, 'J');
    expect(s.phase).toEqual({ type: 'draw', seat: 1 });
  });
  it('EC-15: no call for a pair that does not complete the hand', () => {
    const s = throwTile(position({ racks: { 0: '1D', 1: '1D' } }), 0, '1D');
    expect((s.phase as CallWindowPhase).eligible).toEqual([]);
    const t = throwTile(position({ racks: { 0: '1D', 1: '1D 1D' } }), 0, '1D');
    expect(errorOf(t, call(t, 1, '1D'))).toBe('illegal-claim');
    expect(findLegal(t, 1, 'claim')!.mahjong).toBeNull();
    expect(errorOf(t, say(1, 'mahjong'))).toBe('not-mahjong');
  });
  it('EC-16: a pair may be claimed for Mahjong, also with a concealed hand', () => {
    const s = play(throwTile(position({ racks: { 0: 'WD', 1: PAIRS_13 } }), 0, 'WD'), say(1, 'mahjong'));
    expect(resultOf(s)).toMatchObject({ winner: 1, discarder: 0, selfDrawn: false, match: { handId: 'news-pairs' } });
    checkInvariants(s);
  });
  it('EC-17: two jokers and the discard make a pung', () => {
    const s = throwTile(position({ racks: { 0: '4B', 1: 'J J' } }), 0, '4B');
    expect(findLegal(s, 1, 'claim')!.exposures).toMatchObject([{ kind: '4B', size: 3, jokers: 2, fitsCard: true }]);
    const t = play(s, call(s, 1, 'J J'));
    expect(t.seats[1].exposures[0]).toMatchObject({ kind: '4B', from: 0 });
    expect(t.phase).toEqual({ type: 'turn', seat: 1, after: 'call', drawn: null });
  });
  it('EC-18: a quint of 3B needs a joker', () => {
    const without = throwTile(position({ racks: { 0: '3B', 1: '3B 3B 3B' } }), 0, '3B');
    expect(findLegal(without, 1, 'claim')!.exposures.map((o) => o.size)).toEqual([3, 4]);
    const withJoker = throwTile(position({ racks: { 0: '3B', 1: '3B 3B 3B J' } }), 0, '3B');
    expect(findLegal(withJoker, 1, 'claim')!.exposures.map((o) => [o.size, o.jokers])).toEqual([[3, 0], [4, 0], [5, 1]]);
    expect(errorOf(withJoker, call(withJoker, 1, '3B J'))).toBeNull(); // R6.8: any mix
  });
  it('EC-19: a sextet of flowers without jokers', () => {
    const s = throwTile(position({ racks: { 0: 'F', 1: 'F F F F F' }, rules: { deadHandMode: 'manual' } }), 0, 'F');
    const t = play(s, call(s, 1, 'F F F F F'));
    expect(t.seats[1].exposures[0].tiles).toHaveLength(6);
    checkInvariants(t);
  });
  it('EC-20: Mahjong beats an exposure and losing claims move nothing', () => {
    const s = throwTile(position({ seat: 1, racks: { 1: '8B', 2: '8B 8B', 3: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B J J' } }), 1, '8B');
    expect(pendingSeats(s)).toEqual([2, 3]);
    const waiting = play(s, call(s, 2, '8B 8B'));
    expect(waiting.phase.type).toBe('callWindow');
    const done = play(waiting, say(3, 'mahjong'));
    expect(resultOf(done).winner).toBe(3);
    expect(done.seats[2]).toEqual(s.seats[2]);
  });
  it('EC-21: two Mahjong claims: the nearer seat wins whatever the order of answers', () => {
    const card = withHands(EXAMPLE_CARD.hands[0], PAIRS_HAND);
    const s = throwTile(
      position({ card, seat: 1, racks: { 1: 'WD', 3: PAIRS_13, 0: 'N E W S 5B 5B 5C 5C 5D 5D GD GD WD' } }), 1, 'WD');
    const far = play(s, say(0, 'mahjong'));
    expect(far.phase.type).toBe('callWindow');
    expect(resultOf(play(far, say(3, 'mahjong'))).winner).toBe(3);
    expect(resultOf(play(s, say(3, 'mahjong'))).winner).toBe(3); // no need to wait for East
    expect(resultOf(play(far, say(3, 'pass'))).winner).toBe(0);
  });
  it('EC-22: two pungs: the nearer seat wins', () => {
    const s = throwTile(position({ seat: 1, racks: { 1: '4B', 0: '4B 4B', 2: 'J J' } }), 1, '4B');
    expect(play(s, call(s, 0, '4B 4B'), call(s, 2, 'J J')).phase).toMatchObject({ type: 'turn', seat: 2 });
    expect(play(s, call(s, 2, 'J J')).phase).toMatchObject({ type: 'turn', seat: 2 }); // East cannot win, so it is over
  });
  it('EC-23, EC-24: a claim skips players; only the current discard can be claimed', () => {
    let s = throwTile(position({ racks: { 0: '4B', 2: '4B 4B 1D' } }), 0, '4B');
    s = play(s, call(s, 2, '4B 4B'));
    expect(s.discards[0].claimedBy).toBe(2);
    expect(errorOf(s, { type: 'draw', seat: 2 })).toBe('wrong-phase');
    expect(errorOf(s, say(1, 'pass'))).toBe('wrong-phase');
    s = nobody(throwTile(s, 2, '1D'));
    expect(s.phase).toEqual({ type: 'draw', seat: 3 });
    expect(errorOf(s, call(s, 1, ''))).toBe('wrong-phase');
  });
  it('EC-25: closing the window counts as a pass, but keeps claims already made', () => {
    const s = throwTile(position({ seat: 1, racks: { 1: '8B', 2: '8B 8B', 3: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B J J' } }), 1, '8B');
    expect(nobody(s).phase).toEqual({ type: 'draw', seat: 2 });
    expect(nobody(play(s, call(s, 2, '8B 8B'))).phase).toMatchObject({ type: 'turn', seat: 2, after: 'call' });
  });
  it('R6.17: answers are final and hidden from the others', () => {
    const s = throwTile(position({ seat: 1, racks: { 1: '8B', 2: '8B 8B', 3: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B J J' } }), 1, '8B');
    const t = play(s, call(s, 2, '8B 8B'));
    expect(errorOf(t, say(2, 'pass'))).toBe('already-submitted');
    expect(viewFor(t, 3)).toEqual(viewFor(s, 3));
    expect(viewFor(t, 2)).toMatchObject({ legal: [], phase: { mine: { type: 'expose' } } });
  });
  it('EC-27: a concealed hand may be completed by claiming a pung', () => {
    const card = withHands({ ...EXAMPLE_CARD.hands[0], concealed: true });
    const s = throwTile(position({ card, racks: { 0: '8B', 1: EVENS_13 } }), 0, '8B');
    expect(findLegal(s, 1, 'claim')!.exposures[0].fitsCard).toBe(false);
    expect(resultOf(play(s, say(1, 'mahjong'))).match.concealed).toBe(true);
  });
  it('never lets a claim use up the rack, so there is always a discard', () => {
    const s = throwTile(
      position({ racks: { 0: 'F', 1: 'F F' }, exposures: { 1: ['1B 1B 1B 1B', '9C 9C 9C 9C', '5D 5D 5D'] }, rules: { deadHandMode: 'manual' } }),
      0, 'F');
    expect((s.phase as CallWindowPhase).eligible).toEqual([]);
  });
});

describe('joker exchange', () => {
  it('EC-29: only on your own turn, after drawing', () => {
    const s = position({ racks: { 0: '1D', 1: '4B' }, exposures: { 2: ['4B 4B J'] } });
    const swap: Action = { type: 'exchangeJoker', seat: 1, tile: tileOf(s, 1, '4B'), owner: 2, exposureId: 0 };
    expect(errorOf(s, swap)).toBe('not-your-turn');
    const mine = nobody(throwTile(s, 0, '1D'));
    expect(errorOf(mine, swap)).toBe('wrong-phase');
    const drawn = play(mine, { type: 'draw', seat: 1 });
    expect(findLegal(drawn, 1, 'exchangeJoker')!.options).toEqual([{ tile: swap.tile, owner: 2, exposureId: 0 }]);
    const done = play(drawn, swap);
    expect(done.seats[2].exposures[0].tiles.some(isJoker)).toBe(false);
    expect(done.seats[1].rack.some(isJoker)).toBe(true);
    checkInvariants(done);
  });
  it('EC-30: the tile must match the exposure', () => {
    const s = position({ racks: { 0: '5B' }, exposures: { 1: ['5C 5C J'] } });
    expect(errorOf(s, { type: 'exchangeJoker', seat: 0, tile: tileOf(s, 0, '5B'), owner: 1, exposureId: 0 })).toBe('illegal-exchange');
    expect(errorOf(s, { type: 'exchangeJoker', seat: 0, tile: tileOf(s, 0, '5B'), owner: 1, exposureId: 7 })).toBe('illegal-exchange');
  });
  it('EC-31: several exchanges in one turn, also from your own exposure', () => {
    const s = position({ racks: { 0: '4B 2B' }, exposures: { 0: ['4B 4B J'], 3: ['2B J 2B'] } });
    const t = play(
      s,
      { type: 'exchangeJoker', seat: 0, tile: tileOf(s, 0, '4B'), owner: 0, exposureId: 0 },
      { type: 'exchangeJoker', seat: 0, tile: tileOf(s, 0, '2B'), owner: 3, exposureId: 1 },
    );
    expect(t.seats[0].rack.filter(isJoker)).toHaveLength(2);
    expect(findLegal(t, 0, 'exchangeJoker')).toBeUndefined();
  });
  it('EC-32: an exchange that completes the hand is a self-pick', () => {
    // East holds 4B for the joker that completes 888.
    const s = position({ racks: { 0: 'F F 2B 2B 2B 6B 6B 6B 8B 8B 4D' }, exposures: { 0: ['4B 4B 4B'], 1: ['4D 4D J'] } });
    expect(findLegal(s, 0, 'mahjong')).toBeUndefined();
    const t = play(s, { type: 'exchangeJoker', seat: 0, tile: tileOf(s, 0, '4D'), owner: 1, exposureId: 1 }, { type: 'mahjong', seat: 0 });
    expect(resultOf(t)).toMatchObject({ selfDrawn: true, winningTile: null, discarder: null, score: { deltas: [150, -50, -50, -50] } });
  });
  it('EC-32: also on a turn that began with a call', () => {
    const s = throwTile(
      position({ seat: 3, racks: { 3: '4B', 0: '4B 4B F F 2B 2B 2B 6B 6B 6B 8B 8B 4D' }, exposures: { 1: ['4D 4D J'] } }), 3, '4B');
    const t = play(s, call(s, 0, '4B 4B'), { type: 'exchangeJoker', seat: 0, tile: tileOf(s, 0, '4D'), owner: 1, exposureId: 0 }, { type: 'mahjong', seat: 0 });
    expect(resultOf(t)).toMatchObject({ selfDrawn: true, discarder: null });
  });
  it('EC-34: exchanging out your last exposed joker earns the jokerless bonus', () => {
    const s = position({ racks: { 0: 'F F 2B 2B 2B 4B 6B 6B 6B 8B 8B' }, exposures: { 0: ['4B 4B J'] } });
    // 4B goes to the exposure; the joker comes back and is discarded; then 8B is drawn.
    let t = play(s, { type: 'exchangeJoker', seat: 0, tile: tileOf(s, 0, '4B'), owner: 0, exposureId: 0 });
    t = throwTile(t, 0, 'J');
    const eight = t.wall.find((x) => kindOf(x) === '8B')!;
    t = { ...t, wall: [eight, ...t.wall.filter((x) => x !== eight)], phase: { type: 'draw', seat: 0 } };
    t = play(t, { type: 'draw', seat: 0 }, { type: 'mahjong', seat: 0 });
    expect(resultOf(t)).toMatchObject({ winningTile: eight, match: { jokers: 0 }, score: { jokerless: true, deltas: [300, -100, -100, -100] } });
  });
});

describe('Mahjong', () => {
  it('EC-13: East may win with the dealt tiles, as a self-pick', () => {
    const s = position({ after: 'deal', racks: { 0: `${EVENS_13} 8B` } });
    expect(findLegal(s, 0, 'mahjong')!.matches[0].handId).toBe('evens-pungs');
    expect(resultOf(play(s, { type: 'mahjong', seat: 0 }))).toMatchObject({ selfDrawn: true, winningTile: null, score: { deltas: [300, -100, -100, -100] } });
  });
  it('EC-28: an exposed pung cannot stand for a kong', () => {
    const s = position({ racks: { 0: '4D 5B 5B 6D 6D 6D 6D RD RD RD RD' }, exposures: { 0: ['4D 4D 4D'] } });
    expect(findLegal(s, 0, 'mahjong')).toBeUndefined();
    expect(errorOf(s, { type: 'mahjong', seat: 0 })).toBe('not-mahjong');
  });
  it('EC-33: a joker never completes a pair or a NEWS single', () => {
    for (const rack of [`${PAIRS_13} J`, 'N E W J 7B 7B 7C 7C 7D 7D RD RD WD WD', 'F J 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 8B']) {
      expect(findLegal(position({ racks: { 0: rack } }), 0, 'mahjong')).toBeUndefined();
    }
  });
  it('EC-48: a claimed last discard wins normally', () => {
    const s = play(throwTile(position({ wall: 0, racks: { 0: '8B', 2: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B J 8B' } }), 0, '8B'), say(2, 'mahjong'));
    expect(resultOf(s).score.deltas).toEqual([-50, -25, 100, -25]);
  });
  it('EC-49: picks the hand that pays most, counting the jokerless double', () => {
    // Same tiles, two lines: 40 as pairs only (no bonus) loses to 25 with groups (doubled to 50).
    const wind = (wind: 'N' | 'E' | 'W' | 'S') => ({ t: 'wind', wind }) as const;
    const pairs: CardHand = {
      id: 'pairs', section: 'pairs', value: 40, concealed: true,
      groups: [wind('N'), wind('N'), wind('E'), wind('E'), wind('W'), wind('S'), { t: 'flower' } as const].map((tile) => ({ size: 2, tile })),
    };
    const groups: CardHand = {
      id: 'groups', section: 'run', value: 25, concealed: true,
      groups: [{ size: 4, tile: wind('N') }, { size: 4, tile: wind('E') }, { size: 2, tile: wind('W') }, { size: 2, tile: wind('S') }, { size: 2, tile: { t: 'flower' } }],
    };
    const s = position({ card: withHands(pairs, groups), racks: { 0: 'N N N N E E E E W W S S F F' } });
    expect(resultOf(play(s, { type: 'mahjong', seat: 0 })).match.handId).toBe('groups');
  });
  it('declaring after a call that already completed the hand is a win on that discard', () => {
    let s = throwTile(position({ racks: { 0: '4B', 1: 'F F 2B 2B 2B 4B 4B 6B 6B 6B 8B 8B 8B' } }), 0, '4B');
    s = play(s, call(s, 1, '4B 4B'), { type: 'mahjong', seat: 1 });
    expect(resultOf(s)).toMatchObject({ selfDrawn: false, discarder: 0, score: { deltas: [-100, 200, -50, -50] } });
  });
});

describe('strict mode', () => {
  const rules = { mahjongMode: 'strict' } as const;
  it('EC-46: a false claim kills the claimant and the pung succeeds', () => {
    const s = throwTile(position({ rules, racks: { 0: '4B', 1: '1D', 3: '4B 4B' } }), 0, '4B');
    expect(findLegal(s, 1, 'claim')!.mahjong).toEqual([]);
    const t = play(s, call(s, 3, '4B 4B'), say(1, 'mahjong'), say(2, 'pass'));
    expect(t.seats[1]).toMatchObject({ dead: { reason: 'false-mahjong', exposureId: null } });
    expect(t.seats[1].rack).toHaveLength(13);
    expect(t.phase).toMatchObject({ type: 'turn', seat: 3 });
  });
  it('R11.5: a false call on your own turn ends it without a discard', () => {
    const t = play(position({ rules }), { type: 'mahjong', seat: 0 });
    expect(t.seats[0].dead?.reason).toBe('false-mahjong');
    expect(t.discards).toHaveLength(0);
    expect(t.phase).toEqual({ type: 'draw', seat: 1 });
  });
  it('R10.10: play goes on alone, and ends when all four are dead', () => {
    let s = position({ rules });
    for (const seat of [0, 1, 2] as const) {
      if (s.phase.type === 'draw') s = play(s, { type: 'draw', seat });
      s = play(s, { type: 'mahjong', seat });
    }
    s = play(s, { type: 'draw', seat: 3 });
    const alone = nobody(play(s, { type: 'discard', seat: 3, tile: s.seats[3].rack.find((t) => !isJoker(t))! }));
    expect(alone.phase).toEqual({ type: 'draw', seat: 3 });
    expect(play(s, { type: 'mahjong', seat: 3 }).phase).toMatchObject({ type: 'gameOver', result: { type: 'wall', reason: 'all-dead' } });
  });
});

describe('dead hands', () => {
  it('EC-26: a call that fits no X hand kills at once; the next live player draws', () => {
    const s = throwTile(position({ racks: { 0: 'N', 1: 'N N' } }), 0, 'N');
    expect(findLegal(s, 1, 'claim')!.exposures[0].fitsCard).toBe(false);
    const t = play(s, call(s, 1, 'N N'));
    expect(t.seats[1].dead).toEqual({ reason: 'exposures', exposureId: 0 });
    expect(t.phase).toEqual({ type: 'draw', seat: 2 });
    checkInvariants(t);
  });
  it('EC-38: two exposures no hand holds together', () => {
    const s = throwTile(position({ racks: { 0: '4C', 1: '4C 4C' }, exposures: { 1: ['2B 2B J'] } }), 0, '4C');
    expect(play(s, call(s, 1, '4C 4C')).seats[1].dead).toEqual({ reason: 'exposures', exposureId: 1 });
  });
  // The only hand with a 2B kong is a run whose middle pair is 3C or 3D (or 1..3 up/down variants), so use one fixed hand.
  const fixed = withHands({
    id: 'fixed', section: 'run', value: 30, concealed: false,
    groups: [
      { size: 4, tile: { t: 'number', suit: 'bam', n: 2 } },
      { size: 2, tile: { t: 'wind', wind: 'N' } },
      { size: 4, tile: { t: 'number', suit: 'bam', n: 4 } },
      { size: 4, tile: { t: 'dragon', dragon: 'red' } },
    ],
  });
  it('EC-39: dead when a needed pair is publicly gone', () => {
    const s = position({ card: fixed, racks: { 0: 'N' }, discards: 'N N', exposures: { 1: ['2B 2B 2B J'] } });
    const t = nobody(throwTile(s, 0, 'N'));
    expect(t.seats[1].dead).toEqual({ reason: 'unavailable', exposureId: null });
    expect(t.phase).toEqual({ type: 'draw', seat: 2 });
    const blanks = nobody(throwTile(position({ card: fixed, rules: { blanks: 4 }, racks: { 0: 'N' }, discards: 'N N', exposures: { 1: ['2B 2B 2B J'] } }), 0, 'N'));
    expect(blanks.seats[1].dead).toBeNull(); // R10.3
  });
  it('EC-40, EC-41: tiles in an opponent rack do not count; no exposures is never dead', () => {
    const s = position({ card: fixed, racks: { 0: '1D', 3: 'N N' }, discards: 'N N', exposures: { 1: ['2B 2B 2B J'] } });
    const t = nobody(throwTile(s, 0, '1D'));
    expect(t.seats.map((x) => x.dead)).toEqual([null, null, null, null]);
  });
  const withDead = (rules = {}): GameState => {
    const s = position({ rules, racks: { 0: '4B N', 2: 'N N 4B', 3: '2B' }, exposures: { 1: ['2B 2B J'] } });
    s.seats[1].dead = { reason: 'exposures', exposureId: 5 };
    return s;
  };
  it('EC-42: a dead player is skipped and can do nothing', () => {
    const s = withDead();
    const t = nobody(throwTile(s, 0, '4B'));
    expect(t.phase).toEqual({ type: 'draw', seat: 2 });
    expect(legalActions(t, 1)).toEqual([]);
    expect(errorOf(t, { type: 'draw', seat: 1 })).toBe('dead-hand');
  });
  it('EC-43, EC-44: jokers in valid exposures of a dead hand stay available, not the one that killed it', () => {
    const swap = (s: GameState): Action => ({ type: 'exchangeJoker', seat: 3, tile: tileOf(s, 3, '2B'), owner: 1, exposureId: 0 });
    const asNorth = (s: GameState): GameState => ({ ...s, phase: { type: 'turn', seat: 3, after: 'draw', drawn: null } });
    expect(errorOf(asNorth(withDead()), swap(withDead()))).toBeNull();
    expect(errorOf(asNorth(withDead({ deadHandJokersExchangeable: false })), swap(withDead()))).toBe('illegal-exchange');
    const cause = asNorth(withDead());
    cause.seats[1].dead = { reason: 'exposures', exposureId: 0 };
    expect(errorOf(cause, swap(cause))).toBe('illegal-exchange');
    expect(findLegal(cause, 3, 'exchangeJoker')).toBeUndefined();
  });
  it('EC-45: a dead player still pays', () => {
    const s = position({ racks: { 0: `${EVENS_13} J` } });
    s.seats[2].dead = { reason: 'false-mahjong', exposureId: null };
    expect(resultOf(play(s, { type: 'mahjong', seat: 0 })).score.deltas).toEqual([150, -50, -50, -50]);
  });
  it('R10.4 manual: nothing happens until a challenge; a wrong challenge has no effect', () => {
    const rules = { deadHandMode: 'manual' } as const;
    let s = throwTile(position({ rules, racks: { 0: 'N 4B', 1: 'N N 4C', 3: '4B 4B' }, exposures: { 2: ['2B 2B 2B'] } }), 0, 'N');
    s = play(s, call(s, 1, 'N N'));
    expect(s.seats[1].dead).toBeNull();
    expect(errorOf(s, { type: 'challenge', seat: 0, target: 1 })).toBe('illegal-claim');
    s = throwTile(s, 1, '4C');
    expect(findLegal(s, 0, 'challenge')!.targets).toEqual([1, 2]);
    const wrong = play(s, { type: 'challenge', seat: 0, target: 2 });
    expect(wrong.log.at(-1)).toMatchObject({ type: 'challenged', upheld: false });
    expect(wrong.seats).toEqual(s.seats);
    const right = play(wrong, { type: 'challenge', seat: 0, target: 1 });
    expect(right.seats[1].dead).toEqual({ reason: 'exposures', exposureId: 1 });
    expect(nobody(right).phase).toEqual({ type: 'draw', seat: 2 });
  });
  it('a successful challenge withdraws the target from the call window', () => {
    const rules = { deadHandMode: 'manual' } as const;
    const s = throwTile(position({ rules, racks: { 0: '4B', 1: '4B 4B', 3: 'J J' }, exposures: { 1: ['N N N'] } }), 0, '4B');
    const claimed = play(s, call(s, 3, 'J J'));
    expect(claimed.phase.type).toBe('callWindow'); // South is nearer
    expect(play(claimed, { type: 'challenge', seat: 2, target: 1 }).phase).toMatchObject({ type: 'turn', seat: 3 });
  });
});

describe('end of the wall', () => {
  it('EC-47: the last discard unclaimed is a wall game', () => {
    let s = nobody(throwTile(position({ wall: 1, racks: { 0: '1D' } }), 0, '1D'));
    s = play(s, { type: 'draw', seat: 1 });
    expect(s.wall).toHaveLength(0);
    s = play(s, { type: 'discard', seat: 1, tile: s.seats[1].rack[0] });
    s = nobody(s);
    expect(s.phase).toMatchObject({ type: 'gameOver', result: { type: 'wall', reason: 'wall-empty' } });
    expect(pendingSeats(s)).toEqual([]);
    for (const seat of SEATS) expect(legalActions(s, seat)).toEqual([]);
    expect(errorOf(s, { type: 'draw', seat: 2 })).toBe('wrong-phase');
  });
  it('EC-50: a drawn flower just stays in the rack', () => {
    const s = position();
    const flower = s.wall.find((t) => kindOf(t) === 'F')!;
    const t = play({ ...s, wall: [flower, ...s.wall.filter((x) => x !== flower)], phase: { type: 'draw', seat: 1 } }, { type: 'draw', seat: 1 });
    expect(t.seats[1].rack).toContain(flower);
    expect(t.wall).toHaveLength(s.wall.length - 1);
    expect(t.phase).toMatchObject({ drawn: flower });
    expect(viewFor(t, 0).phase).toMatchObject({ drawn: null });
  });
});

describe('scoring', () => {
  const match = { handId: 'h', section: 's', value: 25, concealed: false, groups: [], jokers: 1, singlesAndPairs: false };
  it('EC-35 to EC-37', () => {
    expect(scoreWin({ match: { ...match, value: 50, jokers: 0, singlesAndPairs: true }, winner: 2, discarder: null, hotWall: false }).deltas).toEqual([-100, -100, 300, -100]);
    expect(scoreWin({ match, winner: 0, discarder: 1, hotWall: false }).deltas).toEqual([100, -50, -25, -25]);
    const s = scoreWin({ match: { ...match, jokers: 0 }, winner: 3, discarder: null, hotWall: false });
    expect(s).toMatchObject({ base: 25, jokerless: true, deltas: [-100, -100, -100, 300] });
    expect(s.payments[0]).toEqual({ from: 0, to: 3, amount: 100, reasons: ['self-drawn', 'jokerless'] });
  });
  it('R14.1: on a hot wall the discarder pays for everyone', () => {
    expect(scoreWin({ match, winner: 0, discarder: 1, hotWall: true })).toMatchObject({
      deltas: [100, -100, 0, 0], payments: [{ from: 1, reasons: ['discarder', 'hot-wall'] }],
    });
  });
});

describe('house rules', () => {
  const EVENS_WAIT = 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B J 8B';
  it.each([
    ['20 tiles left, first of its kind', 20, '', true, [-100, 100, 0, 0]],
    ['21 tiles left', 21, '', true, [-50, 100, -25, -25]],
    ['kind already discarded', 20, '8B', true, [-50, 100, -25, -25]],
    ['rule off', 20, '', false, [-50, 100, -25, -25]],
  ])('R14.1 hot wall: %s', (_name, wall, discards, hotWall, deltas) => {
    const s = throwTile(position({ rules: { hotWall }, wall, discards, racks: { 0: '8B', 1: EVENS_WAIT } }), 0, '8B');
    expect(resultOf(play(s, say(1, 'mahjong'))).score.deltas).toEqual(deltas);
  });
  it('R14.2: a blank fetches a discard, stays in its place, and wins as self-pick', () => {
    const s = position({ rules: { blanks: 4 }, racks: { 0: `${EVENS_13} X` }, discards: '1D J 8B' });
    const legal = findLegal(s, 0, 'exchangeBlank')!;
    expect(legal.discards.map(kindOf)).toEqual(['1D', '8B']);
    const swap: Action = { type: 'exchangeBlank', seat: 0, blank: legal.blanks[0], discard: legal.discards[1] };
    const t = play(s, swap);
    expect(t.discards[2]).toMatchObject({ tile: swap.discard, swappedForBlank: swap.blank });
    checkInvariants(t);
    expect(resultOf(play(t, { type: 'mahjong', seat: 0 }))).toMatchObject({ selfDrawn: true, winningTile: null });
    expect(errorOf(s, { ...swap, discard: s.discards[1].tile })).toBe('illegal-exchange');
    const again = nobody(throwTile(t, 0, '8B')); // the fetched tile may be thrown again
    checkInvariants(again);
  });
  it('R14.2: a discarded blank opens no window', () => {
    expect(throwTile(position({ rules: { blanks: 4 }, racks: { 0: 'X' } }), 0, 'X').phase).toEqual({ type: 'draw', seat: 1 });
  });
  it('R14.3: seven pairs win only with the option on, without jokerless bonus', () => {
    const racks = { 0: '1B 1B 1B 1B 9C 9C F F N N 5D 5D GD GD' };
    expect(findLegal(position({ racks }), 0, 'mahjong')).toBeUndefined();
    const s = play(position({ racks, rules: { atomic: true } }), { type: 'mahjong', seat: 0 });
    expect(resultOf(s)).toMatchObject({ match: { handId: 'house:atomic', singlesAndPairs: true }, score: { deltas: [300, -100, -100, -100] } });
  });
});

it('errors never change anything', () => {
  const s = position({ card: withHands(RUN_HAND) });
  const before = JSON.stringify(s);
  expect(applyAction(s, { type: 'discard', seat: 0, tile: s.seats[1].rack[0] })).toMatchObject({ ok: false, error: { code: 'not-in-rack' } });
  expect(applyAction(s, { type: 'discard', seat: 1, tile: s.seats[1].rack[0] })).toMatchObject({ ok: false, error: { code: 'not-your-turn' } });
  expect(JSON.stringify(s)).toBe(before);
});
