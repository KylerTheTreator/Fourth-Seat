/** Manual dead-hand mode only: point out hands whose exposures fit nothing on the card. */
import { handsMatchingExposures } from '../card';
import { isJoker } from '../core';
import type { ExposedGroup } from '../card/types';
import type { LegalAction, SeatAction } from '../engine/types';
import type { Mind } from './mind';

export function chooseChallenge(mind: Mind, legal: Extract<LegalAction, { type: 'challenge' }>): SeatAction | undefined {
  const { view, card, profile, rng } = mind;
  // A beginner seldom notices. And nobody is ever certain, so that a refused challenge cannot be repeated for ever.
  if (rng.next() >= profile.vigilance) return undefined;
  const target = legal.targets.find((seat) => {
    const exposures = view.seats[seat].exposures.map(
      (e): ExposedGroup => ({ kind: e.kind, size: e.tiles.length as ExposedGroup['size'], jokers: e.tiles.filter(isJoker).length }),
    );
    return exposures.length > 0 && handsMatchingExposures(card, exposures).length === 0;
  });
  return target === undefined ? undefined : { type: 'challenge', seat: view.seat, target };
}
