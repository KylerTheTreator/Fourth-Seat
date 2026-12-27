/** The bot's seat controller: when it answers, and what it remembers. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BotContext, BotDecision } from '../bots/types';
import { EXAMPLE_CARD } from '../card/fixtures';
import { createRng } from '../core';
import type { SeatView } from '../engine/types';
import { createBotController } from './controllers';
import { LONGEST_MS, paceMs } from './speed';

const script = vi.hoisted(() => ({ decide: (_: unknown): unknown => null, seen: [] as unknown[] }));
vi.mock('../bots', () => ({
  decideBot: (ctx: BotContext) => {
    script.seen.push(ctx.memory);
    return script.decide(ctx);
  },
}));

const view = (type: 'turn' | 'callWindow'): SeatView => ({ phase: { type } }) as unknown as SeatView;
const action = { type: 'draw', seat: 0 } as const;
const answer = (effort: number, memory: unknown = null): BotDecision => ({ action, effort, memory }) as BotDecision;

let now = 0;
let timers: { at: number; run: () => void }[] = [];
const clock = {
  now: () => now,
  setTimeout: (run: () => void, ms: number) => {
    const timer = { at: now + ms, run };
    timers.push(timer);
    return timer;
  },
  clearTimeout: (handle: unknown) => void (timers = timers.filter((t) => t !== handle)),
};
/** Runs every timer; the time of the last one is when the answer came. */
function runAll(): void {
  for (let next = timers.shift(); next; next = timers.shift()) {
    now = next.at;
    next.run();
  }
}

let game = 'one';
const bot = () =>
  createBotController({ card: EXAMPLE_CARD, difficulty: 'expert', rng: () => createRng('x'), temper: () => game, clock, delayMs: (_v, effort) => 1000 * effort });
const ask = (b: ReturnType<typeof bot>, type: 'turn' | 'callWindow' = 'turn', signal = new AbortController().signal) =>
  b.requestAction({ view: view(type), card: EXAMPLE_CARD, deadline: null }, signal);

beforeEach(() => {
  now = 0;
  timers = [];
  game = 'one';
  script.seen.length = 0;
});

describe('bot controller', () => {
  it('takes as long as the choice was hard, but never in a call window', async () => {
    script.decide = () => answer(2.5);
    const turn = ask(bot());
    runAll();
    expect(await turn).toBe(action);
    expect(now).toBe(2500);
    now = 0;
    const claim = ask(bot(), 'callWindow');
    runAll();
    await claim;
    expect(now).toBe(1000);
  });

  it('remembers within a game and forgets with the next deal', async () => {
    let n = 0;
    script.decide = () => answer(1, { n: ++n });
    const b = bot();
    for (const g of ['one', 'one', 'two']) {
      game = g;
      const asked = ask(b);
      runAll();
      await asked;
    }
    expect(script.seen).toEqual([null, { n: 1 }, null]);
  });

  it('forgets a decision that was withdrawn while it seemed to think', async () => {
    script.decide = () => answer(1, { n: 1 });
    const b = bot();
    const stop = new AbortController();
    const withdrawn = ask(b, 'turn', stop.signal);
    timers.shift()!.run();
    stop.abort();
    await expect(withdrawn).rejects.toThrow('aborted');
    runAll();
    const asked = ask(b);
    runAll();
    await asked;
    expect(script.seen).toEqual([null, null]);
  });
});

describe('pauses', () => {
  it('grow with the effort, vary a little, and end', () => {
    const rng = createRng('pace');
    const at = (effort: number) => Array.from({ length: 200 }, () => paceMs('normal', 'turn', rng, effort));
    expect(Math.max(...at(0.5))).toBeLessThan(Math.min(...at(2.5)));
    expect(Math.max(...at(1))).toBeLessThanOrEqual(1500 * 1.25);
    expect(Math.min(...at(1))).toBeGreaterThanOrEqual(1500 * 0.75);
    expect(paceMs('slow', 'turn', rng, 9)).toBe(LONGEST_MS);
    expect(paceMs('instant', 'turn', rng, 2.5)).toBe(0);
  });
});
