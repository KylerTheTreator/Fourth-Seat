/** Manual dead-hand mode only: point out hands whose exposures fit nothing on the card. */
import { handsMatchingExposures } from '../card';
import { isJoker, kindOf } from '../core';
import type { Seat, TileKind } from '../core';
import type { ExposedGroup } from '../card/types';
import type { LegalAction, SeatAction, SeatView } from '../engine/types';
import type { Mind } from './mind';

/** R10.3: what everybody can see to be gone, apart from the target's own exposures. An open discard is not gone yet. */
function publicTiles(view: SeatView, target: Seat): TileKind[] {
  const open = view.phase.type === 'callWindow' ? view.phase.tile : null;
  const thrown = view.discards.filter((d) => d.claimedBy === null && d.tile !== open).map((d) => d.tile);
  const shown = view.seats.flatMap((s, i) => (i === target ? [] : s.exposures.flatMap((e) => e.tiles.filter((t) => !isJoker(t)))));
  return [...thrown, ...shown].map(kindOf);
}

export function chooseChallenge(mind: Mind, legal: Extract<LegalAction, { type: 'challenge' }>): SeatAction | undefined {
  const { view, card, profile, rng } = mind;
  // A beginner seldom notices. And nobody is ever certain, so that a refused challenge cannot be repeated for ever.
  if (rng.next() >= profile.vigilance) return undefined;
  const counting = profile.countsDead && view.rules.blanks === 0;
  const target = legal.targets.find((seat) => {
    const exposures = view.seats[seat].exposures.map(
      (e): ExposedGroup => ({ kind: e.kind, size: e.tiles.length as ExposedGroup['size'], jokers: e.tiles.filter(isJoker).length }),
    );
    return exposures.length > 0 && handsMatchingExposures(card, exposures, counting ? publicTiles(view, seat) : undefined).length === 0;
  });
  return target === undefined ? undefined : { type: 'challenge', seat: view.seat, target };
}
