/** Own turn: Mahjong, joker and blank exchanges, challenges, and the discard. */
import type { TileId } from '../core';
import type { LegalAction, SeatAction } from '../engine/types';
import { assessDanger } from './defence';
import type { Evaluator } from './evaluate';
import { BLANK, JOKER, kindAt } from './know';
import { tileOfKind } from './mind';
import type { Mind } from './mind';

type Legal<T extends LegalAction['type']> = Extract<LegalAction, { type: T }>;

/** An exchange must not make things worse; this absorbs rounding. */
const SAME = 1 - 1e-9;

export function chooseTurn(mind: Mind): SeatAction {
  const { view, knowledge } = mind;
  const find = <T extends LegalAction['type']>(type: T) => view.legal.find((l): l is Legal<T> => l.type === type);

  const mahjong = find('mahjong');
  if (mahjong && mahjong.matches.length > 0) return { type: 'mahjong', seat: view.seat };

  const evaluator = mind.evaluator();
  const shortlist = evaluator.shortlist(knowledge.have);
  const jokers = find('exchangeJoker');
  const blanks = find('exchangeBlank');
  return (
    (jokers && exchangeJoker(mind, jokers, evaluator, shortlist)) ??
    (blanks && exchangeBlank(mind, blanks, evaluator)) ??
    discard(mind, find('discard')!.tiles, evaluator, shortlist)
  );
}

/** Trade a natural tile for an exposed joker whenever the joker is worth at least as much. */
function exchangeJoker(mind: Mind, legal: Legal<'exchangeJoker'>, evaluator: Evaluator, shortlist: Uint32Array): SeatAction | undefined {
  const { view, knowledge, profile, rng } = mind;
  if (rng.next() < profile.missExchange) return undefined;
  const rack = knowledge.have.slice();
  let best = evaluator.score(rack, shortlist) * SAME;
  let choice: (typeof legal.options)[number] | undefined;
  rack[JOKER]++;
  for (const option of legal.options) {
    const k = kindAt(option.tile);
    rack[k]--;
    const score = evaluator.score(rack, shortlist);
    rack[k]++;
    // Between equals, take the joker out of somebody else's group.
    if (score > best || (choice?.owner === view.seat && score >= best)) {
      best = score;
      choice = option;
    }
  }
  return choice && { type: 'exchangeJoker', seat: view.seat, tile: choice.tile, owner: choice.owner, exposureId: choice.exposureId };
}

/** House rule: a blank buys back the discard that helps most, once one really helps. */
function exchangeBlank(mind: Mind, legal: Legal<'exchangeBlank'>, evaluator: Evaluator): SeatAction | undefined {
  const { view, knowledge } = mind;
  const rack = knowledge.have.slice();
  rack[BLANK]--;
  let best = 0;
  let choice: TileId | undefined;
  const now = evaluator.score(rack, evaluator.shortlist(rack));
  const seen = new Set<number>();
  for (const tile of legal.discards) {
    const k = kindAt(tile);
    if (seen.has(k)) continue;
    seen.add(k);
    rack[k]++;
    const score = evaluator.score(rack, evaluator.shortlist(rack));
    rack[k]--;
    if (score > best) {
      best = score;
      choice = tile;
    }
  }
  if (choice === undefined || best <= now * 1.3) return undefined;
  return { type: 'exchangeBlank', seat: view.seat, blank: legal.blanks[0], discard: choice };
}

function discard(mind: Mind, tiles: readonly TileId[], evaluator: Evaluator, shortlist: Uint32Array): SeatAction {
  const { view, knowledge, profile, rng } = mind;
  const { have } = knowledge;
  const keepScores = evaluator.withoutEach(have, shortlist);
  const top = Math.max(...[...keepScores].filter((s) => !Number.isNaN(s)));
  const danger = profile.caution > 0 ? assessDanger(mind) : null;
  const ranked = [...new Set(tiles.map(kindAt))]
    .map((k) => {
      let rank = keepScores[k];
      if (danger) {
        // In points: my own hopes are lost if somebody wins on this tile, and I pay double.
        rank -= profile.caution * (danger.wins[k] * top + danger.cost[k] * STAKE + danger.feeds[k] * FEED);
      }
      // Wild tiles are never thrown while anything else is as good; otherwise equal tiles are a coin toss.
      if (k === JOKER || k === BLANK) rank -= 1e-6 + top * 0.02;
      return { k, rank: rank + top * 1e-6 * rng.next() };
    })
    .sort((a, b) => b.rank - a.rank);
  const slips = rng.next() < profile.slip && ranked.length > 1 && ranked[1].rank > ranked[0].rank * BLUNDER;
  const choice = slips ? ranked[1] : ranked[0];
  return { type: 'discard', seat: view.seat, tile: tileOfKind(tiles, choice.k)! };
}

/** A slip never costs more than this: even beginners do not break up a finished group by accident. */
const BLUNDER = 0.4;
/** Points paid for dealing the winning tile, relative to the evaluator's scale (value / 25, times about four payments). */
const STAKE = 0.01;
/** Cost of feeding an exposure, on the same scale. */
const FEED = 0.004;
