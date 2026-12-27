/**
 * Judging somebody else's move with the Expert's eyes, for the review after a game. Same evaluator, same view, no
 * extra knowledge: a move is only as good or bad as it looked when it was made.
 */
import { createRng, isJoker, kindOf } from '../core';
import type { Rng, TileId } from '../core';
import type { Card } from '../card/types';
import type { LegalAction, PhaseView, SeatAction, SeatView } from '../engine/types';
import { DRAWS_PER_PASS, PASS_ORDER, chooseCourtesy, choosePass, gifts } from './charleston';
import { chooseClaim } from './claim';
import { BLANK, JOKER, countTiles, kindAt } from './know';
import { openMind, tileOfKind } from './mind';
import type { Mind } from './mind';
import { PROFILES } from './profiles';
import { chooseTurn, weighDiscards } from './turn';

export interface Verdict {
  /** What the Expert would have done. */
  best: SeatAction;
  /** How much of the position the move gave away compared with the best one: 0 = nothing, 1 = everything. */
  loss: number;
  /** The same for the best alternative to `best`: large = there was only one good move. */
  nextBest: number;
  /** What a choice made at random would have given away on average: how much there was to get wrong. */
  typical: number;
  /** Share of all choices that were about as good as the best one: near 1 = it made no difference. */
  open: number;
  /**
   * What the loss came from. hopes: the own hand · risk: what the tile may give to others · win: a Mahjong not
   * declared · swap: a joker exchange not made · false: a Mahjong that was none.
   */
  because: 'none' | 'hopes' | 'risk' | 'win' | 'swap' | 'false';
}

type Legal<T extends LegalAction['type']> = Extract<LegalAction, { type: T }>;

/*
 * Two scales, both on the evaluator's own, where 1 is a certain 25-point hand.
 *
 * What a move does to the own hand is measured against that hand alone. Worth falls about tenfold for every two tiles
 * further away: 0.1 at four away, 0.004 at seven. A fixed yardstick would hide every mistake made early in the game or
 * with a poor hand. Only a hand with no real chance left has nothing to lose.
 */
const HOPELESS = 2e-4;
/** What a tile may give to others is paid in points, however good or bad the own hand is. */
const LITTLE = 0.06;
/** Two moves this close are about as good as each other. */
const ABOUT = 0.05;
/** Losing a Joker is always a mistake; less of one when even the Expert would have let it go to play safe. */
const JOKER_LOST = 0.2;
const JOKER_LET_GO = 0.1;
/** What a pass is worth: the chance that the tile coming back is a better one. The Expert's limits per tile. */
const PER_PASSED = PROFILES.expert.blindAt / 3;
const PER_OFFERED = PROFILES.expert.courtesyAt / 3;
/** Before play begins a hand can still turn into many others, so a wasted tile hurts less than it will later. */
const PASS_WEIGHT = 0.7;
/** Voting is a matter of taste near the Expert's limit, and never more than half a mistake. */
const VOTE_WEIGHT = 0.4;
const VOTE_MOST = 0.18;

/** The Expert never relies on luck; ties are broken the same way every time. */
const NO_LUCK: Rng = {
  next: () => 0.5,
  int: () => 0,
  pick: (items) => items[0],
  shuffle: (items) => [...items],
  state: () => [0, 0, 0, 0],
};

const find = <T extends LegalAction['type']>(view: SeatView, type: T) =>
  view.legal.find((l): l is Legal<T> => l.type === type);
const clamp = (x: number): number => (x > 0 ? Math.min(1, x) : 0);
const share = (best: number, other: number): number => clamp((best - other) / Math.max(best, HOPELESS));
const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
/** What the losses of all choices say about the decision as a whole. */
const spread = (losses: readonly number[]): Pick<Verdict, 'typical' | 'open'> => ({
  typical: mean(losses),
  open: mean(losses.map((l) => (l <= ABOUT ? 1 : 0))),
});
/** A win on offer: there is one right answer, and everybody can find it by looking. */
const WIN = { nextBest: 1, typical: 0.5, open: 0.5 };

