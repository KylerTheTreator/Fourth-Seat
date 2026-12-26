import type { SeatAction, SeatView } from '../../engine/types';

/** The dullest legal action for this view, or null if there is nothing to do. */
export function dullestAction(view: SeatView): SeatAction | null {
  const { seat } = view;
  const legal = view.legal[0];
  switch (legal?.type) {
    case 'pass':
      return { type: 'pass', seat, tiles: legal.tiles.slice(0, 3), blind: 0 };
    case 'charlestonVote':
      return { type: 'charlestonVote', seat, stop: true };
    case 'courtesy':
      return { type: 'courtesy', seat, tiles: [] };
    case 'draw':
      return { type: 'draw', seat };
    case 'discard':
      return { type: 'discard', seat, tile: legal.tiles[legal.tiles.length - 1] };
    case 'claim':
      return { type: 'claim', seat, claim: { type: 'pass' } };
    default:
      return null;
  }
}
