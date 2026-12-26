import { describe, expect, it, vi } from 'vitest';
import { expandHand, findWinningHands } from '../card';
import { EXAMPLE_CARD, WINNING_RACKS } from '../card/fixtures';
import type { Card } from '../card/types';
import { ALL_KINDS, createRng, isJoker, kindIndex, kindOf } from '../core';
import type { TileId, TileKind } from '../core';
import { DEFAULT_RULES, createGame, viewFor } from '../engine';
import type { SeatAction, SeatView } from '../engine/types';
import { assessDanger, readiness, refusedBy } from './defence';
import { chooseBotAction, fallbackAction } from './index';
import { know } from './know';
import { openMind } from './mind';
import type { Mind } from './mind';
import { plansFor } from './plans';
import { prepareBots } from './prepare';
import { PROFILES } from './profiles';
import { hotStake } from './turn';
import { DIFFICULTIES, claimView, decide, isOffered, passView, table, tiles, turnView } from './testing/views';

const k = kindIndex;
const kindsIn = (ids: readonly TileId[]): TileKind[] => ids.map(kindOf);
const SEEDS = Array.from({ length: 20 }, (_, i) => `seed${i}`);

/** Kinds discarded over several seeds; fails on anything that is not offered. */
function discards(view: SeatView, difficulty: (typeof DIFFICULTIES)[number]): Set<TileKind> {
  const out = new Set<TileKind>();
  for (const seed of SEEDS) {
    const action = decide(view, difficulty, seed);
    expect(isOffered(view, action)).toBe(true);
    if (action.type !== 'discard') throw new Error(`expected a discard, got ${action.type}`);
    out.add(kindOf(action.tile));
  }
  return out;
}

/** Seat 1 shows three pungs of the evens in cracks and lacks only the last one (or flowers). */
const late = {
  rack: '2B 2B 4B 4B 6B 6B 8C 8D 9D 9D 1C 3C 5C N',
  exposures: { 1: ['2C 2C 2C', '4C 4C 4C', '6C 6C 6C'] },
  wallCount: 12,
};

