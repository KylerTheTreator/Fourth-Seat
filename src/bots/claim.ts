/** Call window: take a win, call for an exposure when it brings a hand clearly closer, otherwise pass. */
import type { Claim, LegalAction, SeatAction } from '../engine/types';
import { kindAt } from './know';
import type { Mind } from './mind';

export function chooseClaim(mind: Mind, legal: Extract<LegalAction, { type: 'claim' }>): SeatAction {
  const { view, knowledge, profile, rng } = mind;
  const answer = (claim: Claim): SeatAction => ({ type: 'claim', seat: view.seat, claim });
  if (legal.mahjong && legal.mahjong.length > 0) return answer({ type: 'mahjong' });

  const options = legal.exposures.filter((o) => o.fitsCard);
  if (options.length === 0 || rng.next() < profile.missCall) return answer({ type: 'pass' });

  const waiting = mind.evaluator();
  let best = waiting.score(knowledge.have, waiting.shortlist(knowledge.have)) * profile.callEdge;
  let claim: Claim = { type: 'pass' };
  for (const option of options) {
    const called = mind.evaluator([{ kind: option.kind, size: option.size }], { jokerShown: option.jokers > 0 });
    if (called.plans.count === 0) continue;
    const rack = knowledge.have.slice();
    for (const t of option.tiles) rack[kindAt(t)]--;
    // After a call one tile must be discarded: judge the best 13 that remain.
    const after = called.withoutEach(rack, called.shortlist(rack)).reduce((top, s) => (s > top ? s : top), 0);
    if (after > best) {
      best = after;
      claim = { type: 'expose', tiles: option.tiles };
    }
  }
  return answer(claim);
}
