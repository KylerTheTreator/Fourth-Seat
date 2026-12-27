/** Passing: which tiles to give away, when to pass blind, whether to go round again, what to offer across. */
import { kindIndex } from '../core';
import type { TileId } from '../core';
import type { LegalAction, PhaseView, SeatAction } from '../engine/types';
import { BLANK, kindAt } from './know';
import { tileOfKind, without } from './mind';
import type { Mind } from './mind';
import { BLUNDER } from './profiles';

/** A tile to give away and the share of the rack's worth lost once it and the gifts before it are gone (0..1). */
export interface Gift {
  tile: TileId;
  loss: number;
}

/** Each pass still to come brings new tiles, much like a few extra draws. */
export const DRAWS_PER_PASS = 1.5;
const FLOWER = kindIndex('F');
export const PASS_ORDER = { 1: ['right', 'across', 'left'], 2: ['left', 'across', 'right'] };

/** The `count` least useful tiles, cheapest first, chosen one after the other so that no pair is given away unnoticed. */
export function gifts(mind: Mind, legal: readonly TileId[], count: number, passesLeft: number): Gift[] {
  const { profile, knowledge, rng } = mind;
  const evaluator = mind.evaluator([], { extraDraws: passesLeft * DRAWS_PER_PASS, focus: profile.passFocus });
  const have = knowledge.have.slice();
  const shortlist = evaluator.shortlist(have);
  const start = evaluator.score(have, shortlist);
  let tiles = [...legal];
  const out: Gift[] = [];
  while (out.length < count && tiles.length > 0) {
    const scores = evaluator.withoutEach(have, shortlist);
    const ranked = [...new Set(tiles.map(kindAt))]
      .map((k) => {
        // Blanks turn into any discard later on: the last thing to give away.
        const share = k === BLANK ? 0 : start > 0 ? scores[k] / start : 1;
        // Among useless tiles, rather not hand over a pair or a flower.
        const generous = (have[k] > 1 ? 1e-3 : 0) + (k === FLOWER ? 1e-2 : 0);
        return { k, share, rank: share - generous + 1e-4 * rng.next() };
      })
      .sort((a, b) => b.rank - a.rank);
    const slips = rng.next() < profile.slip && ranked.length > 1 && ranked[1].k !== BLANK && ranked[1].rank > ranked[0].rank * BLUNDER;
    const choice = slips ? ranked[1] : ranked[0];
    const tile = tileOfKind(tiles, choice.k)!;
    out.push({ tile, loss: 1 - choice.share });
    have[choice.k]--;
    tiles = without(tiles, tile);
  }
  return out;
}

export function choosePass(mind: Mind, legal: Extract<LegalAction, { type: 'pass' }>): SeatAction {
  const phase = mind.view.phase as Extract<PhaseView, { type: 'charleston' }>;
  const passesLeft = 3 - PASS_ORDER[phase.round].indexOf(phase.direction);
  const chosen = gifts(mind, legal.tiles, 3, passesLeft);
  // Give away own tiles as long as they are cheap; let unseen tiles make up the rest where that is allowed.
  const own = chosen.filter((g, i) => i < 3 - legal.maxBlind || g.loss <= mind.profile.blindAt);
  const blind = (3 - own.length) as 0 | 1 | 2 | 3;
  return { type: 'pass', seat: mind.view.seat, tiles: own.map((g) => g.tile), blind };
}

/** Another Charleston is welcome while there are three tiles to spare. */
export function chooseVote(mind: Mind): SeatAction {
  const { view, profile } = mind;
  const passable = view.rack.filter((t) => kindAt(t) < kindIndex('J'));
  const chosen = gifts(mind, passable, 3, 3);
  const stop = chosen.length < 3 || chosen[2].loss > profile.stopAt;
  return { type: 'charlestonVote', seat: view.seat, stop };
}

export function chooseCourtesy(mind: Mind, legal: Extract<LegalAction, { type: 'courtesy' }>): SeatAction {
  const offer = gifts(mind, legal.tiles, legal.max, 0).filter((g) => g.loss <= mind.profile.courtesyAt);
  return { type: 'courtesy', seat: mind.view.seat, tiles: offer.map((g) => g.tile) };
}
