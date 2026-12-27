/**
 * Are the ratings fair? Bots of each level play each other through the real engine, and each game is reviewed for one
 * of them; now and then that one plays at random, which no review may mistake for play. The default run is a small sample; for more, and for the numbers:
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

function review(seed: string, level: Level, chair: PlayerIndex): Review {
  const game = botGame(seed, SEATS.map((s) => (s === chair ? level : BOTS[(s + chair) % 3])));
  const job = analyse(game, chair);
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

describe('the review rates bots by their level', () => {
  it('Expert about 100, Intermediate below, Beginner clearly lower, random moves far below that', { timeout: 600_000 }, () => {
    const score = {} as Record<Level, number>;
    const stars = {} as Record<Level, number>;
    for (const level of LEVELS) {
      const reviews = Array.from({ length: GAMES }, (_, g) => review(`calibration:${g}`, level, (g % 4) as PlayerIndex));
      score[level] = mean(reviews.map((r) => r.accuracy));
      const share = (r: Rating): number => reviews.reduce((n, v) => n + v.counts[r], 0) / reviews.reduce((n, v) => n + v.moves.length, 0);
      stars[level] = share('best');
      const part = (p: 'charleston' | 'discards' | 'calls') => mean(reviews.flatMap((r) => r.parts[p] ?? [])).toFixed(0);
      const counts = RATINGS.map((r) => `${r} ${(100 * share(r)).toFixed(0)}%`).join(', ');
      console.log(`${level}: ${score[level].toFixed(1)} (${reviews.map((r) => r.accuracy).join(' ')}); Charleston ${part('charleston')}, turns ${part('discards')}, calls ${part('calls')}\n  ${counts}`);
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
    // The judge calls early and does not read groups the way the Expert now does: 95.5 over 24 games.
    expect(score.expert).toBeGreaterThanOrEqual(92);
    expect(score.intermediate).toBeLessThan(score.expert - 2);
    expect(score.beginner).toBeLessThan(score.intermediate - 5);
    // Somebody who throws tiles without looking must see that in the review.
    expect(score.random).toBeLessThan(45);
    expect(score.random).toBeLessThan(score.beginner - 15);
    expect(stars.random).toBeLessThan(0.25);
  });
});
