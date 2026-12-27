/**
 * Going over a finished game for one player: play the record back, judge each decision with the Expert's evaluation,
 * and put it in words. A generator, so that a phone can do it in small slices.
 */
import { judgeAction } from '../../bots';
import type { Verdict } from '../../bots';
import { expandHand } from '../../card';
import { isJoker, kindOf, perSeat } from '../../core';
import type { TileId } from '../../core';
import type { SeatAction, SeatView } from '../../engine';
import { playBack } from '../../session';
import type { GameReplay, PlayerIndex, ReplayDecision } from '../../session';
import { nameOfWin, targetOf } from '../tutorial/coach/advice';
import { advise, calledTile, describe, explain, nameOf, outcomeOf, worstThreat } from './explain';
import type { Names } from './explain';
import { afterCall, position } from './position';
import type { Position } from './position';
import { LIMITS, accuracyOf, rate } from './rate';
import { targetChanges, tipsFor } from './tips';
import type { KeyMoment, MoveKind, Part, Rating, Review, ReviewMove } from './types';
import { RATINGS } from './types';

const PASS_NAMES = { right: 'to the right', across: 'across', left: 'to the left' } as const;

/** Letting a tile go when that is plainly right says less about a player than the other decisions. */
const EASY = 0.4;
/** Further away than this there is no hand to speak of that could be changed. */
const SETTLED = 6;

/** The most a move can be blamed for, where the evaluation knows less than it seems to. */
function limitOf(p: Position, action: SeatAction, { because, best }: Verdict): number {
  if (because === 'risk' && action.type === 'discard') {
    // What the others wait for is a guess, and hardly even that while they have shown nothing.
    const threat = worstThreat(p, kindOf(action.tile));
    return !threat ? LIMITS.inaccuracy : threat.exposures === 1 ? LIMITS.mistake : 1;
  }
  // Nothing is lost for good while the tiles still go round.
  if (action.type === 'pass' || action.type === 'courtesy') return LIMITS.mistake;
  // A call that brings the hand closer may be unwise, but it is no blunder.
  const tile = calledTile(p.view);
  if (tile !== null && action.type === 'claim' && action.claim.type === 'expose' && best.type === 'claim' && best.claim.type === 'pass') {
    if (afterCall(p, tile, action.claim.tiles).away < p.now.away) return LIMITS.mistake;
  }
  return 1;
}

export function* analyse(replay: GameReplay, player: PlayerIndex): Generator<number, Review, void> {
  const who = namesOf(replay, player);
  const moves: ReviewMove[] = [];
  const weights: number[] = [];
  const finds: number[] = [];
  /** The closest hands at each of the player's discards, by id. */
  const aims: string[][] = [];
  let done = 0;
  // After a reload the card is new to the analyzer: work it out hand by hand, not all at once in the first move.
  for (const hand of replay.card.hands) {
    expandHand(hand);
    yield 0;
  }
  let turn = 0;
  for (const step of playBack(replay, player)) {
    if (step === null) {
      yield Math.min(0.99, ++done / replay.actions.length);
      continue;
    }
    if (step.type === 'decision') {
      const { decision } = step;
      if (decision.action.type === 'discard' || decision.action.type === 'mahjong') turn++;
      const verdict = judgeAction(decision.view, replay.card, decision.action);
      if (!verdict) continue;
      const p = position(decision.view, replay.card);
      verdict.loss = Math.min(verdict.loss, limitOf(p, decision.action, verdict));
      const move = moveOf(p, decision, verdict, who, turn + (decision.action.type.startsWith('exchange') ? 1 : 0));
      moves.push(move);
      if (move.kind === 'discard' && p.now.away <= SETTLED) aims.push(p.now.hands.filter((h) => h.distance === p.now.away).map((h) => h.handId));
      weights.push(move.kind === 'letGo' && move.rating === 'best' ? EASY : 1);
      finds.push(goodFind(move, verdict));
      yield Math.min(0.99, done / replay.actions.length);
      continue;
    }

    const { view, result } = step;
    for (const move of moves) if (move.action.type === 'discard') move.outcome = outcomeOf(move.action.tile, view, who);
    const won = result.type === 'mahjong' && result.winner === view.seat;
    const closest = closestAtEnd(view, replay, won);
    const review: Review = {
      id: replay.id,
      accuracy: Math.round(accuracyOf(moves.map((m, i) => ({ loss: m.loss, weight: weights[i] }))) ?? 100),
      parts: { charleston: null, discards: null, calls: null },
      counts: Object.fromEntries(RATINGS.map((r) => [r, moves.filter((m) => m.rating === r).length])) as Record<Rating, number>,
      moves,
      key: keyMoments(moves, finds),
      tips: [],
      result,
      headline: result.type === 'wall' ? 'Wall game' : won ? 'You won' : `${who[result.winner]} won`,
      won,
      closest,
      names: [...who],
    };
    for (const part of Object.keys(review.parts) as Part[]) {
      const score = accuracyOf(moves.map((m, i) => ({ loss: m.loss, weight: weights[i], part: m.part })).filter((m) => m.part === part));
      review.parts[part] = score === null ? null : Math.round(score);
    }
    review.tips = tipsFor(review, targetChanges(aims));
    return review;
  }
  throw new Error('This game cannot be played back: it has no end.');
}

