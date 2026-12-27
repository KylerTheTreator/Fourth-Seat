/** Own turn: declare, swap for a joker, and throw a tile, junk first. */
import type { TileId } from '../../core';
import { kindIndex } from '../../core';
import type { LegalAction, SeatAction } from '../../engine/types';
import { BLANK, JOKER, kindAt } from '../know';
import { lookAround } from './defence';
import type { Fear } from './defence';
import { endTurn, lossOfEach, readLines, usefulness, weigh } from './plan';
import type { Mind, Worth } from './plan';

type Legal<T extends LegalAction['type']> = Extract<LegalAction, { type: T }>;

export interface Choice {
  action: SeatAction;
  /** See BotDecision. */
  effort: number;
}

/** An exchange must not make things worse; this absorbs rounding. */
const SAME = 1 - 1e-9;
const FLOWER = kindIndex('F');
const HONOURS = kindIndex('N');

export function chooseTurn(mind: Mind): Choice {
  const { view } = mind;
  const find = <T extends LegalAction['type']>(type: T) => view.legal.find((l): l is Legal<T> => l.type === type);
  const mahjong = find('mahjong');
  if (mahjong && mahjong.matches.length > 0) return { action: { type: 'mahjong', seat: view.seat }, effort: 1 };
  const jokers = find('exchangeJoker');
  const blanks = find('exchangeBlank');
  const swap = (jokers && swapJoker(mind, jokers)) ?? (blanks && useBlank(mind, blanks));
  if (swap) return { action: swap, effort: 1.2 };
  return discard(mind, find('discard')!.tiles);
}

// ───────────────────────────── Exchanges

type Swap = Legal<'exchangeJoker'>['options'][number];

/** Would a player of this kind see it? Fixed per group and tile, but a tile just drawn draws the eye. */
function notices({ view, level, persona }: Mind, option: Swap): boolean {
  if (level.seesSwaps) return true;
  const drawn = view.phase.type === 'turn' ? view.phase.drawn : null;
  const fresh = drawn !== null && kindAt(drawn) === kindAt(option.tile);
  return persona.fixed(`swap:${option.exposureId}:${kindAt(option.tile)}`) < (fresh ? 0.85 : 0.3);
}

function swapJoker(mind: Mind, legal: Legal<'exchangeJoker'>): SeatAction | undefined {
  const { view, knowledge } = mind;
  const have = knowledge.have.slice();
  const take = (o: Swap): SeatAction => ({ type: 'exchangeJoker', seat: view.seat, tile: o.tile, owner: o.owner, exposureId: o.exposureId });
  const { evaluator, shortlist } = weigh(mind, have);
  const now = evaluator.score(have, shortlist) * SAME;
  let best = now || -1;
  let choice: Swap | undefined;
  have[JOKER]++;
  for (const option of legal.options) {
    const k = kindAt(option.tile);
    have[k]--;
    const wins = evaluator.completes(have);
    const score = evaluator.score(have, shortlist);
    have[k]++;
    // Nobody overlooks a joker that wins.
    if (wins) return take(option);
    if (!notices(mind, option)) continue;
    // Between equals, take the joker out of somebody else's group.
    if (score > best || (choice?.owner === view.seat && score >= best)) {
      best = score;
      choice = option;
    }
  }
  return choice && take(choice);
}

