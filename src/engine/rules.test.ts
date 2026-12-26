/** Rules audit: rules in docs/RULES.md that the edge-case tests (EC-xx) do not prove. See docs/RULES_AUDIT.md. */
import { describe, expect, it } from 'vitest';
import { EVENS_HAND, EXAMPLE_CARD } from '../card/fixtures';
import type { Card, CardHand } from '../card';
import { SEATS, createRng, isJoker, kindOf } from '../core';
import type { Seat, TileId } from '../core';
import { DEFAULT_RULES, createGame, legalActions, redactEvent, tableViewFor, viewFor } from './index';
import type { Action, CallWindowPhase, GameResult, GameState, HouseRules } from './index';
import { checkInvariants, errorOf, findLegal, nobody, pickFrom, play, position, tileOf, tilesInEvent, tilesOf } from './testing/kit';

const throwTile = (s: GameState, seat: Seat, kind: string): GameState => play(s, { type: 'discard', seat, tile: tileOf(s, seat, kind) });
const say = (seat: Seat, type: 'pass' | 'mahjong'): Action => ({ type: 'claim', seat, claim: { type } });
const call = (s: GameState, seat: Seat, tiles: string): Action => ({ type: 'claim', seat, claim: { type: 'expose', tiles: tilesOf(s, seat, tiles) } });
const swap = (s: GameState, seat: Seat, kind: string, owner: Seat, exposureId: number): Action =>
  ({ type: 'exchangeJoker', seat, tile: tileOf(s, seat, kind), owner, exposureId });
const resultOf = (s: GameState): Extract<GameResult, { type: 'mahjong' }> => {
  if (s.phase.type !== 'gameOver' || s.phase.result.type !== 'mahjong') throw new Error(`no win: ${s.phase.type}`);
  return s.phase.result;
};
const withHands = (...hands: CardHand[]): Card => ({ ...EXAMPLE_CARD, id: 'test', hands });
/** 2222(Bam) NN 4444(Bam) and red dragons: one variant only. */
const FIXED: CardHand = {
  id: 'fixed', section: 'run', value: 30, concealed: false,
  groups: [
    { size: 4, tile: { t: 'number', suit: 'bam', n: 2 } },
    { size: 2, tile: { t: 'wind', wind: 'N' } },
    { size: 4, tile: { t: 'number', suit: 'bam', n: 4 } },
    { size: 4, tile: { t: 'dragon', dragon: 'red' } },
  ],
};

/** Random legal play from the deal until `stop` says so. */
function advance(rules: Partial<HouseRules>, seed: string, stop: (s: GameState) => boolean): GameState {
  const rng = createRng(seed);
  let s = createGame({ card: EXAMPLE_CARD, rules: { ...DEFAULT_RULES, ...rules } }, seed);
  while (!stop(s)) {
    const seat = SEATS.find((x) => legalActions(s, x).length > 0)!;
    s = play(s, pickFrom(s, seat, rng));
  }
  return s;
}

