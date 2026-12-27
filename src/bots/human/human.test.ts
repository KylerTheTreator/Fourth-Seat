/** What a person would do and would never do, each over many players (tempers). See docs/research/HUMAN_BOTS.md. */
import { describe, expect, it } from 'vitest';
import { BUNDLED_CARDS, findWinningHands } from '../../card';
import { EXAMPLE_CARD, WINNING_RACKS } from '../../card/fixtures';
import type { Card } from '../../card/types';
import { ALL_KINDS, createRng, isJoker, kindIndex, kindOf } from '../../core';
import type { Seat, TileId, TileKind } from '../../core';
import type { SeatView } from '../../engine/types';
import { decideBot } from '../index';
import type { BotDecision, BotDifficulty, BotMemory } from '../index';
import { playGame } from '../testing/arena';
import { DIFFICULTIES, claimView, isOffered, passView, table, tiles, turnView } from '../testing/views';

const PEOPLE = Array.from({ length: 40 }, (_, i) => `person ${i}`);
const TRAINED = ['intermediate', 'expert'] as const;

function ask(view: SeatView, difficulty: BotDifficulty, temper = 'x', memory: BotMemory | null = null, card: Card = EXAMPLE_CARD, seed = 'luck'): BotDecision {
  const decision = decideBot({ view, card, difficulty, rng: createRng(seed), temper, memory });
  expect(isOffered(view, decision.action)).toBe(true);
  return decision;
}
/** The kind thrown, or the type of the move if it is another one. */
const thrown = ({ action }: BotDecision): string => (action.type === 'discard' ? kindOf(action.tile) : action.type);
const all = (view: SeatView, difficulty: BotDifficulty): BotDecision[] => PEOPLE.map((p) => ask(view, difficulty, p));
const kinds = (ids: readonly TileId[]): TileKind[] => ids.map(kindOf);
const calls = (d: BotDecision): boolean => d.action.type === 'claim' && d.action.claim.type === 'expose';

/** Two groups short of an evens hand in cracks, with 222 444 666 shown: waits for FF or 888. */
const DANGER = { exposures: { 1: ['2C 2C 2C', '4C 4C 4C', '6C 6C 6C'] } };