/**
 * Judge `action`, made by `view.seat` when it saw `view`. null = nothing to judge: there was no real choice, or it is
 * a kind of move that is not rated (drawing, challenges).
 */
export function judgeAction(view: SeatView, card: Card, action: SeatAction): Verdict | null {
  const mind = openMind({ view, card, difficulty: 'expert', rng: NO_LUCK });
  switch (action.type) {
    case 'pass': {
      const legal = find(view, 'pass');
      return legal ? judgePass(mind, legal, action.tiles) : null;
    }
    case 'charlestonVote':
      return find(view, 'charlestonVote') ? judgeVote(mind, action.stop) : null;
    case 'courtesy': {
      const legal = find(view, 'courtesy');
      return legal ? judgeCourtesy(mind, legal, action.tiles) : null;
    }
    case 'claim': {
      const legal = find(view, 'claim');
      return legal ? judgeClaim(mind, legal, action) : null;
    }
    case 'mahjong':
    case 'exchangeJoker':
    case 'exchangeBlank':
    case 'discard':
      return find(view, 'discard') ? judgeTurn(mind, action) : null;
    default:
      return null;
  }
}

// ───────────────────────────── Passing

/** Share of the hand's worth that is gone without these tiles. */
function costOf(mind: Mind, passesLeft: number): (tiles: readonly TileId[]) => number {
  const evaluator = mind.evaluator([], { extraDraws: passesLeft * DRAWS_PER_PASS, focus: mind.profile.passFocus });
  const { have } = mind.knowledge;
  const shortlist = evaluator.shortlist(have);
  const start = evaluator.score(have, shortlist);
  return (tiles) => {
    if (start === 0) return 0;
    const rest = have.slice();
    for (const t of tiles) rest[kindAt(t)]--;
    return clamp(1 - evaluator.score(rest, shortlist) / start);
  };
}

/** How many random choices stand for all of them. */
const SAMPLES = 16;

/** Rate a set of tiles by what it costs, less what the tiles that come back are worth. `sizes`: how many may go. */
function judgeGifts(
  best: SeatAction & { tiles: TileId[] }, mine: readonly TileId[], legal: readonly TileId[], sizes: readonly number[],
  cost: (tiles: readonly TileId[]) => number, perTile: number,
): Verdict {
  const price = (tiles: readonly TileId[]): number => cost(tiles) - perTile * tiles.length;
  const low = price(best.tiles);
  const lossOf = (tiles: readonly TileId[]): number => clamp(PASS_WEIGHT * (price(tiles) - low));
  const loss = lossOf(mine);
  const rng = createRng(`review:${legal.join()}`);
  const others = Array.from({ length: SAMPLES }, (_, i) => lossOf(rng.shuffle(legal).slice(0, sizes[i % sizes.length])));
  return { best, loss, nextBest: 0, ...spread(others), because: loss > 0 ? 'hopes' : 'none' };
}

function judgePass(mind: Mind, legal: Legal<'pass'>, tiles: readonly TileId[]): Verdict {
  const phase = mind.view.phase as Extract<PhaseView, { type: 'charleston' }>;
  const passesLeft = 3 - PASS_ORDER[phase.round].indexOf(phase.direction);
  const best = choosePass(mind, legal) as Extract<SeatAction, { type: 'pass' }>;
  return judgeGifts(best, tiles, legal.tiles, legal.maxBlind > 0 ? [3, 2, 1, 0] : [3], costOf(mind, passesLeft), PER_PASSED);
}

function judgeCourtesy(mind: Mind, legal: Legal<'courtesy'>, tiles: readonly TileId[]): Verdict {
  const best = chooseCourtesy(mind, legal) as Extract<SeatAction, { type: 'courtesy' }>;
  return judgeGifts(best, tiles, legal.tiles, [3, 2, 1, 0], costOf(mind, 0), PER_OFFERED);
}