/** House rule: a blank fetches a discard that brings the plan a step closer, once it is near enough to matter. */
function useBlank(mind: Mind, legal: Legal<'exchangeBlank'>): SeatAction | undefined {
  const { view, knowledge, plans, memory } = mind;
  const rack = knowledge.have.slice();
  rack[BLANK]--;
  const away = (have: Uint8Array): number => {
    const lines = readLines(mind, plans, have);
    return Math.min(14, ...lines.filter((l) => l.id === memory.lead || memory.backups.includes(l.id)).map((l) => l.away));
  };
  const { evaluator } = weigh(mind, rack);
  const now = away(rack);
  let choice: TileId | undefined;
  let nearest = Math.min(now, 5);
  const seen = new Set<number>();
  for (const tile of legal.discards) {
    const k = kindAt(tile);
    if (seen.has(k)) continue;
    seen.add(k);
    rack[k]++;
    const wins = evaluator.completes(rack);
    // The tile fetched is one that may have been thought gone.
    knowledge.live[k]++;
    const after = away(rack);
    knowledge.live[k]--;
    rack[k]--;
    if (wins) return { type: 'exchangeBlank', seat: view.seat, blank: legal.blanks[0], discard: tile };
    if (after < nearest) {
      nearest = after;
      choice = tile;
    }
  }
  return choice === undefined ? undefined : { type: 'exchangeBlank', seat: view.seat, blank: legal.blanks[0], discard: choice };
}

// ───────────────────────────── The discard

/** Losses closer than this feel the same, and habit decides. */
const CLOSE = 0.06;
/** A tile whose loss is below this is junk; above it, letting go of it hurts. */
const JUNK = 0.02;
/** How a person rates their own chances by tiles away; it takes a few draws per tile to get there. */
const CHANCE = [0.9, 0.6, 0.42, 0.28, 0.16, 0.09, 0.04];
/** From this wall on nobody who looks around throws a tile that a hand on show needs while it holds a safe one, however good its own hand. */
const NO_MORE_GIFTS = 30;
const NEEDED = 0.5;
const SAFE = 0.1;
/** With this much of the wall left it is too early to give up for fear alone, and two jokers are always worth playing for. */
const TOO_EARLY = 50;
const LUCKY = 2;
/** A strong player picks the safest of its useless tiles: how much that counts among the habits. */
const WARY = 40;
/** Throwing a joker away is the very last thing anybody does. */
const JOKER_HURTS = 0.3;
const JOKER_WHEN_DOGGING = 0.08;

export const chanceAt = (away: number, wall: number): number =>
  CHANCE[Math.min(away, CHANCE.length - 1)] * Math.min(1, wall / 4 / Math.max(1, 2.5 * away));

function discard(mind: Mind, tiles: readonly TileId[]): Choice {
  const { view, knowledge, memory, plans, level } = mind;
  const { have } = knowledge;
  const fear = lookAround(mind);
  const lead = readLines(mind).find((l) => l.id === memory.lead);
  const away = lead ? Math.max(1, lead.away) : 14;
  const chance = lead ? chanceAt(away, view.wallCount) : 0;
  if (memory.stage !== 'dogging' && level.fears < Infinity && givesUp(fear, chance, view.wallCount, have[JOKER])) {
    memory.stage = 'dogging';
    memory.changed = true;
  }
  const dogging = memory.stage === 'dogging';

  const worth = weigh(mind, have);
  const loss = lossOfEach(worth, have);
  const leadLoss = memory.backups.length === 0 ? loss : lossOfEach(onlyLead(mind, worth), have);
  const use = usefulness(mind);
  const kinds = [...new Set(tiles.map(kindAt))];
  const junkLeft = kinds.some((k) => k < JOKER && loss[k] < JUNK);
  const cost = (k: number): number => {
    if (k === BLANK) return 5;
    if (k === JOKER) return dogging ? JOKER_WHEN_DOGGING : loss[k] * chance + JOKER_HURTS;
    if (dogging) return fear.danger[k];
    // What the favourite needs stays while anything else can go.
    const needed = leadLoss[k] > 0.15 ? 0.15 : 0;
    // Where the table can be read, even the less careful are careful.
    const care = Math.max(level.care, fear.read[k]);
    return (loss[k] + needed) * Math.max(0.05, chance) + fear.danger[k] * care * (1 + 2 * chance);
  };
  // Even who has given up holds on to the good tiles while others are just as safe.
  const wary = (k: number): number => WARY * (level.fears <= 1 ? fear.danger[k] : fear.read[k] * fear.danger[k]) + (dogging ? loss[k] : 0);
  const ranked = safeOnes(kinds, fear, view.wallCount)
    .map((k) => ({ k, cost: cost(k), habit: habit(mind, k, use[k] ?? 0) + wary(k) })).sort((a, b) => a.cost - b.cost);
  const slack = CLOSE * Math.max(0.05, chance);
  const close = ranked.filter((r) => r.cost <= ranked[0].cost + (dogging ? 0.01 : junkLeft ? JUNK * Math.max(0.05, chance) : slack));
  const choice = close.reduce((a, b) => (b.habit < a.habit ? b : a));
  const drawn = view.phase.type === 'turn' ? view.phase.drawn : null;
  const tile = drawn !== null && kindAt(drawn) === choice.k ? drawn : tiles.find((t) => kindAt(t) === choice.k)!;

  const effort = effortOf(mind, { junkLeft, close: close.length, thrownBack: tile === drawn, fear, dogging });
  const rack = have.slice();
  rack[choice.k]--;
  endTurn(mind, readLines(mind, plans, rack).find((l) => l.id === memory.lead)?.away ?? 14, choice.k, dogging || loss[choice.k] < JUNK);
  return { action: { type: 'discard', seat: view.seat, tile }, effort };
}