describe('discards', () => {
  it.each(DIFFICULTIES)('%s keeps what its hand needs while there is junk', (difficulty) => {
    const { view } = turnView({ rack: 'F F 2B 2B 4B 4B 4B 6B 6B 8B 8B 9D N 1C' });
    for (const d of all(view, difficulty)) expect(['9D', 'N', '1C']).toContain(thrown(d));
  });

  it.each(DIFFICULTIES)('%s does not throw a joker from a live hand', (difficulty) => {
    for (const rack of ['F 2B 2B 4B 4B 6B 8B 9D N 1C 3C J J J', 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B J J 9C']) {
      for (const d of all(turnView({ rack }).view, difficulty)) expect(thrown(d)).not.toBe('J');
    }
  });

  it.each(DIFFICULTIES)('%s gives the same answer to the same question, whatever the dice', (difficulty) => {
    const { view } = turnView({ rack: '1B 2B 5C 9C 9D 3D N E GD F 6D 7C 5B 8D' });
    for (const p of PEOPLE.slice(0, 10)) expect(ask(view, difficulty, p, null, EXAMPLE_CARD, 'a')).toEqual(ask(view, difficulty, p, null, EXAMPLE_CARD, 'b'));
  });

  it.each(TRAINED)('%s does not feed three exposures with a tile it does not need', (difficulty) => {
    const { view } = turnView({ rack: 'F F 2D 2D 4D 4D 4D 6D 6D 8D 8D 8C 9B 5C', ...DANGER, wallCount: 40 });
    for (const d of all(view, difficulty)) expect(['9B', '5C']).toContain(thrown(d));
  });

  describe('with groups on the table that fit one hand only', () => {
    const PRACTICE = BUNDLED_CARDS[0];
    const answers = (view: SeatView, d: BotDifficulty) => PEOPLE.map((p) => thrown(ask(view, d, p, null, PRACTICE)));

    it('an expert reads one group: five dragons mean flowers', () => {
      const { view } = turnView({ rack: 'F 9D 2B 2B 3B 3B 4B 4B 5C 5C 5C 6C 6C J', exposures: { 3: ['GD GD GD J J'] }, wallCount: 60 });
      expect(answers(view, 'expert')).not.toContain('F');
    });

    it('an expert one tile from winning still does not throw it late while something safe is left', () => {
      const setup = { rack: 'F 4B 4B 3C 3C 5D 5D 5D J J', exposures: { 0: ['F F F F'], 3: ['GD GD GD GD J'] }, wallCount: 12 };
      expect(answers(turnView(setup).view, 'expert')).not.toContain('F');
    });

    it.each(TRAINED)('%s knows a section when two groups point to it: threes and nines ask for sixes', (difficulty) => {
      const setup = { rack: '6B 1D 1B 1B 2C 2C 2C 4D 4D 4D 5D 5D N N', exposures: { 2: ['3C 3C 3C', '9B 9B 9B'] }, wallCount: 58 };
      expect(answers(turnView(setup).view, difficulty)).not.toContain('6B');
    });

    it.each(TRAINED)('%s reads two groups', (difficulty) => {
      const alert = answers(turnView({ rack: 'F 9D 9B 2B 2B 3B 3B 4B 4B 5C 5C 6C 6C J', exposures: { 3: ['1B 1B 1B', 'GD GD GD GD'] }, wallCount: 28 }).view, difficulty);
      expect(new Set(alert)).not.toContain('F');
    });
  });

  it.each(TRAINED)('%s goes on playing with two jokers in the hand, whatever others show', (difficulty) => {
    const { view } = turnView({ rack: '1B 3B 5C 7C 9C 1D N N E GD RD WD J J', ...DANGER, wallCount: 45 });
    for (const d of all(view, difficulty)) expect(d.memory!.stage).not.toBe('dogging');
  });

  it('a beginner does not notice what others show', () => {
    const { view } = turnView({ rack: 'F F 2D 2D 4D 4D 4D 6D 6D 8D 8D 8C 9B 5C', ...DANGER, wallCount: 40 });
    const fed = all(view, 'beginner').filter((d) => thrown(d) === '8C').length;
    expect(fed).toBeGreaterThan(5);
  });
});

describe('swaps and wins', () => {
  const FREE = { rack: 'F F 2B 2B 4B 4B 4B 6B 6B 8B 8B 5D N 1C', exposures: { 2: ['5D 5D J'] } };

  it('an expert takes every joker for a tile it has no use for; a club player misses some, but not for the tile just drawn', () => {
    const built = turnView(FREE);
    const taken = (difficulty: BotDifficulty): number => all(built.view, difficulty).filter((d) => d.action.type === 'exchangeJoker').length;
    expect(taken('expert')).toBe(PEOPLE.length);
    expect(taken('intermediate')).toBeGreaterThan(PEOPLE.length / 3);
    built.view.phase = { type: 'turn', seat: 0, after: 'draw', drawn: built.own('5D')[0] };
    expect(taken('intermediate')).toBe(PEOPLE.length);
  });

  it('a beginner overlooks many, fewer when it has just drawn the tile', () => {
    const built = turnView(FREE);
    const seen = (): number => all(built.view, 'beginner').filter((d) => d.action.type === 'exchangeJoker').length;
    const old = seen();
    expect(old).toBeGreaterThan(0);
    expect(old).toBeLessThan(PEOPLE.length / 2);
    built.view.phase = { type: 'turn', seat: 0, after: 'draw', drawn: built.own('5D')[0] };
    expect(seen()).toBeGreaterThan(Math.max(2 * old, PEOPLE.length / 4));
  });

  it.each(DIFFICULTIES)('%s never misses a win: by swap, on a discard, on its turn', (difficulty) => {
    const swap = turnView({ rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 5D', exposures: { 2: ['5D 5D J'] } }).view;
    const claim = claimView({ rack: WINNING_RACKS['news-pairs'].slice(1).join(' ') }, 2, 'N', []).view;
    const matches = findWinningHands(EXAMPLE_CARD, WINNING_RACKS['news-pairs'], []);
    claim.legal = [{ type: 'claim', exposures: [], mahjong: matches }];
    const turn = turnView({ rack: WINNING_RACKS['news-pairs'].join(' ') }, [{ type: 'mahjong', matches }]).view;
    for (const p of PEOPLE) {
      expect(ask(swap, difficulty, p).action.type).toBe('exchangeJoker');
      expect(ask(claim, difficulty, p).action).toMatchObject({ claim: { type: 'mahjong' } });
      expect(ask(turn, difficulty, p).action.type).toBe('mahjong');
    }
  });

  it('uses a blank to fetch the tile that is needed', () => {
    const { view } = turnView({ rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B X', discards: [[1, 'N'], [2, '8B'], [3, '1C']], rules: { blanks: 4 } });
    const [blank] = view.rack.filter((t) => kindOf(t) === 'X');
    view.legal.push({ type: 'exchangeBlank', blanks: [blank], discards: view.discards.map((d) => d.tile) });
    for (const d of DIFFICULTIES) expect(ask(view, d).action).toMatchObject({ type: 'exchangeBlank', blank, discard: view.discards[1].tile });
  });

  it('points out a dead hand once at most', () => {
    const { view } = turnView({
      rack: '1B 2C 3D 5B 9C N E GD 7D 7C 6D 8D 8D 8D', exposures: { 1: ['2B 2B 2B'], 2: ['2C 2C 2C', '9D 9D 9D'] }, rules: { deadHandMode: 'manual' },
    });
    view.legal.push({ type: 'challenge', targets: [1, 2] });
    const first = PEOPLE.map((p) => ({ p, d: ask(view, 'expert', p) })).filter(({ d }) => d.action.type === 'challenge');
    expect(first.length).toBeGreaterThan(PEOPLE.length / 2);
    for (const { p, d } of first) {
      expect(d.action).toMatchObject({ target: 2 });
      expect(ask(view, 'expert', p, d.memory).action.type).toBe('discard');
    }
  });
});

describe('calls', () => {
  it('a beginner calls for the first group that fits; a club player waits until the hand has taken shape', () => {
    const { view } = claimView({ rack: '4B 4B 2B 6B 9D 9C N 1C 5C 3D 7D RD F' }, 3, '4B', [3]);
    expect(all(view, 'beginner').filter(calls).length).toBeGreaterThan(PEOPLE.length / 2);
    expect(all(view, 'intermediate').filter(calls)).toHaveLength(0);
  });

  it.each(TRAINED)('%s calls for a group that brings a good hand forward', (difficulty) => {
    const { view } = claimView({ rack: 'F F 2B 2B 4B 4B 6B 6B 6B 8B 8B 8B 9D' }, 3, '4B', [3]);
    expect(all(view, difficulty).filter(calls)).toHaveLength(PEOPLE.length);
  });

  it.each(DIFFICULTIES)('%s does not show a big group made of jokers early on', (difficulty) => {
    const { view } = claimView({ rack: '1D 3D 5B 9C 2C N E RD RD 7B J J J', wallCount: 90 }, 3, 'RD', [3, 4]);
    for (const d of all(view, difficulty)) {
      if (d.action.type === 'claim' && d.action.claim.type === 'expose') expect(d.action.claim.tiles.filter(isJoker).length).toBeLessThan(2);
    }
  });

  it.each(TRAINED)('%s shows nothing for a hand that can hardly be finished any more', (difficulty) => {
    const rack = 'F F 2B 2B 4B 4B 6B 6B 8B 8B N 9D 1C';
    const offer = (wallCount: number) => all(claimView({ rack, wallCount }, 3, '4B', [3]).view, difficulty).filter(calls).length;
    expect(offer(60)).toBeGreaterThan(0);
    expect(offer(17)).toBe(0);
  });

  it('an expert shows no joker early for a hand that has far to go, but does so for one that is close', () => {
    const far = claimView({ rack: '4B 4C J 2B 6B 9D N 1C 5C 3D 7D RD F', wallCount: 88 }, 3, '4B', [3]).view;
    expect(all(far, 'expert').filter(calls)).toHaveLength(0);
    const close = claimView({ rack: 'F F 2B 2B 2B 4B J 6B 6B 6B 8B 8B 9D', wallCount: 88 }, 3, '4B', [3]).view;
    expect(all(close, 'expert').filter(calls)).toHaveLength(PEOPLE.length);
  });

  it('does not pick up what it has just thrown away as useless', () => {
    const { view } = claimView({ rack: 'F F 2B 2B 4B 4B 6B 6B 6B 8B 8B 8B 9D' }, 3, '4B', [3]);
    const { memory } = ask(view, 'expert');
    expect(calls(ask(view, 'expert', 'x', { ...memory!, thrown: [kindIndex('4B')] }))).toBe(false);
  });

  it('never lets the pause in a call window depend on the tiles', () => {
    for (const rack of ['F F 2B 2B 4B 4B 6B 6B 6B 8B 8B 8B 9D', '1B 4B 4B 5C 9C 9D 3D N E GD F 6D 7C']) {
      for (const d of DIFFICULTIES) for (const p of PEOPLE) expect(ask(claimView({ rack }, 3, '4B', [3]).view, d, p).effort).toBe(1);
    }
  });
});

describe('the plan', () => {
  /** Turns one after the other: each rack is what it holds then. */
  function turns(difficulty: BotDifficulty, racks: string[], setup: Partial<Parameters<typeof turnView>[0]> = {}, temper = 'x'): BotDecision[] {
    let memory: BotMemory | null = null;
    return racks.map((rack, i) => {
      const { view } = turnView({ ...setup, rack });
      view.eventCount = 20 + 10 * i;
      const d = ask(view, difficulty, temper, memory);
      memory = JSON.parse(JSON.stringify(d.memory)) as BotMemory;
      return d;
    });
  }

  it.each(DIFFICULTIES)('%s does not change it for one draw', (difficulty) => {
    for (const p of PEOPLE) {
      const [a, b] = turns(difficulty, ['F 2B 2B 4B 4B 6B 6B 8B 3D N 1C 9C RD 5D', 'F 2B 2B 4B 4B 6B 6B 8B 3D N 1C 9C RD RD'], {}, p);
      expect(b.memory!.lead).toBe(a.memory!.lead);
    }
  });

  it.each(DIFFICULTIES)('%s looks at its jokers first: they pull it away from hands of pairs', (difficulty) => {
    const pairs = new Set(BUNDLED_CARDS[0].hands.filter((h) => h.groups.every((g) => g.size < 3)).map((h) => h.id));
    const aims = (rack: string): number =>
      PEOPLE.filter((p) => pairs.has(ask(turnView({ rack }).view, difficulty, p, null, BUNDLED_CARDS[0]).memory!.lead!)).length;
    expect(aims('N E 7B 7B 7C 7C 7D 7D RD 9D 4B J J J')).toBeLessThan(PEOPLE.length / 10);
    if (difficulty !== 'beginner') expect(aims('N E W S 7B 7B 7C 7C 7D 7D RD RD 4B 1C')).toBeGreaterThan(PEOPLE.length / 2);
  });

  it('beginners seldom go for hands that allow no calls', () => {
    const hidden = new Set(BUNDLED_CARDS[0].hands.filter((h) => h.concealed).map((h) => h.id));
    for (const rack of ['1B 2B 3B 4B 4C 6C 7C 1D 9D N S F RD J', 'F F 2B 4B 6B 8B 6C 6C 8D 1D N 3C 9C 5B']) {
      const leads = PEOPLE.map((p) => ask(turnView({ rack }).view, 'beginner', p, null, BUNDLED_CARDS[0]).memory!.lead!);
      expect(leads.filter((l) => hidden.has(l)).length).toBeLessThan(PEOPLE.length / 5);
    }
  });

  it('beginners do not all fall for the same hand', () => {
    const leads = new Map<string, number>();
    for (const p of PEOPLE) {
      const { lead } = ask(turnView({ rack: '1B 2B 3B 4B 4C 6C 7C 1D 9D N S F RD J' }).view, 'beginner', p, null, BUNDLED_CARDS[0]).memory!;
      leads.set(lead!, (leads.get(lead!) ?? 0) + 1);
    }
    expect(Math.max(...leads.values())).toBeLessThan(PEOPLE.length / 2);
  });

  it('is given up when it has become impossible: at once by those who look, later by a beginner', () => {
    const rack = 'E W S 7B 7B 7C 7C 7D 7D RD RD 1B 4C 5D';
    const gone: [Seat, TileKind][] = [[1, 'N'], [2, 'N'], [3, 'N'], [1, 'N']];
    const { memory } = ask(turnView({ rack }).view, 'expert');
    expect(memory!.lead).toBe('news-pairs');
    const view = turnView({ rack, discards: gone }).view;
    for (const d of TRAINED) {
      const after = ask(view, d, 'x', memory);
      expect(after.memory!.lead).not.toBe('news-pairs');
      expect(after.memory!.dropped).toEqual(['news-pairs']);
      expect(after.effort).toBeGreaterThan(1.2);
    }
    let blind = memory;
    const leads = Array.from({ length: 6 }, () => (blind = ask(view, 'beginner', 'x', blind).memory)!.lead);
    expect(leads[0]).toBe('news-pairs');
    expect(leads.at(-1)).not.toBe('news-pairs');
  });

  it('never goes back to a hand it gave up', () => {
    const racks = ['N E W S 7B 7B 7C 7C 7D 7D RD RD 1B 4C', 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B N E', 'N E W S 7B 7B 7C 7C 7D 7D RD RD WD 4C'];
    const leads = turns('expert', racks).map((d) => d.memory!.lead);
    expect(leads.slice(0, 2)).toEqual(['news-pairs', 'evens-pungs']);
    expect(leads[2]).not.toBe('news-pairs');
  });

  it.each(TRAINED)('%s stops building once it has given up, and shows nothing', (difficulty) => {
    const hopeless = turnView({ rack: '1B 3B 5C 7C 9C 1D N N E GD RD WD 8C 3C', ...DANGER, wallCount: 12 }).view;
    const { memory } = ask(hopeless, difficulty);
    expect(memory!.stage).toBe('dogging');
    const good = turnView({ rack: 'F F 2B 2B 2B 4B 4B 4B 6B 6B 6B 8B 1D 9D', wallCount: 10 }).view;
    expect(ask(good, difficulty, 'x', memory).memory!.stage).toBe('dogging');
    const offer = claimView({ rack: 'F F 2B 2B 4B 4B 6B 6B 6B 8B 8B 8B 9D' }, 3, '4B', [3]).view;
    expect(calls(ask(offer, difficulty, 'x', memory))).toBe(false);
  });

  it('starts afresh in a new game or without a memory', () => {
    const { view } = turnView({ rack: 'F F 2B 2B 4B 4B 4B 6B 6B 8B 8B 9D N 1C' });
    const old = { ...ask(view, 'expert').memory!, lead: 'news-pairs', dropped: ['evens-pungs'], stage: 'dogging' as const, events: 999 };
    for (const memory of [old, { ...old, events: 0, cardId: 'user:other' }, { ...old, events: 0, seat: 2 as const }]) {
      expect(ask(view, 'expert', 'x', memory)).toEqual(ask(view, 'expert'));
    }
  });

  it('takes a hard choice more time than junk drawn and thrown back', () => {
    const easy = turnView({ rack: 'F F 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 8B 9D' });
    easy.view.phase = { type: 'turn', seat: 0, after: 'draw', drawn: easy.own('9D')[0] };
    const hard = turnView({ rack: 'F F 2B 2B 4B 4B 4B 6B 6B 6B 8B 8B 8B J', wallCount: 50 }).view;
    for (const p of PEOPLE) expect(ask(easy.view, 'beginner', p).effort).toBeLessThan(ask(hard, 'beginner', p).effort);
  });
});

describe('Charleston', () => {
  it.each(TRAINED)('%s passes what no hand needs, never a joker', (difficulty) => {
    const { view } = passView({ rack: 'J J F F 2B 2B 4B 4B 6B 8B N 9D 5C' });
    for (const { action } of all(view, difficulty)) {
      if (action.type !== 'pass') throw new Error();
      expect(new Set(kinds(action.tiles))).toEqual(new Set(tiles('N 9D 5C')));
    }
  });

  it.each(DIFFICULTIES)('%s stops only with a hand worth protecting', (difficulty) => {
    const vote = (rack: string) =>
      table({ rack, wallCount: 99 }, { type: 'charlestonVote', ready: [false, false, false, false], mine: null }, () => [{ type: 'charlestonVote' }]).view;
    expect(ask(vote('J F F 2B 2B 2B 4B 4B 4B 6B 6B 8B 8B'), difficulty).action).toMatchObject({ stop: true });
    expect(ask(vote('1B 2B 5C 9C 9D 3D N E GD F 6D 7C 5B'), difficulty).action).toMatchObject({ stop: false });
  });

  it('some are content with ten tiles in place and stop, others go on', () => {
    const { view } = table({ rack: 'F F 2B 2B 2B 4B 4B 6B 6B 8B N 9D 5C', wallCount: 99 }, { type: 'charlestonVote', ready: [false, false, false, false], mine: null }, () => [{ type: 'charlestonVote' }]);
    const stops = all(view, 'expert').filter(({ action }) => action.type === 'charlestonVote' && action.stop).length;
    expect(stops).toBeGreaterThan(0);
    expect(stops).toBeLessThan(PEOPLE.length);
  });

  it.each(TRAINED)('%s offers only what it can spare on the courtesy pass', (difficulty) => {
    const offer = (rack: string): number => {
      const { view } = table({ rack, wallCount: 99 }, { type: 'courtesy' } as Parameters<typeof table>[1], (own) => [{ type: 'courtesy', tiles: own.filter((t) => !isJoker(t)), max: 3 }]);
      const { action } = ask(view, difficulty);
      return action.type === 'courtesy' ? action.tiles.length : -1;
    };
    expect(offer('J F F 2B 2B 2B 4B 4B 4B 6B 6B 8B 9D')).toBe(1);
    expect(offer('1B 2B 5C 9C 9D 3D N E GD J 6D 7C 5B')).toBeGreaterThan(1);
  });

  it('passes blind rather than break up a good hand, only where allowed', () => {
    const rack = 'J F F 2B 2B 2B 4B 4B 4B 6B 6B 8B 9D';
    expect(ask(passView({ rack }, 3).view, 'expert').action).toMatchObject({ type: 'pass', blind: 2 });
    expect(ask(passView({ rack }, 0).view, 'expert').action).toMatchObject({ type: 'pass', blind: 0 });
  });
});

describe('any card, any rack', () => {
  it('always finds a legal move', () => {
    const rng = createRng('fuzz');
    const wall = ALL_KINDS.filter((x) => x !== 'X').flatMap((x) => Array<TileKind>(x === 'F' || x === 'J' ? 8 : 4).fill(x));
    const tiny: Card = { ...EXAMPLE_CARD, id: 'user:tiny', hands: [EXAMPLE_CARD.hands[2]] };
    for (let i = 0; i < 150; i++) {
      const rack = rng.shuffle(wall).slice(0, 14).join(' ');
      const { view } = i % 3 === 0 ? passView({ rack }, i % 2 === 0 ? 3 : 0) : turnView({ rack, wallCount: rng.int(99) });
      for (const d of DIFFICULTIES) ask(view, d, `${i}`, null, i % 2 === 0 ? tiny : EXAMPLE_CARD);
    }
  });

  it.each(BUNDLED_CARDS.map((c) => [c.name, c] as const))('plays the %s with few and lasting changes of plan', { timeout: 60_000 }, (_name, card) => {
    const chairs = (['beginner', 'intermediate', 'expert', 'intermediate'] as const).map((difficulty) => ({ difficulty, style: 'human' as const }));
    let changes = 0;
    for (let g = 0; g < 3; g++) {
      const plans: string[][] = [[], [], [], []];
      playGame(`${card.id}:${g}`, chairs, ({ seat, action, decision }) => {
        const lead = decision.memory?.lead;
        if (action.type === 'discard' && lead && plans[seat].at(-1) !== lead) plans[seat].push(lead);
      }, undefined, card);
      for (const p of plans) {
        expect(new Set(p).size).toBe(p.length); // nobody takes up a hand twice
        changes += Math.max(0, p.length - 1);
      }
    }
    expect(changes / 12).toBeLessThan(2);
  });
});