function judgeVote(mind: Mind, stop: boolean): Verdict {
  const { view, profile } = mind;
  const chosen = gifts(mind, view.rack.filter((t) => kindAt(t) < JOKER), 3, 3);
  const third = chosen.length < 3 ? 1 : chosen[2].loss;
  const shouldStop = third > profile.stopAt;
  const doubt = Math.min(VOTE_MOST, VOTE_WEIGHT * Math.abs(third - profile.stopAt));
  const loss = shouldStop === stop ? 0 : doubt;
  return { best: { type: 'charlestonVote', seat: view.seat, stop: shouldStop }, loss, nextBest: doubt, ...spread([0, doubt]), because: loss > 0 ? 'hopes' : 'none' };
}

// ───────────────────────────── Calling

function judgeClaim(mind: Mind, legal: Legal<'claim'>, action: Extract<SeatAction, { type: 'claim' }>): Verdict | null {
  const { view, knowledge } = mind;
  const { claim } = action;
  const answer = (c: typeof claim): SeatAction => ({ type: 'claim', seat: view.seat, claim: c });
  if (legal.mahjong && legal.mahjong.length > 0) {
    const won = claim.type === 'mahjong';
    return { best: answer({ type: 'mahjong' }), loss: won ? 0 : 1, ...WIN, because: won ? 'none' : 'win' };
  }
  const options = legal.exposures.filter((o) => o.fitsCard);
  if (claim.type === 'pass' && options.length === 0) return null;

  const waiting = mind.evaluator();
  const pass = waiting.score(knowledge.have, waiting.shortlist(knowledge.have));
  const kind = kindOf((view.phase as Extract<PhaseView, { type: 'callWindow' }>).tile);
  /** Worth of the best 13 tiles after a call, as in chooseClaim. */
  const call = (tiles: readonly TileId[]): number => {
    const called = mind.evaluator([{ kind, size: tiles.length + 1 }], { jokerShown: tiles.some(isJoker) });
    if (called.plans.count === 0) return 0;
    const rack = knowledge.have.slice();
    for (const t of tiles) rack[kindAt(t)]--;
    return called.withoutEach(rack, called.shortlist(rack)).reduce((top, s) => (s > top ? s : top), 0);
  };
  const best = chooseClaim(mind, { ...legal, mahjong: null }) as Extract<SeatAction, { type: 'claim' }>;
  if (claim.type === 'mahjong') return { best, loss: 1, nextBest: 0, typical: 0.5, open: 0.5, because: 'false' };
  const calls = options.map((o) => call(o.tiles));
  const top = Math.max(pass, ...calls);
  const mine = claim.type === 'pass' ? pass : call(claim.tiles);
  // A group that fits no hand kills the hand, and with it whatever it was still worth.
  const kills = claim.type === 'expose' && mine === 0;
  const loss = kills ? 1 : share(top, mine);
  const others = best.claim.type === 'pass' ? Math.max(0, ...calls) : pass;
  const losses = [share(top, pass), ...legal.exposures.map((o) => (o.fitsCard ? share(top, calls[options.indexOf(o)]) : 1))];
  return { best, loss, nextBest: share(top, others), ...spread(losses), because: loss > 0 ? 'hopes' : 'none' };
}

// ───────────────────────────── Own turn

type TurnAction = Extract<SeatAction, { type: 'mahjong' | 'exchangeJoker' | 'exchangeBlank' | 'discard' }>;