describe('Charleston', () => {
  it('R4.4: anything but a joker may be passed, pairs and blanks included', () => {
    const s = createGame({ card: EXAMPLE_CARD, rules: { ...DEFAULT_RULES, blanks: 4 } }, 'r4.4');
    for (const seat of SEATS) {
      const [l] = legalActions(s, seat);
      expect(l.type === 'pass' && l.tiles).toEqual(s.seats[seat].rack.filter((t) => !isJoker(t)));
    }
    const seat = SEATS.find((x) => s.seats[x].rack.some((t) => kindOf(t) === 'X'))!;
    const blank = tileOf(s, seat, 'X');
    const rest = s.seats[seat].rack.filter((t) => t !== blank && !isJoker(t)).slice(0, 2);
    expect(errorOf(s, { type: 'pass', seat, tiles: [blank, ...rest], blind: 0 })).toBeNull();
  });

  it('R4.9: a blind passer is never told what was forwarded', () => {
    let s = advance({}, 'r4.9', (x) => x.phase.type === 'charleston' && x.phase.blindAllowed);
    const own = (seat: Seat, n: number) => s.seats[seat].rack.filter((t) => !isJoker(t)).slice(0, n);
    const incoming = own(2, 3); // left: West passes to South
    const before = s.log.length;
    s = play(
      s,
      { type: 'pass', seat: 0, tiles: own(0, 3), blind: 0 },
      { type: 'pass', seat: 1, tiles: own(1, 1), blind: 2 },
      { type: 'pass', seat: 2, tiles: incoming, blind: 0 },
      { type: 'pass', seat: 3, tiles: own(3, 3), blind: 0 },
    );
    const forwarded = incoming.filter((t) => s.seats[0].rack.includes(t));
    expect(forwarded).toHaveLength(2);
    const told = [...s.log.slice(before).flatMap((e) => tilesInEvent(redactEvent(e, 1))), ...viewFor(s, 1).rack];
    for (const t of forwarded) expect(told).not.toContain(t);
    for (const t of incoming) if (!forwarded.includes(t)) expect(told).toContain(t);
  });

  it('R4.11: a started second Charleston cannot be stopped', () => {
    const s = advance({}, 'r4.11-a', (x) => (x.phase.type === 'charleston' && x.phase.round === 2) || x.phase.type === 'turn');
    expect(s.phase).toMatchObject({ type: 'charleston', round: 2, direction: 'left', blindAllowed: false });
    for (const seat of SEATS) {
      expect(errorOf(s, { type: 'charlestonVote', seat, stop: true })).toBe('wrong-phase');
      expect(legalActions(s, seat).map((l) => l.type)).toEqual(['pass']);
    }
  });

  it('R4.14: no discard, call or Mahjong before the courtesy pass is over, even with a winning rack', () => {
    const win = position({ after: 'deal', racks: { 0: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 8B' } });
    for (const type of ['charleston', 'charlestonVote', 'courtesy'] as const) {
      const { phase } = advance({}, 'r4.11-a', (x) => x.phase.type === type);
      const s = { ...win, phase };
      expect(errorOf(s, { type: 'mahjong', seat: 0 })).toBe('wrong-phase');
      expect(errorOf(s, { type: 'discard', seat: 0, tile: s.seats[0].rack[0] })).toBe('wrong-phase');
      expect(errorOf(s, say(1, 'mahjong'))).toBe('wrong-phase');
    }
    expect(errorOf(win, { type: 'mahjong', seat: 0 })).toBeNull();
    expect(errorOf(win, { type: 'draw', seat: 0 })).toBe('wrong-phase'); // R5.2
  });
});

describe('calling', () => {
  it('R6.1: never by the discarder', () => {
    const s = throwTile(position({ racks: { 0: '4B 4B 4B', 1: '4B' } }), 0, '4B');
    expect(errorOf(s, call(s, 0, '4B 4B'))).toBe('illegal-claim');
    expect(errorOf(s, say(0, 'mahjong'))).toBe('illegal-claim');
  });
  it('R6.2, R6.7: no runs and no NEWS', () => {
    const run = throwTile(position({ racks: { 0: '4B', 1: '3B 5B J J' } }), 0, '4B');
    expect(errorOf(run, call(run, 1, '3B 5B'))).toBe('illegal-claim');
    expect(errorOf(run, call(run, 1, '3B J J'))).toBe('illegal-claim');
    const news = throwTile(position({ racks: { 0: 'S', 1: 'N E W J J' } }), 0, 'S');
    expect(errorOf(news, call(news, 1, 'N E W'))).toBe('illegal-claim');
  });
  it('R6.9: an exposure cannot grow', () => {
    const s = throwTile(position({ racks: { 0: '4B', 1: '1D' }, exposures: { 1: ['4B 4B 4B'] } }), 0, '4B');
    expect((s.phase as CallWindowPhase).eligible).toEqual([]);
  });
  it('R5.7: no replacement draw after a kong or quint', () => {
    let s = throwTile(position({ rules: { deadHandMode: 'manual' }, racks: { 0: '4B', 1: '4B 4B 4B J 1D' } }), 0, '4B');
    s = play(s, call(s, 1, '4B 4B 4B J'));
    expect(s.seats[1].rack).toHaveLength(9);
    checkInvariants(s); // 14 in all
    s = nobody(throwTile(s, 1, '1D'));
    expect(s.seats[1].rack).toHaveLength(8);
    checkInvariants(s); // 13 in all
  });
  it('R6.8: offers the mix that leaves a pair of the same tile possible', () => {
    // NN and NNNN need six Norths, so the kong can use at most two of the four real ones.
    const hand: CardHand = {
      id: 'norths', section: 'run', value: 30, concealed: false,
      groups: [
        { size: 2, tile: { t: 'wind', wind: 'N' } }, { size: 4, tile: { t: 'wind', wind: 'N' } },
        { size: 4, tile: { t: 'number', suit: 'bam', n: 2 } }, { size: 4, tile: { t: 'flower' } },
      ],
    };
    const s = throwTile(position({ card: withHands(hand), racks: { 0: 'N', 1: 'N N J J' } }), 0, 'N');
    const [pung, kong] = findLegal(s, 1, 'claim')!.exposures;
    expect(pung).toMatchObject({ size: 3, jokers: 0, fitsCard: false }); // no such group: the plain mix
    expect(kong).toMatchObject({ size: 4, jokers: 2, fitsCard: true });
    const t = play(s, { type: 'claim', seat: 1, claim: { type: 'expose', tiles: kong.tiles } });
    expect(t.seats[1].dead).toBeNull();
    expect(play(s, call(s, 1, 'N N J')).seats[1].dead).toEqual({ reason: 'unavailable', exposureId: null });
  });
});

describe('jokers', () => {
  it('R7.1: a whole group may be jokers', () => {
    const s = position({ racks: { 0: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B J J J' } });
    expect(resultOf(play(s, { type: 'mahjong', seat: 0 })).match.jokers).toBe(3);
  });
  it('R7.7: the drawn tile may be given; a discard may not', () => {
    const s = position({ racks: { 0: '4B' }, discards: '4B', exposures: { 1: ['4B 4B J'] } });
    const drawn = { ...s, phase: { type: 'turn', seat: 0, after: 'draw', drawn: tileOf(s, 0, '4B') } } as GameState;
    expect(play(drawn, swap(drawn, 0, '4B', 1, 0)).phase).toMatchObject({ type: 'turn', seat: 0, drawn: null });
    expect(errorOf(s, { type: 'exchangeJoker', seat: 0, tile: s.discards[0].tile, owner: 1, exposureId: 0 })).toBe('not-in-rack');
  });
  it('R7.9: a concealed hand may exchange and stays concealed', () => {
    const card = withHands({ ...EVENS_HAND, concealed: true });
    const s = position({ card, racks: { 0: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 5D' }, exposures: { 1: ['5D 5D J'] } });
    expect(resultOf(play(s, swap(s, 0, '5D', 1, 0), { type: 'mahjong', seat: 0 }))).toMatchObject({ selfDrawn: true, match: { concealed: true } });
  });
  it('R7.10: a dead player cannot exchange', () => {
    const s = position({ racks: { 0: '4B' }, exposures: { 1: ['4B 4B J'] } });
    s.seats[0].dead = { reason: 'false-mahjong', exposureId: null };
    expect(errorOf(s, swap(s, 0, '4B', 1, 0))).toBe('dead-hand');
  });

  const calledWin = (): GameState => {
    const s = throwTile(
      position({ racks: { 0: '4B', 1: 'F F 2B 2B 2B 4B 4B 6B 6B 6B 8B 8B 8B' }, exposures: { 2: ['8B J J'] } }), 0, '4B');
    return play(s, call(s, 1, '4B 4B'));
  };
  it('R7.8, R13.5: a needless exchange after calling the winning tile does not make it a self-pick', () => {
    const s = calledWin();
    expect(resultOf(play(s, { type: 'mahjong', seat: 1 })).score.deltas).toEqual([-100, 200, -50, -50]);
    const t = play(s, swap(s, 1, '8B', 2, 0));
    const result = resultOf(play(t, { type: 'mahjong', seat: 1 }));
    expect(result).toMatchObject({ selfDrawn: false, discarder: 0, match: { jokers: 1 }, score: { deltas: [-50, 100, -25, -25] } });
    expect(kindOf(result.winningTile!)).toBe('4B');
  });
  it('R7.8: an exchange that completes the hand is a self-pick, also with the exposure just made', () => {
    const s = throwTile(
      position({ racks: { 0: '4B', 1: 'F F 2B 2B 2B 4B J 6B 6B 6B 8B 8B 4B' } }), 0, '4B');
    const t = play(s, call(s, 1, '4B J')); // 4B is left over: not Mahjong yet
    expect(findLegal(t, 1, 'mahjong')).toBeUndefined();
    const own = t.seats[1].exposures[0].id;
    const done = play(t, swap(t, 1, '4B', 1, own), { type: 'mahjong', seat: 1 });
    // The joker taken back completes 888: this one is a self-pick.
    expect(resultOf(done)).toMatchObject({ selfDrawn: true, discarder: null, winningTile: null });
  });
});

describe('winning', () => {
  it('R9.4, R9.6: declaring is optional, and a win shows every rack', () => {
    const s = position({ racks: { 0: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 8B' } });
    expect(findLegal(s, 0, 'discard')!.tiles).toHaveLength(14);
    expect(throwTile(s, 0, '8B').phase.type).toBe('callWindow');
    const done = play(s, { type: 'mahjong', seat: 0 });
    expect(resultOf(done).racks).toEqual(s.seats.map((x) => x.rack));
  });
  it('R13.5: only the thrower of the winning tile pays double, not the one who fed an exposure', () => {
    const s = throwTile(
      position({ seat: 3, racks: { 3: '8B', 1: 'F F 2B 2B 2B 6B 6B 6B 8B J' }, exposures: { 1: ['4B 4B 4B'] } }), 3, '8B');
    expect(s.seats[1].exposures[0].from).toBe(0);
    expect(resultOf(play(s, say(1, 'mahjong'))).score.deltas).toEqual([-25, 100, -25, -50]);
  });
});

describe('dead hands', () => {
  const card = withHands(FIXED);
  it('R10.3: dead when the missing real tiles outnumber the jokers left', () => {
    // 4444 has no real tile left: it needs four of the jokers.
    const base = { card, racks: { 0: '1D' }, exposures: { 1: ['2B 2B 2B 2B'] } };
    const four = nobody(throwTile(position({ ...base, discards: '4B 4B 4B 4B J J J J' }), 0, '1D'));
    expect(four.seats[1].dead).toBeNull();
    const five = nobody(throwTile(position({ ...base, discards: '4B 4B 4B 4B J J J J J' }), 0, '1D'));
    expect(five.seats[1].dead).toEqual({ reason: 'unavailable', exposureId: null });
  });
  it('R10.4 manual: the discard in an open window is not gone yet', () => {
    const s = throwTile(
      position({
        card, rules: { deadHandMode: 'manual' }, racks: { 0: 'N', 1: 'N 4B 4B 4B 4B RD RD RD RD' }, discards: 'N N',
        exposures: { 1: ['2B 2B 2B J'] },
      }), 0, 'N');
    const challenged = play(s, { type: 'challenge', seat: 2, target: 1 });
    expect(challenged.log.at(-1)).toMatchObject({ type: 'challenged', upheld: false });
    expect(resultOf(play(challenged, say(1, 'mahjong'))).winner).toBe(1);
    // Once it is passed up, the pair is impossible.
    const next = play(play(s, say(1, 'pass')), { type: 'draw', seat: 1 });
    const later = nobody(play(next, { type: 'discard', seat: 1, tile: next.seats[1].rack.find((t) => kindOf(t) === '4B')! }));
    const turn = play(later, { type: 'draw', seat: 2 });
    expect(play(turn, { type: 'challenge', seat: 2, target: 1 }).seats[1].dead).toEqual({ reason: 'unavailable', exposureId: null });
  });
  it('R10.8: jokers of a hand that died of missing tiles can be taken', () => {
    const s = nobody(throwTile(position({ card, racks: { 0: 'N', 2: '2B' }, discards: 'N N', exposures: { 1: ['2B 2B 2B J'] } }), 0, 'N'));
    expect(s.seats[1].dead?.reason).toBe('unavailable');
    const t = play(s, { type: 'draw', seat: 2 });
    expect(errorOf(t, swap(t, 2, '2B', 1, 0))).toBeNull();
  });
  it('R11.4: a lone false claim on a discard passes the turn to the next live player', () => {
    const s = throwTile(position({ rules: { mahjongMode: 'strict' }, racks: { 0: '1D' } }), 0, '1D');
    const t = play(s, say(1, 'mahjong'), say(2, 'pass'), say(3, 'pass'));
    expect(t.seats[1].dead?.reason).toBe('false-mahjong');
    expect(t.discards.at(-1)).toMatchObject({ claimedBy: null });
    expect(t.phase).toEqual({ type: 'draw', seat: 2 });
    checkInvariants(t);
  });
});

describe('end of the wall', () => {
  it('R12.1: the last discard may be called, and so may the discard after it', () => {
    let s = throwTile(position({ wall: 0, racks: { 0: '4B', 1: '4B 4B 2B', 3: '2B 2B' } }), 0, '4B');
    s = throwTile(play(s, call(s, 1, '4B 4B')), 1, '2B');
    s = play(s, call(s, 3, '2B 2B'));
    expect(s.phase).toMatchObject({ type: 'turn', seat: 3, after: 'call' });
    s = nobody(play(s, { type: 'discard', seat: 3, tile: s.seats[3].rack[0] }));
    expect(s.phase).toMatchObject({ type: 'gameOver', result: { type: 'wall', reason: 'wall-empty' } });
  });
  it('R12.2: a last discard that is a joker ends the game at once', () => {
    const s = throwTile(position({ wall: 0, racks: { 0: 'J' } }), 0, 'J');
    expect(s.phase).toMatchObject({ type: 'gameOver', result: { type: 'wall' } });
  });
});

describe('house rules', () => {
  it('R14.1: no hot wall when the tile already shows in an exposure', () => {
    const s = throwTile(
      position({ rules: { hotWall: true }, wall: 20, racks: { 0: '8B', 1: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B J J' }, exposures: { 2: ['8B J J'] } }), 0, '8B');
    expect(resultOf(play(s, say(1, 'mahjong'))).score.deltas).toEqual([-50, 100, -25, -25]);
  });
  it('R14.2: a blank is never part of a group or a win', () => {
    const s = throwTile(position({ rules: { blanks: 4 }, racks: { 0: '4B', 1: '4B 4B X' } }), 0, '4B');
    expect(errorOf(s, call(s, 1, '4B X'))).toBe('illegal-claim');
    const win = position({ rules: { blanks: 4 }, racks: { 0: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B X' } });
    expect(findLegal(win, 0, 'mahjong')).toBeUndefined();
  });
  it('R14.3: atomic also on a claimed discard; never with a joker or an exposure', () => {
    const rules = { atomic: true };
    const s = throwTile(position({ rules, racks: { 0: 'GD', 1: '1B 1B 9C 9C F F N N 5D 5D 7D 7D GD' } }), 0, 'GD');
    expect(resultOf(play(s, say(1, 'mahjong')))).toMatchObject({ match: { handId: 'house:atomic' }, score: { deltas: [-100, 200, -50, -50] } });
    expect(findLegal(position({ rules, racks: { 0: '1B 1B 9C 9C F F N N 5D 5D 7D 7D J J' } }), 0, 'mahjong')).toBeUndefined();
    expect(findLegal(position({ rules, racks: { 0: '1B 1B 9C 9C F F N N 5D 5D' }, exposures: { 0: ['2B 2B 2B 2B'] } }), 0, 'mahjong')).toBeUndefined();
  });
});

/** Every tile id anywhere in a view, found by field name. */
function tilesInView(value: unknown, key = ''): TileId[] {
  if (typeof value === 'number') {
    return ['rack', 'tile', 'tiles', 'drawn', 'claimed', 'swappedForBlank', 'discards', 'blanks'].includes(key) ? [value] : [];
  }
  if (Array.isArray(value)) return value.flatMap((v) => tilesInView(v, key));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([k, v]) => (k === 'rules' ? [] : tilesInView(v, k)));
}

describe('secrecy', () => {
  it('EC-51: no view names a tile the viewer may not know, in any phase', () => {
    const rng = createRng('ec51');
    const seen = new Set<string>();
    for (let game = 0; game < 4; game++) {
      let s = createGame({ card: EXAMPLE_CARD, rules: { ...DEFAULT_RULES, blanks: game % 2 ? 4 : 0 } }, `SEED-${game}-SECRET`);
      while (s.phase.type !== 'gameOver') {
        seen.add(s.phase.type);
        const open = [...s.seats.flatMap((x) => x.exposures.flatMap((e) => e.tiles)), ...s.discards.flatMap((d) => [d.tile, d.swappedForBlank])];
        for (const viewer of [null, ...SEATS]) {
          const view = viewer === null ? tableViewFor(s) : viewFor(s, viewer);
          const allowed = new Set([...open, ...(viewer === null ? [] : s.seats[viewer].rack)]);
          for (const t of tilesInView(view)) if (!allowed.has(t)) throw new Error(`${s.phase.type}: ${viewer} sees ${t}`);
          expect(JSON.stringify(view)).not.toMatch(/SECRET|"wall"|"seed"|"eligible"|"responses"|"submitted"|"offers"|"stop":/);
        }
        const seat = SEATS.find((x) => legalActions(s, x).length > 0);
        s = play(s, seat === undefined ? { type: 'closeCallWindow', tile: (s.phase as CallWindowPhase).tile } : pickFrom(s, seat, rng));
      }
    }
    expect(seen.size).toBe(6);
  });
});
