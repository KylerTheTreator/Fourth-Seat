/**
 * How the bots play, in figures. Not part of the normal run:
 *   MEASURE=40 npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/bots/measure.test.ts
 * MEASURE = games per table (the same deals for both styles). STYLE=human or classic measures one of them only,
 * TABLES=mixed,expert... only some tables.
 */
import { describe, it } from 'vitest';
import type { Chair } from './testing/arena';
import { ladder, measure, styled, tableOf } from './testing/measure';
import { transcript } from './testing/transcript';
import type { BotStyle } from './types';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const GAMES = Number(env.MEASURE ?? 0);
const STYLES = (env.STYLE?.split(',') ?? ['classic', 'human']) as BotStyle[];
const TABLES = {
  beginner: ['beginner', 'beginner', 'beginner', 'beginner'],
  intermediate: ['intermediate', 'intermediate', 'intermediate', 'intermediate'],
  expert: ['expert', 'expert', 'expert', 'expert'],
  mixed: ['beginner', 'intermediate', 'expert', 'intermediate'],
} as const;
const WANTED = (env.TABLES?.split(',') ?? Object.keys(TABLES)) as (keyof typeof TABLES)[];

describe.runIf(env.TRANSCRIPT !== undefined)('transcript', () => {
  // TRANSCRIPT=<seed>, STYLE as above: prints one mixed game per style.
  it.each(STYLES)('%s', (style) => console.log(transcript(`Game ${env.TRANSCRIPT}`, env.TRANSCRIPT!, styled(style, ...TABLES.mixed))));
});

/** Strength alone, much quicker: LADDER=400 CHAIRS=human:beginner,human:expert,classic:expert,human:intermediate */
describe.runIf(env.LADDER !== undefined)('ladder', () => {
  it('counts wins', { timeout: 3_600_000 }, () => {
    const names = (env.CHAIRS ?? 'human:beginner,human:intermediate,human:expert,human:intermediate').split(',');
    const chairs = names.map((n) => ({ style: n.split(':')[0], difficulty: n.split(':')[1] }) as Chair);
    console.log(ladder(chairs, Number(env.LADDER)));
  });
});

describe.runIf(GAMES > 0)('measurements', () => {
  it('one level per table', { timeout: 3_600_000 }, () => {
    const same = new Map(WANTED.filter((t) => t !== 'mixed').flatMap((t) => STYLES.flatMap((s) => [...measure(t, styled(s, ...TABLES[t]), GAMES)])));
    if (same.size > 0) console.log(`Four of a kind, ${GAMES} games each\n${tableOf(same)}`);
  });
  it('mixed table', { timeout: 3_600_000 }, () => {
    if (!WANTED.includes('mixed')) return;
    const mixed = new Map(STYLES.flatMap((s) => [...measure('mixed', styled(s, ...TABLES.mixed), 2 * GAMES)]));
    console.log(`Beginner, 2 x Intermediate, Expert, ${2 * GAMES} games\n${tableOf(mixed)}`);
  });
});
