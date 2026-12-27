import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_CARD } from '../../card/fixtures';
import { BUNDLED_CARDS } from '../../card';
import { judgeAction } from '../../bots';
import { claimView, passView, turnView } from '../../bots/testing/views';
import type { SeatAction } from '../../engine';
import { explain } from './explain';
import type { Names } from './explain';
import { position } from './position';
import { accuracyOf, mattered, rate } from './rate';
import { MAX_REPLAYS, clearReplays, findReplay, hasReplay, listReplays, noteScore, saveReplay } from './records';
import { runInSlices } from './slices';
import { botGame } from './testing/botGames';
import { targetChanges } from './tips';

const WHO: Names = ['You', 'Ada', 'Ben', 'Cleo'];

describe('ratings', () => {
  it('follow the share of the position given away', () => {
    expect(rate(0, 'none', false, true)).toBe('best');
    expect(rate(0.04, 'hopes', false, true)).toBe('good');
    expect(rate(0.1, 'hopes', false, true)).toBe('inaccuracy');
    expect(rate(0.3, 'hopes', false, true)).toBe('mistake');
    expect(rate(0.6, 'hopes', false, true)).toBe('blunder');
    expect(rate(0.3, 'hopes', true, true)).toBe('missedCall');
    expect(rate(0.03, 'hopes', true, true)).toBe('good');
    expect(rate(1, 'win', true, true)).toBe('missedWin');
  });

  it('give no star where there was nothing to find, but still name what was given away', () => {
    expect(rate(0, 'none', false, false)).toBe('fine');
    expect(rate(0.04, 'hopes', false, false)).toBe('fine');
    expect(rate(0.3, 'hopes', false, false)).toBe('mistake');
    expect(mattered({ open: 1, typical: 0 })).toBe(false);
    expect(mattered({ open: 0.8, typical: 0.2 })).toBe(false);
    expect(mattered({ open: 0.1, typical: 0.01 })).toBe(false);
    expect(mattered({ open: 0.1, typical: 0.4 })).toBe(true);
  });

  it('the score compares with play at random, and one blunder among many good moves shows', () => {
    const good = Array.from({ length: 30 }, () => ({ loss: 0, typical: 0.2 }));
    expect(accuracyOf(good)).toBeCloseTo(100);
    expect(accuracyOf([...good, { loss: 1, typical: 0.3 }])!).toBeLessThan(85);
    expect(accuracyOf(good.map(({ typical }) => ({ loss: typical, typical })))!).toBeLessThan(35);
    // Moves that could not go wrong do not lift it.
    const poor = [{ loss: 0.5, typical: 0.4 }];
    expect(accuracyOf([...poor, ...Array.from({ length: 50 }, () => ({ loss: 0, typical: 0 }))])).toBeCloseTo(accuracyOf(poor)!);
    expect(accuracyOf([])).toBeNull();
  });
});

describe('judging a move', () => {
  const judge = (view: Parameters<typeof judgeAction>[0], action: SeatAction) => judgeAction(view, EXAMPLE_CARD, action);

  it('a win not declared costs everything', () => {
    const { view } = claimView({ rack: '1B 1B 1B 2C 2C 2C 3D 3D 3D 4B 4B 4B 5B' }, 1, '5B', []);
    const legal = view.legal[0];
    if (legal.type !== 'claim') throw new Error('no claim');
    legal.mahjong = [{ handId: 'x', section: '', value: 25, concealed: false, groups: [], jokers: 0, singlesAndPairs: false }];
    const verdict = judge(view, { type: 'claim', seat: 0, claim: { type: 'pass' } });
    expect(verdict).toMatchObject({ loss: 1, because: 'win', best: { type: 'claim', claim: { type: 'mahjong' } } });
  });

  it('letting a tile go that no hand could use is no decision', () => {
    const { view } = claimView({ rack: '1B 1B 1B 2C 2C 2C 3D 3D 3D 4B 4B 4B 5B' }, 1, '1B', [3], false);
    expect(judge(view, { type: 'claim', seat: 0, claim: { type: 'pass' } })).toBeNull();
  });

  it('throwing a Joker is worse than throwing a tile no hand needs', () => {
    const { view, own } = turnView({ rack: '2B 2B 4B 4B 4B 6B 6B 8B 8B 8B F F J N' });
    const joker = judge(view, { type: 'discard', seat: 0, tile: own('J')[0] })!;
    const north = judge(view, { type: 'discard', seat: 0, tile: own('N')[0] })!;
    expect(north.loss).toBe(0);
    expect(joker.loss).toBeGreaterThan(0.2);
    expect(joker.best).toEqual({ type: 'discard', seat: 0, tile: own('N')[0] });
  });

  it('a hand far from anything still has something to lose', () => {
    // Seven or more away its worth is a hundredth of a good hand's. Measured against a good hand, every loss vanished.
    const { view, own } = turnView({ rack: '1B 1B 3C 5D 7B 9C 2D 4B 6C 8D N E W S' });
    const losses = view.rack.map((tile) => judge(view, { type: 'discard', seat: 0, tile })!.loss);
    expect(Math.min(...losses)).toBe(0);
    expect(Math.max(...losses)).toBeGreaterThan(0.15);
    expect(judge(view, { type: 'discard', seat: 0, tile: own('N')[0] })!.typical).toBeGreaterThan(0.02);
  });

  it('a Joker is never thrown for free', () => {
    for (const rack of ['1B 3C 5D 7B 9C 2D 4B 6C 8D N E W S J', '2B 2B 2B 4B 4B 4B 6B 6B 8B 8B J J J J', '1B 1B 9C 9C 5D 5D N N E E W W J J']) {
      const { view, own } = turnView({ rack });
      expect(rate(judge(view, { type: 'discard', seat: 0, tile: own('J')[0] })!.loss, 'hopes', false, true)).toMatch(/inaccuracy|mistake|blunder/);
    }
  });

  it('a call that fits no hand on the card throws the hand away', () => {
    const { view } = claimView({ rack: '1B 1B 1B 2C 2C 2C 3D 3D 3D 4B 4B 4B 5B' }, 1, '1B', [3], false);
    const legal = view.legal[0];
    if (legal.type !== 'claim') throw new Error('no claim');
    const { tiles } = legal.exposures[0];
    expect(judge(view, { type: 'claim', seat: 0, claim: { type: 'expose', tiles } })).toMatchObject({ loss: 1, best: { claim: { type: 'pass' } } });
  });

  it('never advises to throw a wild tile while there is another', () => {
    const { view, own } = turnView({ rack: '1B 3C 5D 7B 9C 2D 4B 6C 8D N E W S J' });
    const verdict = judge(view, { type: 'discard', seat: 0, tile: own('N')[0] })!;
    expect(verdict.best).not.toEqual({ type: 'discard', seat: 0, tile: own('J')[0] });
  });

  it('a pass the Expert would make is the best one', () => {
    const { view } = passView({ rack: '2B 2B 4B 4B 6B 8B F F 1C 9D N E 5C' });
    const best = judge(view, { type: 'pass', seat: 0, tiles: view.rack.slice(0, 3), blind: 0 })!.best;
    expect(judge(view, best)).toMatchObject({ loss: 0, because: 'none' });
  });
});

