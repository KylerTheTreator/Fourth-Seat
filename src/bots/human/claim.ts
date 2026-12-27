/** Somebody threw a tile: win on it, call it if it fits the plan and this player's idea of when to call, or let it go. */
import type { Claim, LegalAction, SeatAction } from '../../engine/types';
import { kindIndex } from '../../core';
import { kindAt, shape } from '../know';
import { plansFor } from '../plans';
import { readLines, weigh } from './plan';
import type { Line, Mind } from './plan';

type Option = Extract<LegalAction, { type: 'claim' }>['exposures'][number];

/** Before this much of the wall is gone a call tells the others a lot, and there is time to draw the tile. */
const EARLY = 70;
const LAST_CHANCE = 3;

export function chooseClaim(mind: Mind, legal: Extract<LegalAction, { type: 'claim' }>): SeatAction {
  const { view, memory, knowledge, level } = mind;
  const answer = (claim: Claim): SeatAction => ({ type: 'claim', seat: view.seat, claim });
  if (legal.mahjong && legal.mahjong.length > 0) return answer({ type: 'mahjong' });
  const options = legal.exposures.filter((o) => o.fitsCard);
  // Who has given up shows nothing, and nobody picks up what they have just thrown away themselves.
  if (options.length === 0 || memory.stage === 'dogging' || memory.thrown.includes(kindIndex(options[0].kind))) return answer({ type: 'pass' });
  if (mind.persona.fixed(`call:${options[0].kind}`) >= level.seesCalls) return answer({ type: 'pass' });

  const now = readLines(mind).find((l) => l.id === memory.lead) ?? { away: 14, feel: 14 };
  const waiting = weigh(mind, knowledge.have);
  const before = waiting.evaluator.score(knowledge.have, waiting.shortlist);
  let best: { option: Option; score: number } | undefined;
  for (const option of options) {
    const line = lineAfter(mind, option);
    if (!line || !wouldCall(mind, option, line, now)) continue;
    const score = worthOf(mind, option);
    if (level.callEdge && score < before * level.callEdge[view.wallCount > EARLY ? 0 : 1]) continue;
    if (!best || score > best.score) best = { option, score };
  }
  if (!best) return answer({ type: 'pass' });
  // Someone else may be served first, so the plan changes only when the group lies on the table (see updatePlan).
  return answer({ type: 'expose', tiles: best.option.tiles });
}

/**
 * The hand it would be making after the call: the lead if that still fits, or else the best of the others in mind. A new
 * player who likes the look of a group will take any hand for it.
 */
function lineAfter(mind: Mind, option: Option): Line | undefined {
  const { view, card, knowledge, memory } = mind;
  const rack = knowledge.have.slice();
  for (const t of option.tiles) rack[kindAt(t)]--;
  const own = view.seats[view.seat].exposures.map(shape);
  const lines = readLines(mind, plansFor(card, [...own, { kind: option.kind, size: option.size }]), rack);
  return lines.find((l) => l.id === memory.lead) ?? lines.find((l) => memory.backups.includes(l.id)) ??
    (mind.level.weighsShape ? undefined : lines.find((l) => !memory.dropped.includes(l.id)));
}

/** Can the missing tiles still turn up? As people count it: two draws of their own for each, and one more chance for the last. */
const inTime = (away: number, wall: number): boolean => (away <= 1 ? wall >= LAST_CHANCE : wall / 4 >= 2 * away);

function wouldCall({ level, persona, memory, view }: Mind, option: Option, line: Line, now: Pick<Line, 'away' | 'feel'>): boolean {
  // It has to bring the plan forward. Giving up the favourite for it takes more, unless a group in the hand is all one sees.
  if (line.id === memory.lead ? line.away >= now.away : level.weighsShape ? line.feel > now.feel - level.callGain : line.away > now.away + level.callLoss) return false;
  // Jokers are not for showing off early in the game: only to get a hand that is close anyway closer still.
  if (option.jokers > 0 && view.wallCount > level.jokers.until && line.away > level.jokers.away) return false;
  // Nor is a group worth showing for a hand that can hardly be finished any more.
  if (level.watches && !inTime(line.away, view.wallCount)) return false;
  const heavy = option.jokers >= 2 || (option.size >= 5 && option.jokers >= 1);
  if (heavy && line.away > 2 && (view.wallCount > EARLY || option.jokers * 2 >= option.size)) return false;
  return 14 - now.away >= level.callsFrom - persona.appetite;
}

/** Worth of the best 13 tiles after the call. */
function worthOf(mind: Mind, option: Option): number {
  const rack = mind.knowledge.have.slice();
  for (const t of option.tiles) rack[kindAt(t)]--;
  const { evaluator, shortlist } = weigh(mind, rack, { extra: [{ kind: option.kind, size: option.size }], jokerShown: option.jokers > 0 });
  return evaluator.withoutEach(rack, shortlist).reduce((top, s) => (s > top ? s : top), 0);
}
