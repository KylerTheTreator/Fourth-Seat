/** Own turn: Mahjong, joker and blank exchanges, challenges, and the discard. */
import type { TileId } from '../core';
import type { LegalAction, SeatAction, SeatView } from '../engine/types';
import { assessDanger } from './defence';
import type { Evaluator } from './evaluate';
import { BLANK, JOKER, kindAt } from './know';
import { tileOfKind } from './mind';
import type { Mind } from './mind';
import { BLUNDER } from './profiles';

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
  const rack = knowledge.have.slice();
  const now = evaluator.score(rack, shortlist) * SAME;
  const take = (o: (typeof legal.options)[number]): SeatAction =>
    ({ type: 'exchangeJoker', seat: view.seat, tile: o.tile, owner: o.owner, exposureId: o.exposureId });
  rack[JOKER]++;
  // Nobody overlooks a joker that wins.
  for (const option of legal.options) {
    const k = kindAt(option.tile);
    rack[k]--;
    const wins = evaluator.completes(rack);
    rack[k]++;
    if (wins) return take(option);
  }
  if (rng.next() < profile.missExchange) return undefined;

  // With no hopes left, any joker is still better here than with the others.
  let best = now || -1;
  let choice: (typeof legal.options)[number] | undefined;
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
  return choice && take(choice);
}

/** House rule: a blank buys back the discard that helps most, once one really helps. */
function exchangeBlank(mind: Mind, legal: Legal<'exchangeBlank'>, evaluator: Evaluator): SeatAction | undefined {
  const { view, knowledge } = mind;
  const rack = knowledge.have.slice();
  rack[BLANK]--;
  let best = 0;
  let choice: TileId | undefined;
  // The fetched tile counts as live here, or hands that need it would be left out.
  const live = knowledge.live.slice();
  for (const k of new Set(legal.discards.map(kindAt))) live[k]++;
  const shortlist = mind.evaluator([], { live }).shortlist(rack);
  const now = evaluator.score(rack, shortlist);
  const seen = new Set<number>();
  for (const tile of legal.discards) {
    const k = kindAt(tile);
    if (seen.has(k)) continue;
    seen.add(k);
    rack[k]++;
    const wins = evaluator.completes(rack);
    const score = evaluator.score(rack, shortlist);
    rack[k]--;
    if (wins) return { type: 'exchangeBlank', seat: view.seat, blank: legal.blanks[0], discard: tile };
    if (score > best) {
      best = score;
      choice = tile;
    }
  }
  if (choice === undefined || best <= now * 1.3) return undefined;
  return { type: 'exchangeBlank', seat: view.seat, blank: legal.blanks[0], discard: choice };
}

/** What it is worth to be rid of one tile of a kind, on the evaluator's scale. */
export interface DiscardWorth {
  /** By kind index; NaN for kinds not held. `hopes` = own chances without the tile, `risk` = what it may give away. */
  hopes: Float64Array;
  risk: Float64Array;
  /** hopes - risk, with wild tiles held back. */
  worth: Float64Array;
  /** Own chances after the best discard, looking at nothing but the own hand. */
  top: number;
}

export function weighDiscards(mind: Mind, evaluator: Evaluator, shortlist: Uint32Array): DiscardWorth {
  const { view, knowledge, profile } = mind;
  const keepScores = evaluator.withoutEach(knowledge.have, shortlist);
  const danger = profile.caution > 0 ? assessDanger(mind) : null;
  // Nobody draws after the last discard: who defends then has nothing left to hope for, only something to lose.
  const over = danger !== null && view.wallCount === 0;
  const top = over ? 0 : Math.max(...[...keepScores].filter((s) => !Number.isNaN(s)));
  const hopes = keepScores.map((s) => (over && !Number.isNaN(s) ? 0 : s));
  // In points: my own hopes are lost if somebody wins on this tile, and I pay double.
  const risk = hopes.map((_, k) =>
    danger ? profile.caution * (danger.wins[k] * top + danger.cost[k] * STAKE * hotStake(view, k) + danger.feeds[k] * FEED) : 0,
  );
  const worth = hopes.map((h, k) => {
    // Wild tiles are never thrown while anything else is as good.
    const wild = k === JOKER ? 1e-6 + top * 0.02 : k === BLANK ? 1e-6 + top * 0.5 : 0;
    return h - risk[k] - wild;
  });
  return { hopes, risk, worth, top };
}

function discard(mind: Mind, tiles: readonly TileId[], evaluator: Evaluator, shortlist: Uint32Array): SeatAction {
  const { view, profile, rng } = mind;
  const { worth, top } = weighDiscards(mind, evaluator, shortlist);
  const ranked = [...new Set(tiles.map(kindAt))]
    // Equal tiles are a coin toss.
    .map((k) => ({ k, rank: worth[k] + (top * 1e-6 + 1e-9) * rng.next() }))
    .sort((a, b) => b.rank - a.rank);
  const second = ranked.slice(1).find((r) => r.k !== JOKER && r.k !== BLANK);
  const slips = rng.next() < profile.slip && second !== undefined && second.rank > ranked[0].rank * BLUNDER;
  const choice = slips ? second : ranked[0];
  return { type: 'discard', seat: view.seat, tile: tileOfKind(tiles, choice.k)! };
}

/** The hot wall begins with this many tiles left. */
const HOT_WALL = 20;
/**
 * R14.1: how much worse it is to deal in now. With a kind nobody has discarded or exposed before, the discarder pays
 * four shares instead of two; without the deal-in it would have paid one share or none.
 */
export function hotStake(view: SeatView, kind: number): number {
  if (!view.rules.hotWall || view.wallCount > HOT_WALL) return 1;
  const same = (t: TileId): boolean => kindAt(t) === kind;
  const shown =
    view.discards.some((d) => d.swappedForBlank === null && same(d.tile)) ||
    view.seats.some((s) => s.exposures.some((e) => e.tiles.some(same)));
  return shown ? 1 : 2.5;
}

/** Points paid for dealing the winning tile, relative to the evaluator's scale (value / 25, times about four payments). */
const STAKE = 0.01;
/** Cost of feeding an exposure, on the same scale. */
const FEED = 0.004;