function judgeTurn(mind: Mind, action: TurnAction): Verdict {
  const { view, knowledge } = mind;
  const { have } = knowledge;
  const wins = find(view, 'mahjong')?.matches ?? [];
  if (wins.length > 0) {
    const won = action.type === 'mahjong';
    return { best: { type: 'mahjong', seat: view.seat }, loss: won ? 0 : 1, ...WIN, because: won ? 'none' : 'win' };
  }
  const best = chooseTurn(mind);
  if (action.type === 'mahjong') return { best, loss: 1, nextBest: 0, typical: 0.5, open: 0.5, because: 'false' };

  const evaluator = mind.evaluator();
  const shortlist = evaluator.shortlist(have);
  const now = evaluator.score(have, shortlist);
  /** Worth of the rack once `out` has been traded for a joker; Infinity if that wins. */
  const swapped = (out: number): number => {
    const rack = have.slice();
    rack[out]--;
    rack[JOKER]++;
    return evaluator.completes(rack) ? Infinity : evaluator.score(rack, shortlist);
  };
  const swaps = [...new Set((find(view, 'exchangeJoker')?.options ?? []).map((o) => kindAt(o.tile)))].map(swapped);
  const bestSwap = Math.max(0, ...swaps);

  if (action.type === 'exchangeJoker') {
    const mine = swapped(kindAt(action.tile));
    const top = Math.max(now, bestSwap);
    const loss = mine === Infinity ? 0 : bestSwap === Infinity ? 1 : share(top, mine);
    const nextBest = mine === Infinity ? 1 : share(top, now);
    return { best, loss, nextBest, ...spread([share(top, now), ...swaps.map((s) => (s === Infinity ? 0 : share(top, s)))]), because: bestSwap === Infinity && loss > 0 ? 'win' : loss > 0 ? 'hopes' : 'none' };
  }
  if (action.type === 'exchangeBlank') {
    // Not worth a judgement of its own: fetching a tile that helps is fine, anything else wastes the blank.
    const rack = have.slice();
    rack[BLANK]--;
    rack[kindAt(action.discard)]++;
    const wide = evaluator.shortlist(rack);
    const good = evaluator.completes(rack) || evaluator.score(rack, wide) > now;
    return { best: good ? action : best, loss: good ? 0 : 0.1, nextBest: 0, typical: 0.05, open: 0.5, because: good ? 'none' : 'hopes' };
  }

  if (bestSwap === Infinity || best.type === 'exchangeBlank' && winsWithBlank(mind, best)) return { best, loss: 1, ...WIN, because: 'win' };
  const { hopes, worth, risk, top } = weighDiscards(mind, evaluator, shortlist);
  const ranked = [...new Set(find(view, 'discard')!.tiles.map(kindAt))].sort((a, b) => worth[b] - worth[a]);
  // Now and then the Expert throws a wild tile for safety. That is no advice to give, so compare with the next tile.
  const first = ranked.find((k) => k !== JOKER && k !== BLANK) ?? ranked[0];
  const k = kindAt(action.tile);
  const gave = (x: number): number => Math.max(0, hopes[first] - hopes[x]) / Math.max(top, HOPELESS);
  const risked = (x: number): number => Math.max(0, risk[x] - risk[first]) / Math.max(top, LITTLE);
  const lossOf = (x: number): number => {
    if (x === first) return 0;
    const wild = x !== JOKER ? 0 : ranked[0] === JOKER ? JOKER_LET_GO : JOKER_LOST;
    if (hopes[x] >= hopes[first]) return Math.max(wild, clamp((worth[first] - worth[x]) / Math.max(top, LITTLE)));
    // Worse for the own hand but safer: what it saved the others counts in its favour.
    const net = risk[x] < risk[first] ? clamp((worth[first] - worth[x]) / Math.max(top, HOPELESS)) : clamp(gave(x) + risked(x));
    return Math.max(wild, net);
  };
  const loss = lossOf(k);
  const second = ranked.find((x) => x !== first);
  const nextBest = second === undefined ? 0 : lossOf(second);
  const unswapped = best.type === 'exchangeJoker' ? share(bestSwap, now) : 0;
  const total = 1 - (1 - loss) * (1 - unswapped);
  const all = spread(find(view, 'discard')!.tiles.map((t) => 1 - (1 - lossOf(kindAt(t))) * (1 - unswapped)));
  if (unswapped > 0 && unswapped >= loss) return { best, loss: total, nextBest: unswapped, ...all, because: 'swap' };
  const tile = tileOfKind(view.rack, first)!;
  return {
    best: { type: 'discard', seat: view.seat, tile },
    loss: total,
    nextBest,
    ...all,
    because: loss === 0 ? 'none' : risked(k) > gave(k) && k !== JOKER ? 'risk' : 'hopes',
  };
}

function winsWithBlank(mind: Mind, action: Extract<SeatAction, { type: 'exchangeBlank' }>): boolean {
  const rack = countTiles([...mind.view.rack.filter((t) => t !== action.blank), action.discard]);
  return mind.evaluator().completes(rack);
}