describe('plans', () => {
  it('keeps every version of every hand and takes exposures off', () => {
    const all = plansFor(EXAMPLE_CARD);
    expect(plansFor(EXAMPLE_CARD)).toBe(all);
    expect(new Set(all.hand).size).toBe(3);
    const after = plansFor(EXAMPLE_CARD, [{ kind: '4C', size: 3 }]);
    expect(after.count).toBe(1);
    expect(after.high.reduce((a, b) => a + b, 0)).toBe(9);
    expect(plansFor(EXAMPLE_CARD, [{ kind: '4C', size: 5 }]).count).toBe(0);
    expect(plansFor(EXAMPLE_CARD, [{ kind: '4C', size: 3 }])).toBe(after);
  });

  it('remembers exposures in any order, but not without end', () => {
    const groups = [{ kind: '2B', size: 3 }, { kind: '4B', size: 3 }] as const;
    const both = plansFor(EXAMPLE_CARD, groups);
    expect(plansFor(EXAMPLE_CARD, [...groups].reverse())).toBe(both);
    const all = plansFor(EXAMPLE_CARD);
    for (const kind of ALL_KINDS) for (const size of [3, 4]) plansFor(EXAMPLE_CARD, [{ kind, size }]);
    expect(plansFor(EXAMPLE_CARD, groups)).not.toBe(both);
    expect(plansFor(EXAMPLE_CARD, groups)).toEqual(both);
    expect(plansFor(EXAMPLE_CARD)).toBe(all);
  });

  it('can be made ready ahead of time, and stopped', () => {
    vi.useFakeTimers();
    try {
      const card = structuredClone(EXAMPLE_CARD);
      const stop = prepareBots(card);
      stop();
      expect(vi.getTimerCount()).toBe(0);
      prepareBots(card);
      vi.runAllTimers();
      expect(expandHand(card.hands[0])).toBe(expandHand(card.hands[0]));
      expect(plansFor(card)).toEqual(plansFor(EXAMPLE_CARD));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('knowledge', () => {
  it('counts unseen tiles from the own rack, the table and exposures only', () => {
    const { view } = turnView({
      rack: '2B 2B J F F F F F F F 1C 1C 1C 1C',
      discards: [[1, '2B'], [2, 'J']],
      exposures: { 3: ['5D 5D J'] },
    });
    const { live, unseen, swappable } = know(view);
    expect([live[k('2B')], live[k('J')], live[k('F')], live[k('1C')], live[k('5D')]]).toEqual([1, 5, 1, 0, 2]);
    expect(unseen).toBe(152 - 14 - 2 - 3);
    expect(swappable[k('5D')]).toBe(1);
  });

  it('does not count on the joker in the exposure that broke a hand', () => {
    const { view } = turnView({ rack: '1B', exposures: { 3: ['2C 2C J', '5D 5D J'] }, dead: [3] });
    const [fine, bad] = view.seats[3].exposures;
    const swappable = () => know(view).swappable;
    expect([swappable()[k('2C')], swappable()[k('5D')]]).toEqual([1, 1]);
    view.seats[3].dead = { reason: 'exposures', exposureId: bad.id };
    expect(fine.id).toBeLessThan(bad.id);
    expect([swappable()[k('2C')], swappable()[k('5D')]]).toEqual([1, 0]);
    view.rules.deadHandJokersExchangeable = false;
    expect(swappable()[k('2C')]).toBe(0);
  });
});

describe('discards', () => {
  const oneAway = { rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 9D' };

  it.each(DIFFICULTIES)('%s keeps a hand that waits for one tile', (difficulty) => {
    expect([...discards(turnView(oneAway).view, difficulty)]).toEqual(['9D']);
  });

  it('never throws a joker while there is anything else to throw', () => {
    const { view } = turnView({ rack: 'J J 1B 2C 3D 5B 9C N E GD 7D 7C 6D 8D' });
    for (const d of DIFFICULTIES) expect(discards(view, d)).not.toContain('J');
  });

  it('expert gives up a pair that can no longer grow', () => {
    // Two 1B are gone, so 1111 2 3333 would need two jokers; 3333 44 5555 is just as close and alive.
    const { view } = turnView({
      rack: '1B 1B 3B 3B 3B RD RD RD 5B 5B 5B 4D 4D N',
      discards: [[1, '1B'], [2, '1B'], [3, '1C'], [1, '2D'], [2, '2D'], [3, '2C'], [3, '2C']],
    });
    expect([...discards(view, 'expert')].every((t) => t === 'N' || t === '1B')).toBe(true);
  });

  it('copes with a hopeless hand', () => {
    const { view } = turnView({ rack: '9B 9C', exposures: { 0: ['2B 2B 2B', '4B 4B 4B', '6B 6B 6B', '8B 8B 8B'] }, wallCount: 1 });
    for (const d of DIFFICULTIES) discards(view, d);
    // No pattern in what it throws, and still never a joker first.
    const { view: lost } = turnView({ rack: '1B 9C 5D J', exposures: { 0: ['2B 2B 2B', '4B 4B 4B', '6B 6B 6B'] }, discards: [[1, '8B'], [2, '8B'], [3, '8B'], [1, '8B']] });
    for (const d of ['beginner', 'intermediate'] as const) {
      expect(discards(lost, d).size).toBeGreaterThan(1);
      expect(discards(lost, d)).not.toContain('J');
    }
  });

  it('a slip costs no wild tile', () => {
    // Every group is there but one single: the jokers are idle.
    const { view } = turnView({ rack: 'N E W 7B 7B 7C 7C 7D 7D RD RD WD J 1D' });
    expect(discards(view, 'beginner')).not.toContain('J');
  });

  it('a beginner finishes what is nearly done, whatever hands it likes', () => {
    const { view } = turnView(oneAway);
    for (const temper of SEEDS) {
      const action = decide(view, 'beginner', temper, EXAMPLE_CARD, temper);
      expect(action.type === 'discard' && kindOf(action.tile)).toBe('9D');
    }
  });

  it('expert looks only for safety on the last discard', () => {
    const setup = { rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 8C', exposures: { 1: ['2C 2C 2C', '4C 4C 4C', '6C 6C 6C'] } };
    expect(discards(turnView({ ...setup, wallCount: 0 }).view, 'expert')).not.toContain('8C');
  });

  it('intermediate does not feed an obvious hand, but minds nobody else', () => {
    const shown = { 1: ['2C 2C 2C', '4C 4C 4C', '6C 6C 6C'] };
    const rack = '1B 9C 5D N E 3B 7D 8C 8C 9B 1D 3D GD WD';
    const danger = (exposures: Record<number, string[]>) => {
      const { view } = turnView({ rack, exposures, wallCount: 12 });
      return assessDanger(openMind({ view, card: EXAMPLE_CARD, difficulty: 'intermediate', rng: createRng('x') })).wins[k('8C')];
    };
    expect(danger(shown)).toBeGreaterThan(0.1);
    expect(danger({ 1: ['2C 2C 2C'] })).toBe(0);
    expect(discards(turnView({ rack, exposures: shown, wallCount: 12 }).view, 'intermediate')).not.toContain('8C');
  });

  it('keeps a blank while anything else is of little use', () => {
    const { view } = turnView({ ...late, rack: '2C 8C X 9D 9D 1C 3C 5C N E GD 7B 5B 3D', rules: { blanks: 4 }, wallCount: 60 });
    for (const d of DIFFICULTIES) expect(discards(view, d)).not.toContain('X');
  });

  it('fears a new kind more under the hot wall', () => {
    // Costs only count in the ranking, so compare what expert gives up to avoid a dangerous tile nobody has shown.
    const cost = (rules: object, wallCount: number) => {
      const { view } = turnView({ ...late, wallCount, rules });
      return hotStake(view, k('8C'));
    };
    expect(cost({}, 20)).toBe(1);
    expect(cost({ hotWall: true }, 21)).toBe(1);
    expect(cost({ hotWall: true }, 20)).toBeGreaterThan(1);
    const { view } = turnView({ ...late, wallCount: 20, rules: { hotWall: true }, discards: [[2, '8C']] });
    expect(hotStake(view, k('8C'))).toBe(1);
  });
});

describe('judgement', () => {
  const mind = (rack: string, difficulty: (typeof DIFFICULTIES)[number], discards: [0 | 1 | 2 | 3, TileKind][] = []): Mind =>
    openMind({ view: turnView({ rack, discards }).view, card: EXAMPLE_CARD, difficulty, rng: createRng('x'), temper: 'x' });
  const score = (m: Mind, options = {}): number => {
    const evaluator = m.evaluator([], options);
    return evaluator.score(m.knowledge.have, evaluator.shortlist(m.knowledge.have));
  };

  it('knows a finished hand', () => {
    const complete = (rack: string) => {
      const m = mind(rack, 'expert');
      return m.evaluator().completes(m.knowledge.have);
    };
    expect(complete(WINNING_RACKS['evens-pungs'].join(' '))).toBe(true);
    expect(complete('F F 2B 2B 2B 4B 4B J 6B J J 8B 8B 8B')).toBe(true);
    expect(complete('F F 2B 2B 2B 4B 4B J 6B J 9D 8B 8B 8B')).toBe(false);
    // Jokers cannot stand in for a pair.
    expect(complete('F J 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 8B')).toBe(false);
  });

  it('expects no jokerless win from a call that shows a joker', () => {
    const m = mind('F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 9D', 'expert');
    expect(score(m, { jokerShown: true })).toBeLessThan(score(m));
  });

  it.each(['beginner', 'intermediate'] as const)('%s sees that a group can no longer be filled', (difficulty) => {
    const rack = 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 9D 9C';
    const gone: [0 | 1 | 2 | 3, TileKind][] = [[1, '8B'], [2, '8B'], [3, '8B']];
    const jokers = Array.from({ length: 7 }, (): [0 | 1 | 2 | 3, TileKind] => [1, 'J']);
    expect(score(mind(rack, difficulty, gone))).toBeLessThan(0.5 * score(mind(rack, difficulty)));
    // Two jokers are needed and one is left.
    expect(score(mind(rack, difficulty, [...gone, ...jokers]))).toBeLessThan(0.05 * score(mind(rack, difficulty)));
  });

  it('keeps its liking from the Charleston to the end when it has a temper', () => {
    const rack = '1B 2B 5C 9C 9D 3D N E GD F 6D 7C 5B 1D';
    const liking = (discards: [0 | 1 | 2 | 3, TileKind][], temper?: string) =>
      score(openMind({ view: turnView({ rack, discards }).view, card: EXAMPLE_CARD, difficulty: 'beginner', rng: createRng('x'), temper }));
    expect(liking([[1, '8D']], 'a')).toBe(liking([], 'a'));
    expect(liking([], 'b')).not.toBe(liking([], 'a'));
  });
});

describe('own turn', () => {
  const matches = findWinningHands(EXAMPLE_CARD, WINNING_RACKS['evens-pungs'], []);

  it.each(DIFFICULTIES)('%s always declares Mahjong', (difficulty) => {
    const { view } = turnView({ rack: WINNING_RACKS['evens-pungs'].join(' ') }, [{ type: 'mahjong', matches }]);
    for (const seed of SEEDS) expect(decide(view, difficulty, seed).type).toBe('mahjong');
  });

  it('does not make a false call in strict mode', () => {
    const { view } = turnView({ rack: '1B 2C 3D 5B 9C N E GD 7D 7C 6D 8D 8D 8D' }, [{ type: 'mahjong', matches: [] }]);
    for (const d of DIFFICULTIES) discards(view, d);
  });

  it('trades a useless tile for a joker, but keeps a tile it needs in a pair', () => {
    const swap = turnView({ rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 5D 9D', exposures: { 2: ['5D 5D J'] } });
    expect(decide(swap.view, 'expert')).toMatchObject({ type: 'exchangeJoker', owner: 2, tile: swap.own('5D')[0] });
    expect(decide(swap.view, 'intermediate').type).toBe('exchangeJoker');

    // Waiting for S with seven pairs in place: a joker is no use there.
    const pairs = turnView({ rack: 'N E W 7B 7B 7C 7C 7D 7D RD RD WD WD 1D', exposures: { 2: ['7D 7D J'] } });
    expect(decide(pairs.view, 'expert').type).toBe('discard');
  });

  it.each(DIFFICULTIES)('%s never overlooks an exchange that wins', (difficulty) => {
    // 8B 8B and the joker finish the hand; waiting for the last natural 8B would be a jokerless win.
    const { view, own } = turnView({ rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 5D', exposures: { 2: ['5D 5D J'] } });
    for (const seed of SEEDS) expect(decide(view, difficulty, seed)).toMatchObject({ type: 'exchangeJoker', tile: own('5D')[0] });
  });

  it('takes a joker even when all is lost', () => {
    const { view } = turnView({
      rack: '1B 9C 5D 3D 7D', exposures: { 0: ['2B 2B 2B', '4B 4B 4B', '6B 6B 6B'], 2: ['5D 5D J'] },
      discards: [[1, '8B'], [2, '8B'], [3, '8B'], [1, '8B']],
    });
    expect(decide(view, 'expert').type).toBe('exchangeJoker');
  });

  it('uses a blank to fetch the tile that is needed', () => {
    const { view } = turnView(
      { rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B X', discards: [[1, 'N'], [2, '8B'], [3, '1C']], rules: { blanks: 4 } },
    );
    const [blank] = view.rack.filter((t) => kindOf(t) === 'X');
    view.legal.push({ type: 'exchangeBlank', blanks: [blank], discards: view.discards.map((d) => d.tile) });
    for (const d of DIFFICULTIES) expect(decide(view, d)).toMatchObject({ type: 'exchangeBlank', blank, discard: view.discards[1].tile });
  });

  it('challenges a hand whose exposures fit nothing, and no other', () => {
    const { view } = turnView({
      rack: '1B 2C 3D 5B 9C N E GD 7D 7C 6D 8D 8D 8D',
      exposures: { 1: ['2B 2B 2B'], 2: ['2C 2C 2C', '9D 9D 9D'] },
      rules: { deadHandMode: 'manual' },
    });
    view.legal.push({ type: 'challenge', targets: [1, 2] });
    const actions = SEEDS.map((s) => decide(view, 'expert', s)).filter((a) => a.type === 'challenge');
    expect(actions.length).toBeGreaterThan(10);
    expect(actions.length).toBeLessThan(SEEDS.length + 1);
    for (const a of actions) expect(a).toMatchObject({ target: 2 });
  });

  it('expert also challenges a hand whose tiles are gone', () => {
    // 2222 pung hand of evens in cracks: it needs FF or 6C and 8C groups, and no natural or joker is left for them.
    const jokers = Array.from({ length: 8 }, (): [0 | 1 | 2 | 3, TileKind] => [3, 'J']);
    const eights = Array.from({ length: 4 }, (): [0 | 1 | 2 | 3, TileKind] => [3, '8C']);
    const view = (discards: [0 | 1 | 2 | 3, TileKind][], blanks: 0 | 4 = 0) => {
      const built = turnView({
        rack: '1B 2C 3D 5B 9C N E GD 7D 7C 6D 8D 8D 8D', exposures: { 1: ['2C 2C 2C', '4C 4C 4C'] }, discards,
        rules: { deadHandMode: 'manual', blanks },
      }).view;
      built.legal.push({ type: 'challenge', targets: [1] });
      return built;
    };
    const challenges = (v: SeatView, d: (typeof DIFFICULTIES)[number]) => SEEDS.some((s) => decide(v, d, s).type === 'challenge');
    expect(challenges(view([...eights, ...jokers]), 'expert')).toBe(true);
    expect(challenges(view([...eights, ...jokers]), 'intermediate')).toBe(false);
    expect(challenges(view([...eights, ...jokers], 4), 'expert')).toBe(false);
    expect(challenges(view(eights), 'expert')).toBe(false);
  });
});

describe('claims', () => {
  it.each(['intermediate', 'expert'] as const)('%s calls for a group its hand needs', (difficulty) => {
    const { view } = claimView({ rack: 'F F 2B 2B 4B 4B 6B 6B 6B 8B 8B 8B 9D' }, 3, '4B', [3]);
    const calls = SEEDS.map((s) => decide(view, difficulty, s)).filter((a) => a.type === 'claim' && a.claim.type === 'expose');
    expect(calls.length).toBeGreaterThanOrEqual(difficulty === 'expert' ? SEEDS.length : 15);
  });

  it('a beginner misses some of them', () => {
    const { view } = claimView({ rack: 'F F 2B 2B 4B 4B 6B 6B 6B 8B 8B 8B 9D' }, 3, '4B', [3]);
    const calls = SEEDS.map((s) => decide(view, 'beginner', s)).filter((a) => a.type === 'claim' && a.claim.type === 'expose');
    expect(calls.length).toBeGreaterThan(5);
    expect(calls.length).toBeLessThan(SEEDS.length);
  });

  it('does not expose for a concealed hand, or for a group that fits nothing', () => {
    // One tile from NEWS and pairs, a concealed hand.
    const concealed = claimView({ rack: 'N E W 7B 7B 7C 7C 7D 7D RD RD WD J' }, 3, 'RD', [4]);
    const unfit = claimView({ rack: 'F F 2B 2B 4B 4B 6B 6B 6B 8B 8B 9D 9D' }, 3, '9D', [3], false);
    for (const { view } of [concealed, unfit]) {
      for (const d of ['intermediate', 'expert'] as const) {
        expect(decide(view, d)).toMatchObject({ type: 'claim', claim: { type: 'pass' } });
      }
    }
  });

  it('always claims a winning tile', () => {
    const { view } = claimView({ rack: WINNING_RACKS['news-pairs'].slice(1).join(' ') }, 2, 'N', []);
    view.legal = [{ type: 'claim', exposures: [], mahjong: findWinningHands(EXAMPLE_CARD, WINNING_RACKS['news-pairs'], []) }];
    for (const d of DIFFICULTIES) {
      for (const seed of SEEDS) expect(decide(view, d, seed)).toMatchObject({ type: 'claim', claim: { type: 'mahjong' } });
    }
  });
});

describe('Charleston', () => {
  it('passes three useless tiles and never a joker', () => {
    const { view } = passView({ rack: 'J J F F 2B 2B 4B 4B 6B 8B N 9D 5C' });
    for (const d of DIFFICULTIES) {
      for (const seed of SEEDS) {
        const action = decide(view, d, seed);
        expect(isOffered(view, action)).toBe(true);
        if (action.type !== 'pass') throw new Error();
        expect(action.tiles.some(isJoker)).toBe(false);
        if (d === 'expert') expect(new Set(kindsIn(action.tiles))).toEqual(new Set(tiles('N 9D 5C')));
      }
    }
  });

  it('a slip does not break up a hand that needs everything else', () => {
    // One useless tile; the next choice would cost a whole step.
    const { view } = passView({ rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B X 9D' }, 3);
    const steady = { ...PROFILES.beginner };
    try {
      PROFILES.beginner = { ...steady, slip: 1 };
      for (const seed of SEEDS) {
        const action = decide(view, 'beginner', seed);
        if (action.type !== 'pass') throw new Error();
        if (action.tiles.length > 0) expect(kindOf(action.tiles[0])).toBe('9D');
        expect(kindsIn(action.tiles)).not.toContain('X');
      }
    } finally {
      PROFILES.beginner = steady;
    }
  });

  it('passes blind rather than break up a good hand, only where allowed', () => {
    const rack = 'J F F 2B 2B 2B 4B 4B 4B 6B 6B 8B 9D';
    expect(decide(passView({ rack }, 3).view, 'expert')).toMatchObject({ type: 'pass', blind: 2 });
    expect(decide(passView({ rack }, 0).view, 'expert')).toMatchObject({ type: 'pass', blind: 0 });
  });

  const vote = (rack: string) => table({ rack, wallCount: 99 }, { type: 'charlestonVote', ready: [false, false, false, false], mine: null }, () => [{ type: 'charlestonVote' }]).view;
  it('stops only with a hand worth protecting', () => {
    for (const d of DIFFICULTIES) {
      expect(decide(vote('J F F 2B 2B 2B 4B 4B 4B 6B 6B 8B 8B'), d)).toMatchObject({ stop: true });
      expect(decide(vote('1B 2B 5C 9C 9D 3D N E GD F 6D 7C 5B'), d)).toMatchObject({ stop: false });
    }
  });

  it('offers across only what it can spare', () => {
    const view = (rack: string) =>
      table({ rack, wallCount: 99 }, { type: 'courtesy', ready: [false, false, false, false], mine: null }, (ids) => [
        { type: 'courtesy', tiles: ids.filter((t) => !isJoker(t)), max: 3 },
      ]).view;
    const good = decide(view('J J F F 2B 2B 2B 4B 4B 4B 6B 6B 9D'), 'expert');
    if (good.type !== 'courtesy') throw new Error();
    expect(kindsIn(good.tiles)).toEqual(['9D']);
    for (const d of DIFFICULTIES) {
      const poor = view('F F 2B 2B 4B 5D 9C 9D 3D N 1C 3C 7C');
      const action = decide(poor, d);
      expect(isOffered(poor, action)).toBe(true);
      expect(action.type === 'courtesy' && action.tiles.length).toBe(3);
    }
  });
});

describe('defence', () => {
  it('reads the hand behind the exposures', () => {
    const { view } = turnView(late);
    const { wins } = assessDanger(openMind({ view, card: EXAMPLE_CARD, difficulty: 'expert', rng: createRng('x') }));
    expect(wins[k('8C')]).toBeGreaterThan(0.1);
    expect(wins[k('8C')]).toBeGreaterThan(10 * wins[k('8D')]);
    expect(discards(view, 'expert')).not.toContain('8C');
  });

  it('knows that a tile somebody just ignored is safe', () => {
    const { view } = turnView({ ...late, discards: [[1, 'E'], [2, '8C'], [3, '1C']] });
    expect(refusedBy(view, 1)).toEqual(new Set([k('E'), k('8C'), k('1C')]));
    const { wins } = assessDanger(openMind({ view, card: EXAMPLE_CARD, difficulty: 'expert', rng: createRng('x') }));
    expect(wins[k('8C')]).toBeLessThan(0.05);
  });

  it('does not fear dead players', () => {
    const { view } = turnView({ ...late, dead: [1] });
    const { wins } = assessDanger(openMind({ view, card: EXAMPLE_CARD, difficulty: 'expert', rng: createRng('x') }));
    expect(wins[k('8C')]).toBeLessThan(0.05);
  });

  it('takes more exposures and a shorter wall as warnings', () => {
    expect(readiness(9, 0.8)).toBeGreaterThan(readiness(3, 0.8));
    expect(readiness(6, 0.8)).toBeGreaterThan(readiness(6, 0.2));
    expect(readiness(12, 0.1)).toBeGreaterThan(0.8);
    expect(readiness(9, 0.1)).toBeGreaterThan(readiness(8, 0.1));
  });
});

describe('contract', () => {
  it('is deterministic and leaves the view alone', () => {
    const state = createGame({ card: EXAMPLE_CARD, rules: { ...DEFAULT_RULES } }, 'same');
    const view = viewFor(state, 0);
    const before = structuredClone(view);
    for (const d of DIFFICULTIES) expect(decide(view, d, 'a')).toEqual(decide(view, d, 'a'));
    expect(view).toEqual(before);
  });

  it('plays legally with random racks, whatever the card', () => {
    const rng = createRng('fuzz');
    const wall = ALL_KINDS.filter((x) => x !== 'X').flatMap((x) => Array<TileKind>(x === 'F' || x === 'J' ? 8 : 4).fill(x));
    const tiny: Card = { ...EXAMPLE_CARD, id: 'user:tiny', hands: [EXAMPLE_CARD.hands[2]] };
    for (let i = 0; i < 150; i++) {
      const rack = rng.shuffle(wall).slice(0, 14).join(' ');
      const view = i % 3 === 0 ? passView({ rack }, i % 2 === 0 ? 3 : 0).view : turnView({ rack, wallCount: rng.int(99) }).view;
      for (const d of DIFFICULTIES) expect(isOffered(view, decide(view, d, `${i}`, i % 2 === 0 ? tiny : EXAMPLE_CARD))).toBe(true);
    }
  });

  it('has nothing to do when it is not its turn', () => {
    const { view } = table({ rack: 'N' }, { type: 'draw', seat: 1 }, () => []);
    expect(() => chooseBotAction({ view, card: EXAMPLE_CARD, difficulty: 'expert', rng: createRng('x') })).toThrow();
  });
});

describe('fallbackAction', () => {
  const ok = (view: SeatView, expected: Partial<SeatAction>): void => {
    const action = fallbackAction(view);
    expect(isOffered(view, action)).toBe(true);
    expect(action).toMatchObject(expected);
  };

  it('always finds the cheapest legal answer', () => {
    ok(passView({ rack: 'J 1B 2B 3B 4B' }, 3).view, { type: 'pass', blind: 0 });
    ok(claimView({ rack: '4B 4B 5B' }, 3, '4B', [3]).view, { type: 'claim', claim: { type: 'pass' } });
    ok(table({ rack: 'N' }, { type: 'draw', seat: 0 }, () => [{ type: 'draw' }]).view, { type: 'draw' });
    ok(turnView({ rack: '1B 2B J' }).view, { type: 'discard' });
  });

  it('discards the drawn tile, or else something that is not a joker', () => {
    const { view, own } = turnView({ rack: '1B 2B J' });
    expect(fallbackAction(view)).toMatchObject({ tile: own('2B')[0] });
    view.phase = { type: 'turn', seat: 0, after: 'draw', drawn: own('1B')[0] };
    expect(fallbackAction(view)).toMatchObject({ tile: own('1B')[0] });
    expect(fallbackAction(turnView({ rack: 'J J' }).view)).toMatchObject({ type: 'discard' });
  });
});