describe('explanations', () => {
  it('name what the discard did to the hand', () => {
    const card = BUNDLED_CARDS[0];
    const { view, own } = turnView({ rack: '2B 2B 2B 4B 4B 4B 6B 6B 8B 8B 8B 8B N E' });
    const action: SeatAction = { type: 'discard', seat: 0, tile: own('6B')[0] };
    const verdict = judgeAction(view, card, action)!;
    const { why } = explain(position(view, card), action, verdict, false, WHO);
    expect(verdict.loss).toBeGreaterThan(0);
    expect(why.length).toBeGreaterThan(20);
    expect(why).not.toMatch(/undefined|null/);
  });
});

describe('changes of the target hand', () => {
  it('count only when the old one is no longer among the closest', () => {
    expect(targetChanges([['a', 'b'], ['b', 'c'], ['b'], ['c', 'd'], ['d']])).toBe(1);
    expect(targetChanges([['a'], ['b'], ['a']])).toBe(2);
    expect(targetChanges([])).toBe(0);
  });
});

describe('the shelf of finished games', () => {
  const store = new Map<string, string>();
  let room = Infinity;
  beforeEach(() => {
    store.clear();
    room = Infinity;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (value.length > room) throw new Error('full');
        store.set(key, value);
      },
      removeItem: (key: string) => void store.delete(key),
    });
    clearReplays();
  });
  const game = botGame('shelf', ['beginner', 'beginner', 'beginner', 'beginner'], EXAMPLE_CARD);

  it('keeps the last ten, newest first, and gives a game back whole', () => {
    for (let i = 0; i < 12; i++) saveReplay({ ...game, id: `g${i}`, finishedAt: i });
    const list = listReplays();
    expect(list.map((g) => g.id)).toEqual(['g11', 'g10', 'g9', 'g8', 'g7', 'g6', 'g5', 'g4', 'g3', 'g2']);
    expect(list).toHaveLength(MAX_REPLAYS);
    expect(findReplay('g5')).toEqual({ ...game, id: 'g5', finishedAt: 5 });
    expect(findReplay('g0')).toBeNull();
    // The card is there once.
    expect(JSON.parse([...store.values()][0]).cards).toHaveLength(1);
  });

  it('remembers a score', () => {
    saveReplay(game);
    expect(listReplays()[0].score).toBeNull();
    noteScore(game.id, 0, 83);
    expect(listReplays()[0].score).toBe(83);
    expect(findReplay(game.id)).toEqual(game);
  });

  it('drops old games when the device is full, and still reviews the last one when nothing fits', () => {
    saveReplay({ ...game, id: 'a' });
    room = [...store.values()][0].length + 100;
    saveReplay({ ...game, id: 'b' });
    expect(listReplays().map((g) => g.id)).toEqual(['b']);
    store.clear();
    room = 10;
    saveReplay({ ...game, id: 'c' });
    expect(listReplays()).toEqual([]);
    expect(hasReplay('c')).toBe(true);
    expect(findReplay('c')?.id).toBe('c');
  });

  it('survives nonsense', () => {
    store.set('amj.replays.v1', '{"version":1,"cards":[{}],"games":[{"id":"x","card":0,"players":[]},7]}');
    expect(findReplay('x')).toBeNull();
    store.set('amj.replays.v1', '[]');
    expect(listReplays()).toEqual([]);
  });
});

describe('slices', () => {
  it('give way in between and can be stopped', async () => {
    vi.useFakeTimers();
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 5));
    function* job(): Generator<number, string, void> {
      for (let i = 0; i < 10; i++) yield i;
      return 'done';
    }
    const seen: number[] = [];
    const done = vi.fn();
    runInSlices(job(), (p) => seen.push(p), done, () => {});
    await vi.runAllTimersAsync();
    expect(done).toHaveBeenCalledWith('done');
    expect(seen.length).toBeGreaterThan(2);
    const never = vi.fn();
    runInSlices(job(), never, never, never)();
    await vi.runAllTimersAsync();
    expect(never).not.toHaveBeenCalled();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
});
