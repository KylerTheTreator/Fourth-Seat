/** Work a bot needs once per card, done ahead of time in small pieces so that the screen stays responsive. */
import { expandHand } from '../card';
import type { Card } from '../card/types';
import { plansFor } from './plans';

/** Longest stretch of work before the browser gets a turn, in ms. One card hand is the smallest piece. */
const SLICE_MS = 6;

/**
 * Get the bots ready for a card in idle moments, before the first deal. Optional: a bot that has to decide earlier
 * finishes the work itself. Pass the same card object the session gets, as results are kept per object. Calling it
 * again for a card that is ready costs next to nothing. Returns a function that stops the work.
 */
export function prepareBots(card: Card): () => void {
  let next = 0;
  const work = (): void => {
    const start = performance.now();
    while (next < card.hands.length && performance.now() - start < SLICE_MS) expandHand(card.hands[next++]);
    // The last step, putting the hands together, gets a slice of its own.
    timer = next < card.hands.length ? setTimeout(work, 0) : setTimeout(() => plansFor(card), 0);
  };
  let timer = setTimeout(work, 0);
  return () => clearTimeout(timer);
}
