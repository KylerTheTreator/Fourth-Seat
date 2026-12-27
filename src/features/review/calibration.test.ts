/**
 * Are the ratings fair? Bots of each level play each other through the real engine, and each game is reviewed for one
 * of them. The default run is a small sample; for more, and for the numbers:
 *   REVIEW_GAMES=30 npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/features/review/calibration.test.ts
 */
import { describe, expect, it } from 'vitest';
import type { BotDifficulty } from '../../bots';
import { SEATS } from '../../core';
import type { PlayerIndex } from '../../session';
import { analyse } from './analyse';
import { botGame } from './testing/botGames';
import { RATINGS } from './types';
import type { Review } from './types';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const GAMES = Number(env.REVIEW_GAMES ?? 4);
const LEVELS = ['expert', 'intermediate', 'beginner'] as const;

function review(seed: string, level: BotDifficulty, chair: PlayerIndex): Review {
  const game = botGame(seed, SEATS.map((s) => (s === chair ? level : LEVELS[(s + chair) % 3])));
  const job = analyse(game, chair);
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

describe('the review rates bots by their level', () => {
  it('Expert about 100, Intermediate below, Beginner clearly lower', { timeout: 600_000 }, () => {
    const score = {} as Record<BotDifficulty, number>;
    for (const level of LEVELS) {
      const reviews = Array.from({ length: GAMES }, (_, g) => review(`calibration:${g}`, level, (g % 4) as PlayerIndex));
      score[level] = mean(reviews.map((r) => r.accuracy));
      const part = (p: 'charleston' | 'discards' | 'calls') => mean(reviews.flatMap((r) => r.parts[p] ?? [])).toFixed(0);
      const counts = RATINGS.map((r) => `${r} ${mean(reviews.map((v) => v.counts[r])).toFixed(1)}`).join(', ');
      console.log(`${level}: ${score[level].toFixed(1)} (${reviews.map((r) => r.accuracy).join(' ')}); Charleston ${part('charleston')}, turns ${part('discards')}, calls ${part('calls')}\n  per game: ${counts}`);
      for (const r of reviews) {
        for (const m of r.moves) {
          expect([m.did, m.better, m.why, m.outcome].filter((t) => t !== null).join(' ')).not.toMatch(/undefined|null|NaN|\b14 away|\s\s|\.\./);
          expect(m.why).toMatch(/[.!]$/);
          if (m.rating !== 'best') expect(m.better).not.toBeNull();
        }
        expect(r.tips.length).toBeGreaterThan(0);
        expect(r.key.length).toBeLessThanOrEqual(3);
      }
    }
    expect(score.expert).toBeGreaterThanOrEqual(95);
    expect(score.intermediate).toBeLessThan(score.expert - 2);
    expect(score.beginner).toBeLessThan(score.intermediate - 5);
  });
});
