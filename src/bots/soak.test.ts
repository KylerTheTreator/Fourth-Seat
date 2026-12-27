/**
 * Four bots play whole games through the real engine with the practice card. Every action must be legal and every game
 * must end. The default run is a small sample; the long soak plays 200 games per table, or the number you give, and
 * prints the figures per table:
 *   SOAK=1 npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/bots/soak.test.ts
 *   SOAK=1000 npx vitest run ...
 */
import { describe, expect, it } from 'vitest';
import { BUNDLED_CARDS } from '../card';
import type { Card } from '../card';
import { SEATS, createRng } from '../core';
import type { Rng } from '../core';
import { DEFAULT_RULES, applyAction, createGame, pendingSeats, viewFor } from '../engine';
import type { Action, GameState, HouseRules } from '../engine';
import { decideBot } from './index';
import type { BotMemory } from './index';
import { isOffered } from './testing/views';
import type { BotDifficulty } from './types';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const SOAK = Number(env.SOAK ?? 0);
const GAMES = SOAK === 1 ? 200 : SOAK;
const HOUR = 3_600_000;

type Table = readonly [BotDifficulty, BotDifficulty, BotDifficulty, BotDifficulty];
const ALL: Record<BotDifficulty, Table> = {
  beginner: ['beginner', 'beginner', 'beginner', 'beginner'],
  intermediate: ['intermediate', 'intermediate', 'intermediate', 'intermediate'],
  expert: ['expert', 'expert', 'expert', 'expert'],
};

/** Decision time, all games together. */
const clock: Partial<Record<BotDifficulty, { count: number; ms: number; max: number }>> = {};

interface Played {
  state: GameState;
  /** Number of discards, all seats together. */
  turns: number;
  actions: Action[];
}

function play(seed: string, table: Table, rules: HouseRules, card: Card = BUNDLED_CARDS[0]): Played {
  let state = createGame({ card, rules }, seed);
  const rngs = SEATS.map((s) => createRng(`${seed}:bot${s}`));
  const memories: (BotMemory | null)[] = [null, null, null, null];
  const actions: Action[] = [];
  let turns = 0;
  while (state.phase.type !== 'gameOver') {
    if (actions.length > 3000) throw new Error(`${seed}: does not end`);
    const seat = pendingSeats(state)[0];
    let action: Action;
    if (seat === undefined) {
      if (state.phase.type !== 'callWindow') throw new Error(`${seed}: nobody to act in ${state.phase.type}`);
      action = { type: 'closeCallWindow', tile: state.phase.tile };
    } else {
      const view = viewFor(state, seat);
      const difficulty = table[seat];
      const start = performance.now();
      const { action: choice, memory } = decideBot({ view, card, difficulty, rng: rngs[seat], temper: `${seed}:bot${seat}`, memory: memories[seat] });
      const ms = performance.now() - start;
      if (!isOffered(view, choice)) throw new Error(`${seed}: not offered ${JSON.stringify(choice)}`);
      if (choice.type !== 'draw') {
        const time = (clock[difficulty] ??= { count: 0, ms: 0, max: 0 });
        time.count++;
        time.ms += ms;
        time.max = Math.max(time.max, ms);
      }
      memories[seat] = memory;
      action = choice;
    }
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`${seed}: ${JSON.stringify(action)} -> ${result.error.message}`);
    state = result.state;
    actions.push(action);
    if (action.type === 'discard') turns++;
  }
  return { state, turns, actions };
}

interface Tally {
  games: number;
  walls: number;
  turns: number;
  seats: Partial<Record<BotDifficulty, { games: number; wins: number; points: number; dealtIn: number }>>;
}

/** Plays a table type `games` times, moving everybody one seat on after each game. */
function playMany(name: string, table: Table, games: number): Tally {
  const tally: Tally = { games, walls: 0, turns: 0, seats: {} };
  for (let g = 0; g < games; g++) {
    const seated = SEATS.map((s) => table[(s + g) % 4]) as unknown as Table;
    const { state, turns } = play(`${name}:${g}`, seated, { ...DEFAULT_RULES });
    if (state.phase.type !== 'gameOver') throw new Error('not over');
    const { result } = state.phase;
    tally.turns += turns;
    if (result.type === 'wall') tally.walls++;
    for (const s of SEATS) {
      const seat = (tally.seats[seated[s]] ??= { games: 0, wins: 0, points: 0, dealtIn: 0 });
      seat.games++;
      if (result.type !== 'mahjong') continue;
      seat.points += result.score.deltas[s];
      if (result.winner === s) seat.wins++;
      if (result.discarder === s) seat.dealtIn++;
    }
  }
  const percent = (n: number, of: number): string => `${((100 * n) / of).toFixed(1)}%`;
  const rows = Object.entries(tally.seats).map(
    ([who, s]) => `${who}: wins ${percent(s.wins, s.games)}, ${(s.points / s.games).toFixed(1)} points/game, deals in ${percent(s.dealtIn, s.games)}`,
  );
  console.log(`${name} (${games} games): wall games ${percent(tally.walls, games)}, ${(tally.turns / games).toFixed(0)} turns\n  ${rows.join('\n  ')}`);
  return tally;
}

