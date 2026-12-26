/** Timing check: bots call analyzeCard for every candidate discard. Prints its numbers; the limits are generous. */
import { expect, it } from 'vitest';
import { createRng } from '../core';
import { analyzeCard, expandHand, findWinningHands } from './index';
import { PRACTICE_CARD } from './practiceCard';
import { WALL } from './testing';

const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];

it('analyses the whole practice card in well under 5 ms', () => {
  const rng = createRng('bench');
  const deals = Array.from({ length: 200 }, () => {
    const wall = rng.shuffle(WALL);
    return { rack: wall.slice(0, 14), dead: wall.slice(14, 54) };
  });
  const time = (run: () => void) => {
    const start = performance.now();
    run();
    return performance.now() - start;
  };
  const card = structuredClone(PRACTICE_CARD);
  const cold = time(() => analyzeCard(card, deals[0].rack, []));
  for (const d of deals) analyzeCard(card, d.rack, [], d.dead); // warm up
  const full = median(deals.map((d) => time(() => analyzeCard(card, d.rack, [], d.dead))));
  const top = median(deals.map((d) => time(() => analyzeCard(card, d.rack, [], d.dead, { limit: 5 }))));
  const win = median(deals.map((d) => time(() => findWinningHands(card, d.rack, []))));
  const versions = card.hands.reduce((n, h) => n + expandHand(h).length, 0);
  console.log(
    `${card.hands.length} hands, ${versions} versions: first call ${cold.toFixed(1)} ms, then median ` +
      `${full.toFixed(3)} ms full card, ${top.toFixed(3)} ms top 5, ${win.toFixed(3)} ms win check`,
  );
  expect(full).toBeLessThan(5);
  expect(win).toBeLessThan(5);
});