function namesOf(replay: GameReplay, player: PlayerIndex): Names {
  return perSeat((s) => {
    const chair = (s + replay.dealer) % 4;
    return chair === player ? 'You' : replay.players[chair].name;
  });
}

const KINDS: Partial<Record<SeatAction['type'], MoveKind>> = {
  pass: 'pass', charlestonVote: 'vote', courtesy: 'courtesy', discard: 'discard', exchangeJoker: 'swap', exchangeBlank: 'blank', mahjong: 'mahjong',
};
const kindOfMove = (action: SeatAction): MoveKind =>
  action.type === 'claim' ? (action.claim.type === 'pass' ? 'letGo' : action.claim.type === 'expose' ? 'call' : 'mahjong') : KINDS[action.type]!;

const partOf = (action: SeatAction): Part =>
  action.type === 'claim' ? 'calls' : action.type === 'pass' || action.type === 'charlestonVote' || action.type === 'courtesy' ? 'charleston' : 'discards';

function moveOf(p: Position, { view, action, timedOut }: ReplayDecision, verdict: Verdict, who: Names, turn: number): ReviewMove {
  const { best, because } = verdict;
  const missedCall = action.type === 'claim' && action.claim.type === 'pass' && best.type === 'claim' && best.claim.type === 'expose';
  const rating = rate(verdict.loss, because, missedCall);
  // Equal moves are not worth arguing about: then the player's own is the best one.
  const ok = rating === 'best';
  const { why, away } = explain(p, action, ok && because !== 'none' ? { ...verdict, because: 'none', best: action } : verdict, ok, who);
  const kind = kindOfMove(action);
  const did = describe(action, view, who);
  const [top] = p.reading.targets;
  return {
    kind,
    part: partOf(action),
    rating,
    loss: verdict.loss,
    view,
    action,
    timedOut,
    moment: momentOf(view, turn),
    did: timedOut ? `The time to call ${nameOf(calledTile(view)!)} ran out` : `You ${did}`,
    better: ok ? null : advise(best, view, who),
    why,
    outcome: null,
    mine: tilesOf(action),
    best: ok ? [] : tilesOf(best),
    away,
    target: top ? targetOf(p.card, top) : null,
  };
}

function momentOf(view: SeatView, turn: number): string {
  const { phase } = view;
  switch (phase.type) {
    case 'charleston':
      return `${phase.round === 1 ? 'Charleston' : 'Second Charleston'}, pass ${PASS_NAMES[phase.direction]}`;
    case 'charlestonVote':
      return 'Another Charleston?';
    case 'courtesy':
      return 'Courtesy pass';
    case 'callWindow':
      return turn === 0 ? 'Before your first turn' : `After your turn ${turn}`;
    default:
      return `Your turn ${turn}`;
  }
}

function tilesOf(action: SeatAction): TileId[] {
  switch (action.type) {
    case 'pass':
    case 'courtesy':
      return action.tiles;
    case 'discard':
    case 'exchangeJoker':
      return [action.tile];
    case 'exchangeBlank':
      return [action.blank];
    case 'claim':
      return action.claim.type === 'expose' ? action.claim.tiles : [];
    default:
      return [];
  }
}

/** How much a well-played move stood out: what the next best choice would have cost. 0 = not worth pointing at. */
function goodFind(move: ReviewMove, verdict: Verdict): number {
  if (move.rating !== 'best') return 0;
  if (move.kind === 'mahjong') return 2;
  return move.kind === 'call' || move.kind === 'swap' || (move.kind === 'discard' && !isJoker(move.mine[0])) ? verdict.nextBest : 0;
}

/** What the next best move must have cost for a good one to be a key moment. */
const FIND = 0.12;

/** The costliest moves, then the best finds: up to three, in the order they happened. */
function keyMoments(moves: readonly ReviewMove[], finds: readonly number[]): KeyMoment[] {
  const by = (value: (i: number) => number) => moves.map((_, i) => i).sort((x, y) => value(y) - value(x));
  const bad = by((i) => moves[i].loss).filter((i) => moves[i].loss > LIMITS.good).slice(0, 3);
  const good = by((i) => finds[i]).filter((i) => finds[i] > FIND).slice(0, 3 - bad.length);
  return [...bad.map((move) => ({ move, bad: true })), ...good.map((move) => ({ move, bad: false }))].sort((x, y) => x.move - y.move);
}

/** The winning hand, or the closest one with the tiles they held at the end. */
function closestAtEnd(view: SeatView, { card }: GameReplay, won: boolean): Review['closest'] {
  const p = position(view, card);
  if (won && view.phase.type === 'gameOver' && view.phase.result.type === 'mahjong') {
    const { match } = view.phase.result;
    const hit = p.now.hands.find((h) => h.handId === match.handId);
    if (hit) return { ...targetOf(card, hit), name: nameOfWin(card, match), away: 0 };
  }
  const [top] = p.now.hands;
  return top ? targetOf(card, top) : null;
}
