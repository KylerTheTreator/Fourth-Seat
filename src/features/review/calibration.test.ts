/**
 * Are the ratings fair? Bots of each level play each other through the real engine, and each game is reviewed for one
 * of them; now and then that one plays at random, which no review may mistake for play.
 *
 * There are two checks because they ask two things. The classic bots are the fixed ladder the judge's limits were written
 * for: they play by the judge's own calculation, so a drop there means that the judge has changed. The human-like bots are
 * the ones people meet: they show whether the scores still make sense for play that is good without being the judge's.
 * Their Expert turns down calls the judge would make, so it need not stand above the Intermediate.
 *
 * The default run is a small sample; for more, and for the numbers:
 *   REVIEW_GAMES=30 npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/features/review/calibration.test.ts
 */
import { describe, expect, it } from 'vitest';
import { SEATS, isJoker, kindOf } from '../../core';
import type { PlayerIndex } from '../../session';
import { analyse } from './analyse';
import { LIMITS } from './rate';
import { botGame } from './testing/botGames';
import type { Level } from './testing/botGames';
import { RATINGS } from './types';
import type { Rating, Review } from './types';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const GAMES = Number(env.REVIEW_GAMES ?? 12);
const BOTS = ['expert', 'intermediate', 'beginner'] as const;
const LEVELS = [...BOTS, 'random'] as const;
type Style = 'classic' | 'human';

function review(seed: string, level: Level, chair: PlayerIndex, style: Style): Review {
  const game = botGame(seed, SEATS.map((s) => (s === chair ? level : BOTS[(s + chair) % 3])), undefined, undefined, style);
  const job = analyse(game, chair);
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

/** Plays and reviews the games of every level, checks what each review says, and gives the mean score and the share of Best moves. */
function measure(style: Style): { score: Record<Level, number>; stars: Record<Level, number> } {
  const score = {} as Record<Level, number>;
  const stars = {} as Record<Level, number>;
  for (const level of LEVELS) {
    const reviews = Array.from({ length: GAMES }, (_, g) => review(`calibration:${g}`, level, (g % 4) as PlayerIndex, style));
    score[level] = mean(reviews.map((r) => r.accuracy));
    const share = (r: Rating): number => reviews.reduce((n, v) => n + v.counts[r], 0) / reviews.reduce((n, v) => n + v.moves.length, 0);
    stars[level] = share('best');
    const part = (p: 'charleston' | 'discards' | 'calls') => mean(reviews.flatMap((r) => r.parts[p] ?? [])).toFixed(0);
    const counts = RATINGS.map((r) => `${r} ${(100 * share(r)).toFixed(0)}%`).join(', ');
    console.log(`${style} ${level}: ${score[level].toFixed(1)} (${reviews.map((r) => r.accuracy).join(' ')}); Charleston ${part('charleston')}, turns ${part('discards')}, calls ${part('calls')}\n  ${counts}`);
    for (const r of reviews) {
      for (const m of r.moves) {
        expect([m.did, m.better, m.why, m.outcome].filter((t) => t !== null).join(' ')).not.toMatch(/undefined|null|NaN|\b14 away|\s\s|\.\./);
        expect(m.why).toMatch(/[.!]$/);
        if (m.loss > LIMITS.good) expect(m.better).not.toBeNull();
        if (m.kind === 'discard' && isJoker(m.mine[0])) expect(m.rating).not.toMatch(/best|good|fine/);
        const same = m.kind === 'discard' ? m.view.rack.filter((t) => kindOf(t) === kindOf(m.mine[0])).length : 0;
        if (same >= 3 && m.away && m.away.mine > m.away.best) expect(m.rating).not.toBe('best');
      }
      expect(r.tips.length).toBeGreaterThan(0);
      expect(r.key.length).toBeLessThanOrEqual(3);
    }
  }
  return { score, stars };
}

describe('the review rates bots by their level', () => {
  it('the judge: classic Expert about 100, Intermediate below, Beginner clearly lower, random moves far below that', { timeout: 600_000 }, () => {
    const { score, stars } = measure('classic');
    expect(score.expert).toBeGreaterThanOrEqual(95);
    expect(score.intermediate).toBeLessThan(score.expert - 2);
    expect(score.beginner).toBeLessThan(score.intermediate - 5);
    // Somebody who throws tiles without looking must see that in the review.
    expect(score.random).toBeLessThan(45);
    expect(score.random).toBeLessThan(score.beginner - 15);
    expect(stars.random).toBeLessThan(0.25);
  });

  it('the bots people meet: human-like Expert and Intermediate both high, Beginner clearly lower, random moves far below that', { timeout: 600_000 }, () => {
    const { score, stars } = measure('human');
    expect(score.expert).toBeGreaterThanOrEqual(88);
    expect(score.expert).toBeGreaterThanOrEqual(score.intermediate - 3);
    expect(score.beginner).toBeLessThanOrEqual(score.intermediate - 10);
    expect(score.random).toBeLessThan(45);
    expect(score.random).toBeLessThan(score.beginner - 15);
    expect(stars.random).toBeLessThan(0.25);
  });
});
