/**
 * How the bundled cards play: four bots of one level play many games per card, and the report lists wall games, length
 * and how often each hand wins. Used to tune the cards; the default run only checks that a game on each card ends.
 *   BALANCE=200 npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/bots/cardBalance.test.ts
 * Optional: BALANCE_CARD=starter (part of a card id), BALANCE_LEVEL=expert, BALANCE_SEED=other.
 */
import { describe, expect, it } from 'vitest';
import { BUNDLED_CARDS, handText } from '../card';
import type { Card } from '../card';
import { SEATS, createRng } from '../core';
import { DEFAULT_RULES, applyAction, createGame, pendingSeats, viewFor } from '../engine';
import type { Action, GameResult } from '../engine';
import { chooseBotAction } from './index';
import type { BotDifficulty } from './types';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const GAMES = Number(env.BALANCE ?? 0);
const LEVEL = (env.BALANCE_LEVEL ?? 'intermediate') as BotDifficulty;
const SEED = env.BALANCE_SEED ?? 'balance';
const HOUR = 3_600_000;

function play(card: Card, seed: string): { result: GameResult; discards: number } {
  let state = createGame({ card, rules: { ...DEFAULT_RULES } }, seed);
  const rngs = SEATS.map((s) => createRng(`${seed}:bot${s}`));
  let discards = 0;
  for (let n = 0; n < 3000; n++) {
    if (state.phase.type === 'gameOver') return { result: state.phase.result, discards };
    const seat = pendingSeats(state)[0];
    let action: Action;
    if (seat !== undefined) action = chooseBotAction({ view: viewFor(state, seat), card, difficulty: LEVEL, rng: rngs[seat], temper: `${seed}:bot${seat}` });
    else if (state.phase.type === 'callWindow') action = { type: 'closeCallWindow', tile: state.phase.tile };
    else throw new Error(`${seed}: nobody to act in ${state.phase.type}`);
    const next = applyAction(state, action);
    if (!next.ok) throw new Error(`${seed}: ${JSON.stringify(action)} -> ${next.error.message}`);
    state = next.state;
    if (action.type === 'discard') discards++;
  }
  throw new Error(`${seed}: does not end`);
}

describe.each(BUNDLED_CARDS.map((c) => [c.name, c] as const))('%s', (_name, card) => {
  it('bots finish a game', { timeout: 60_000 }, () => {
    expect(play(card, 'balance:0').discards).toBeGreaterThan(0);
  });

  it.runIf(GAMES > 0 && card.id.includes(env.BALANCE_CARD ?? ''))('balance report', { timeout: 2 * HOUR }, () => {
    const wins = new Map(card.hands.map((h) => [h.id, 0]));
    let walls = 0;
    let discards = 0;
    let won = 0;
    for (let g = 0; g < GAMES; g++) {
      const game = play(card, `${SEED}:${g}`);
      discards += game.discards;
      if (game.result.type === 'wall') walls++;
      if (game.result.type !== 'mahjong') continue;
      const { handId } = game.result.match;
      wins.set(handId, wins.get(handId)! + 1);
      won += game.discards;
    }
    const percent = (n: number): string => `${((100 * n) / GAMES).toFixed(1)}%`.padStart(6);
    const total = [...wins.values()].reduce((a, b) => a + b, 0);
    console.log([
      `${card.name}, 4 x ${LEVEL}, ${GAMES} games: wall games ${percent(walls)}, ${(discards / GAMES).toFixed(1)} discards per game (${(won / total).toFixed(1)} when won)`,
      ...card.sections.map((s) => `  ${percent(card.hands.filter((h) => h.section === s.id).reduce((n, h) => n + wins.get(h.id)!, 0))} ${s.name}`),
      ...card.hands.map((h) => `  ${percent(wins.get(h.id)!)} ${h.concealed ? 'C' : 'X'}${h.value} ${h.id.padEnd(18)} ${handText(h)}`),
      `  never won: ${card.hands.filter((h) => wins.get(h.id) === 0).map((h) => h.id).join(', ') || 'none'}`,
    ].join('\n'));
  });
});