/** Late in the game: without the tiles that a hand on show needs, if that leaves a safe one. */
function safeOnes(kinds: readonly number[], { read }: Fear, wall: number): readonly number[] {
  if (wall >= NO_MORE_GIFTS || !kinds.some((k) => k < JOKER && read[k] <= SAFE)) return kinds;
  return kinds.filter((k) => k >= JOKER || read[k] < NEEDED);
}

/** The lead alone, within the same versions. */
function onlyLead({ plans, memory }: Mind, { evaluator, shortlist }: Worth): Worth {
  return { evaluator, shortlist: shortlist.filter((p) => plans.hands[plans.hand[p]].id === memory.lead) };
}

/** Time to stop trying: somebody is close and the own hand is not, or there is no hand left to make. */
function givesUp({ threat }: Fear, chance: number, wall: number, jokers: number): boolean {
  if (chance === 0) return true;
  if (jokers >= LUCKY && wall >= 24) return false;
  return (threat >= 0.45 && chance < 0.12 && wall < TOO_EARLY) || (wall < 24 && chance < 0.05);
}

/** Which of several useless tiles goes first; lower = sooner. */
function habit({ view, knowledge, persona, level, memory }: Mind, k: number, use: number): number {
  const early = view.wallCount > 60;
  let h = use + 0.1 * persona.fixed(`tile:${memory.turns}:${k}`);
  if (knowledge.have[k] > 1) h += 0.2;
  if (!level.watches) return h;
  // Winds, dragons and flowers nobody needs yet will be wanted later: out with them early, or not at all.
  if (k >= HONOURS || k === FLOWER) h += early ? -0.25 : 0.1;
  const thrown = view.discards.filter((d) => d.claimedBy === null && kindAt(d.tile) === k).length;
  if (!early) h -= (level.fears <= 1 ? 0.35 : 0.15) * Math.min(2, thrown);
  return h;
}

// ───────────────────────────── How long it takes

interface Situation {
  junkLeft: boolean;
  /** Tiles that seemed equally good to throw. */
  close: number;
  thrownBack: boolean;
  fear: Fear;
  dogging: boolean;
}

function effortOf({ view, memory }: Mind, s: Situation): number {
  const after = view.phase.type === 'turn' ? view.phase.after : 'draw';
  if (memory.changed) return 2.6;
  if (after === 'call') return 2.2;
  if (after === 'deal') return 1.8;
  const early = view.wallCount > 75 ? 0.85 : 1;
  if (s.fear.threat >= 0.4) return s.dogging && s.close > 1 ? 1.3 : 1.7;
  if (s.junkLeft) return early * (s.thrownBack ? 0.5 : 0.9);
  return early * (s.close > 1 ? 1.9 : 1.4);
}
