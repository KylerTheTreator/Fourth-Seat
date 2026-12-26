/**
 * A simple-minded player for integration tests with the real engine: takes a win, calls what fits the card,
 * otherwise discards. Used for scripted humans.
 */
import type { LegalAction, SeatAction, SeatView } from '../../engine/types';

export function pilot(view: SeatView): SeatAction | null {
  const { seat } = view;
  const find = <T extends LegalAction['type']>(type: T) =>
    view.legal.find((l): l is Extract<LegalAction, { type: T }> => l.type === type);

  if (find('mahjong')?.matches.length) return { type: 'mahjong', seat };
  const claim = find('claim');
  if (claim) {
    const call = claim.exposures.find((e) => e.fitsCard);
    if (claim.mahjong?.length) return { type: 'claim', seat, claim: { type: 'mahjong' } };
    return { type: 'claim', seat, claim: call ? { type: 'expose', tiles: call.tiles } : { type: 'pass' } };
  }
  const pass = find('pass');
  if (pass) return { type: 'pass', seat, tiles: pass.tiles.slice(-3), blind: 0 };
  if (find('charlestonVote')) return { type: 'charlestonVote', seat, stop: false };
  const courtesy = find('courtesy');
  if (courtesy) return { type: 'courtesy', seat, tiles: courtesy.tiles.slice(0, 1) };
  if (find('draw')) return { type: 'draw', seat };
  const discard = find('discard');
  if (discard) return { type: 'discard', seat, tile: discard.tiles[view.eventCount % discard.tiles.length] };
  return null;
}
