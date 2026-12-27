/** Passing: junk first, pairs and flowers last; the hands in mind decide what junk is. */
import { kindIndex } from '../../core';
import type { TileId } from '../../core';
import type { LegalAction, PhaseView, SeatAction } from '../../engine/types';
import { DRAWS_PER_PASS, PASS_ORDER } from '../charleston';
import { BLANK, JOKER, NATURAL_KINDS, kindAt } from '../know';
import { readLines, usefulness, weigh } from './plan';
import type { Mind } from './plan';

interface Gift {
  tile: TileId;
  /** Share of the plan's worth gone with it and the gifts before it. */
  loss: number;
  /** A flower or one of a pair that some hand could use: people do not like to part with those, needed or not. */
  dear: boolean;
}

const FLOWER = kindIndex('F');
/** Tiles this close in loss are all the same to it, so habit decides. */
const SAME = 0.03;

/** The `count` tiles it can best do without, easiest first. */
export function gifts(mind: Mind, legal: readonly TileId[], count: number, passesLeft: number): Gift[] {
  const { knowledge, level, persona, view } = mind;
  const have = knowledge.have.slice();
  const { evaluator, shortlist } = weigh(mind, have, { extraDraws: passesLeft * DRAWS_PER_PASS, focus: level.sense.passFocus });
  const start = evaluator.score(have, shortlist);
  const use = level.weighsShape ? usefulness(mind) : new Float64Array(NATURAL_KINDS);
  let tiles = [...legal];
  const out: Gift[] = [];
  const given = new Set<number>();
  while (out.length < count && tiles.length > 0) {
    const scores = evaluator.withoutEach(have, shortlist);
    const ranked = [...new Set(tiles.map(kindAt))].map((k) => {
      const loss = k === BLANK ? 1 : start > 0 ? 1 - scores[k] / start : 0;
      // No gift of pairs or flowers, nor of two alike.
      const kind = (have[k] > 1 ? 0.1 : 0) + (k === FLOWER ? 0.2 : 0) + (given.has(k) ? 0.2 : 0);
      return { k, loss, habit: (use[k] ?? 0) + kind + 0.05 * persona.fixed(`pass:${view.eventCount}:${k}`) };
    });
    const least = Math.min(...ranked.map((r) => r.loss));
    const choice = ranked.filter((r) => r.loss <= least + SAME).reduce((a, b) => (b.habit < a.habit ? b : a));
    const tile = tiles.find((t) => kindAt(t) === choice.k)!;
    const dear = choice.k === FLOWER || (have[choice.k] > 1 && (!level.weighsShape || use[choice.k] > 0));
    out.push({ tile, loss: choice.loss, dear });
    given.add(choice.k);
    have[choice.k]--;
    tiles = tiles.filter((t) => t !== tile);
  }
  return out;
}

export function choosePass(mind: Mind, legal: Extract<LegalAction, { type: 'pass' }>): SeatAction {
  const phase = mind.view.phase as Extract<PhaseView, { type: 'charleston' }>;
  const passesLeft = 3 - PASS_ORDER[phase.round].indexOf(phase.direction);
  const chosen = gifts(mind, legal.tiles, 3, passesLeft);
  const own = chosen.filter((g, i) => i < 3 - legal.maxBlind || g.loss <= mind.level.blindAt);
  return { type: 'pass', seat: mind.view.seat, tiles: own.map((g) => g.tile), blind: (3 - own.length) as 0 | 1 | 2 | 3 };
}

/** Another round is welcome while there are three tiles to spare and the hand has far to go. */
export function chooseVote(mind: Mind): SeatAction {
  const { view, level, persona, memory } = mind;
  const spare = gifts(mind, view.rack.filter((t) => kindAt(t) < JOKER), 3, 3).filter((g) => g.loss <= level.stopAt);
  const away = readLines(mind).find((l) => l.id === memory.lead)?.away ?? 14;
  return { type: 'charlestonVote', seat: view.seat, stop: spare.length < 3 || away <= level.settledAt + persona.content };
}

export function chooseCourtesy(mind: Mind, legal: Extract<LegalAction, { type: 'courtesy' }>): SeatAction {
  const offer = gifts(mind, legal.tiles, legal.max, 0).filter((g) => g.loss <= mind.level.courtesyAt && !g.dear);
  return { type: 'courtesy', seat: mind.view.seat, tiles: offer.map((g) => g.tile) };
}