function randomRules(rng: Rng): HouseRules {
  const flip = (): boolean => rng.int(2) === 0;
  return {
    ...DEFAULT_RULES,
    secondCharleston: flip(),
    blindPass: flip(),
    courtesyPass: flip(),
    deadHandMode: flip() ? 'auto' : 'manual',
    deadHandJokersExchangeable: flip(),
    mahjongMode: flip() ? 'guarded' : 'strict',
    hotWall: flip(),
    blanks: flip() ? 0 : 4,
    atomic: flip(),
  };
}

const MIXED: Table = ['beginner', 'expert', 'intermediate', 'expert'];

function playHouseRules(games: number): void {
  for (let g = 0; g < games; g++) {
    const rng = createRng(`house:${g}`);
    const table = SEATS.map(() => rng.pick(['beginner', 'intermediate', 'expert'] as const)) as unknown as Table;
    play(`house:${g}`, table, randomRules(rng));
  }
}

describe('bots through the real engine', () => {
  it('finish games with every action legal', { timeout: 60_000 }, () => {
    for (let g = 0; g < 2; g++) play(`short:${g}`, MIXED, { ...DEFAULT_RULES });
    playHouseRules(5);
  });

  it('play the same game again from the same seed', { timeout: 60_000 }, () => {
    const again = () => play('repeat', MIXED, { ...DEFAULT_RULES }).actions;
    expect(again()).toEqual(again());
  });

  it('manage the largest card a player may import', { timeout: 60_000 }, () => {
    const { hands, ...card } = BUNDLED_CARDS[0];
    const many = Array.from({ length: 200 }, (_, i) => ({ ...structuredClone(hands[i % hands.length]), id: `h${i}` }));
    const before = { ...clock };
    for (const d of ['beginner', 'intermediate', 'expert'] as const) delete clock[d];
    play('large', MIXED, { ...DEFAULT_RULES }, { ...card, hands: many });
    if (SOAK > 0) report('200-hand card');
    Object.assign(clock, before);
  });
});

function report(title: string): void {
  const rows = Object.entries(clock).map(([who, t]) => `${who} ${(t.ms / t.count).toFixed(2)} ms (max ${t.max.toFixed(0)})`);
  console.log(`${title}, time per decision: ${rows.join(', ')}`);
}

describe.runIf(SOAK > 0)('long soak', () => {
  it('keeps to the rules under random house rules', { timeout: HOUR }, () => playHouseRules(GAMES));

  it('plays tables of one level', { timeout: HOUR }, () => {
    for (const [name, table] of Object.entries(ALL)) {
      const { walls } = playMany(`4 x ${name}`, table, GAMES);
      expect(walls).toBeLessThan(GAMES * 0.7);
    }
  });

  it('ranks the levels in mixed tables', { timeout: HOUR }, () => {
    const wins = (tally: Tally, who: BotDifficulty): number => tally.seats[who]!.wins / tally.seats[who]!.games;
    const pair = (a: BotDifficulty, b: BotDifficulty) => playMany(`2 x ${a}, 2 x ${b}`, [a, b, a, b], GAMES);
    const top = pair('expert', 'beginner');
    expect(wins(top, 'expert')).toBeGreaterThan(2 * wins(top, 'beginner'));
    const upper = pair('expert', 'intermediate');
    expect(wins(upper, 'expert')).toBeGreaterThan(wins(upper, 'intermediate'));
    const lower = pair('intermediate', 'beginner');
    expect(wins(lower, 'intermediate')).toBeGreaterThan(wins(lower, 'beginner'));
  });

  it('lets a weaker player win sometimes', { timeout: HOUR }, () => {
    for (const other of ['intermediate', 'expert'] as const) {
      const { seats } = playMany(`beginner against 3 x ${other}`, ['beginner', other, other, other], GAMES);
      expect(seats.beginner!.wins).toBeGreaterThan(0);
    }
    const { seats } = playMany('intermediate against 3 x beginner', ['intermediate', 'beginner', 'beginner', 'beginner'], GAMES);
    expect(seats.intermediate!.wins / GAMES).toBeGreaterThan(0.25);
    playMany('intermediate against 3 x expert', ['intermediate', 'expert', 'expert', 'expert'], GAMES);
    report('Practice card');
  });
});
