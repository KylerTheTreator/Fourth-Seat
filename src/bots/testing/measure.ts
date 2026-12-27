/** Figures about how bots play: strength, mistakes as the review's judge sees them, and habits no person has. */
import { BUNDLED_CARDS, isSinglesAndPairs } from '../../card';
import type { Card, CardHand } from '../../card';
import { SEATS, isJoker, kindOf } from '../../core';
import type { TileId } from '../../core';
import type { SeatAction, SeatView } from '../../engine';
import { Evaluator } from '../evaluate';
import { judgeAction } from '../index';
import { JOKER, countTiles, kindAt, know, shape } from '../know';
import type { Knowledge } from '../know';
import { plansFor } from '../plans';
import type { Plans } from '../plans';
import { PROFILES } from '../profiles';
import type { BotStyle } from '../types';
import { playGame } from './arena';
import type { Chair, Decided } from './arena';

/** A mistake that costs this share of the position is a big one. */
export const BIG = 0.3;

export interface Figures {
  games: number;
  wins: number;
  points: number;
  dealtIn: number;
  walls: number;
  /** Own discards. */
  discards: number;
  big: number;
  bigPass: number;
  bigCall: number;
  /** Big mistakes and discards by difficulty of the choice: easy, medium, hard. */
  split: { big: [number, number, number]; of: [number, number, number] };
  setbacks: number;
  /** Threw a tile that the hand aimed at needs, with nobody showing much and one at hand that it does not need. */
  ownGoals: number;
  jokersThrown: number;
  calls: number;
  /** Good calls the judge would have made. */
  missedCalls: number;
  swaps: number;
  /** Turns that ended with a joker still there for the taking. */
  missedSwaps: number;
  /** Changes of the line that looks best after a discard, and how many of them went back to the line before. */
  switches: number;
  backAgain: number;
  /** The same for the bot's own plan, where it has one. */
  planSwitches: number;
  planBack: number;
  /** Gave up 20% or more of its own hand for safety; with nobody showing two exposures and a long wall. */
  sacrifices: number;
  blindSacrifices: number;
  dogged: number;
  /** Charleston: votes against a second round, games in which somebody stopped it, passes that may be blind and are, tiles offered. */
  votes: number;
  stops: number;
  stopped: number;
  blindChances: number;
  blind: number;
  courtesies: number;
  offered: number;
  /** Tiles left at the own wins, added up. */
  leftAtWin: number;
  /** Calls before a third of the wall is gone; games with a call, and the wall at the first one, added up. */
  earlyCalls: number;
  callers: number;
  firstCall: number;
  /** Calls that leave more to find than the draws to come allow (two draws a tile). */
  vainCalls: number;
  /** Calls with fewer than 7 tiles in place before. */
  thinCalls: number;
  /** Games that ended aiming at a concealed hand, and at one of singles and pairs; the same for wins. */
  aimsAt: { concealed: number; pairs: number };
  wonBy: { concealed: number; pairs: number };
  /** Calls that show a joker before a third of the wall is gone. */
  earlyJokers: number;
  /** Turns on which a joker is held that the hand aimed at cannot take, and jokers left in the rack at the end. */
  idleJokers: number;
  leftJokers: number;
  /** Turns with a player whose groups fit at most two hands, or two groups that fit one section only; tiles thrown that those need, with a useless safe one at hand (one group shown, more), and late in the game with any safe one. */
  readable: number;
  fed: [number, number];
  fedLate: number;
  /** By card hand: what the bot was after at the end, and what it won with. */
  aims: Map<string, number>;
  wonWith: Map<string, number>;
  effort: number;
  decisions: number;
  ms: number;
  maxMs: number;
}

const none = (): Figures => ({
  games: 0, wins: 0, points: 0, dealtIn: 0, walls: 0, discards: 0, big: 0, bigPass: 0, bigCall: 0,
  split: { big: [0, 0, 0], of: [0, 0, 0] }, setbacks: 0, ownGoals: 0, jokersThrown: 0, calls: 0, missedCalls: 0, swaps: 0, missedSwaps: 0,
  switches: 0, backAgain: 0, planSwitches: 0, planBack: 0, sacrifices: 0, blindSacrifices: 0, dogged: 0,
  votes: 0, stops: 0, stopped: 0, blindChances: 0, blind: 0, courtesies: 0, offered: 0, earlyJokers: 0, leftAtWin: 0, earlyCalls: 0, callers: 0, firstCall: 0, vainCalls: 0, thinCalls: 0,
  aimsAt: { concealed: 0, pairs: 0 }, wonBy: { concealed: 0, pairs: 0 }, idleJokers: 0, leftJokers: 0,
  readable: 0, fed: [0, 0], fedLate: 0, aims: new Map(), wonWith: new Map(), effort: 0, decisions: 0, ms: 0, maxMs: 0,
});

/** Tiles away from the nearest hand. */
export function distance(plans: Plans, have: Uint8Array, live: Int8Array): number {
  let best = 14;
  for (let p = 0; p < plans.count; p++) {
    let low = 0;
    let high = 0;
    for (let e = plans.start[p]; e < plans.start[p + 1]; e++) {
      const k = plans.kind[e];
      const spare = have[k] - plans.low[e];
      if (spare < 0) low += live[k] < -spare ? 99 : -spare;
      high += Math.max(0, plans.high[e] - Math.max(0, spare));
    }
    best = Math.min(best, low + Math.max(0, high - have[JOKER]));
  }
  return best;
}

/** The line the Expert's arithmetic likes best for these tiles. */
function targetOf(knowledge: Knowledge, plans: Plans, have: Uint8Array): number {
  const evaluator = new Evaluator(knowledge, plans, PROFILES.expert, () => 1);
  const weights = new Float64Array(plans.hands.length);
  for (let p = 0; p < plans.count; p++) weights[plans.hand[p]] += evaluator.weigh(p, have) ** 2;
  let best = 0;
  weights.forEach((w, h) => { if (w > weights[best]) best = h; });
  return weights[best] > 0 ? best : -1;
}

/** Tiles missing for one hand, in the version nearest to these tiles, and the jokers that version cannot take. */
function standing(plans: Plans, hand: number, have: Uint8Array, live: Int8Array): { away: number; idle: number } {
  let nearest = 99;
  let idle = 0;
  for (let p = 0; p < plans.count; p++) {
    if (plans.hand[p] !== hand) continue;
    let low = 0;
    let high = 0;
    for (let e = plans.start[p]; e < plans.start[p + 1]; e++) {
      const spare = have[plans.kind[e]] - plans.low[e];
      if (spare < 0) low += live[plans.kind[e]] < -spare ? 99 : -spare;
      high += Math.max(0, plans.high[e] - Math.max(0, spare));
    }
    const away = low + Math.max(0, high - have[JOKER]);
    if (away >= nearest) continue;
    nearest = away;
    idle = Math.max(0, have[JOKER] - high);
  }
  return { away: nearest, idle };
}

/** By kind index: does a player whose groups fit at most two card hands, or only hands of one section, need the tile? Only players with `from` groups or more. Null if nobody can be read like that. */
export function openBook(view: SeatView, card: Card, knowledge: Knowledge, from = 1): { needed: Set<number>; maybe: Set<number> } | null {
  const needed = new Set<number>();
  const maybe = new Set<number>();
  let found = false;
  for (const seat of SEATS) {
    const other = view.seats[seat];
    if (seat === view.seat || other.dead || other.exposures.length < from) continue;
    const plans = plansFor(card, other.exposures.map(shape));
    const fits: number[] = [];
    for (let p = 0; p < plans.count; p++) {
      let possible = true;
      for (let e = plans.start[p]; e < plans.start[p + 1]; e++) if (knowledge.live[plans.kind[e]] < plans.low[e]) possible = false;
      if (possible) fits.push(p);
    }
    const hands = [...new Set(fits.map((p) => plans.hand[p]))];
    const oneSection = other.exposures.length >= 2 && new Set(hands.map((h) => plans.hands[h].section)).size === 1;
    if (hands.length === 0 || (hands.length > 2 && !oneSection)) continue;
    found = true;
    // What it let go by since its last turn, or can no longer be completed with, needs no care.
    const lately = view.discards.slice(view.discards.findLastIndex((d) => d.by === seat || d.claimedBy === seat));
    const harmless = new Set(lately.map((d) => kindAt(d.tile)));
    const times = new Map<number, number>();
    for (const p of fits) for (let e = plans.start[p]; e < plans.start[p + 1]; e++) times.set(plans.kind[e], (times.get(plans.kind[e]) ?? 0) + 1);
    for (const [k, n] of times) {
      if (harmless.has(k) || knowledge.live[k] === 0) continue;
      maybe.add(k);
      if (n * 2 >= fits.length) needed.add(k);
    }
  }
  return found ? { needed, maybe } : null;
}

const count = (to: Figures['aimsAt'], hand: CardHand): void => {
  if (hand.concealed) to.concealed++;
  if (isSinglesAndPairs(hand)) to.pairs++;
};
const add = (to: Map<string, number>, id: string): void => void to.set(id, (to.get(id) ?? 0) + 1);

class Watch {
  /** What it was after when last seen. */
  aim: string | null = null;
  private called = false;
  private readonly targets: number[] = [];
  private readonly plans: string[] = [];
  constructor(private readonly f: Figures, private readonly card: Card) {}

  see({ view, action, decision, ms }: Decided): void {
    const { f, card } = this;
    f.decisions++;
    f.ms += ms;
    f.maxMs = Math.max(f.maxMs, ms);
    const verdict = judgeAction(view, card, action);
    if (action.type === 'pass' && verdict && verdict.loss >= BIG) f.bigPass++;
    this.seePassing(view, action);
    if (action.type === 'claim') {
      if (action.claim.type === 'expose') {
        f.calls++;
        if (view.wallCount > 70 && action.claim.tiles.some(isJoker)) f.earlyJokers++;
        this.seeCall(view, action.claim.tiles);
      }
      const { best = null, loss = 0 } = verdict ?? {};
      if (loss >= BIG) f.bigCall++;
      if (action.claim.type === 'pass' && best?.type === 'claim' && best.claim.type === 'expose' && loss > 0.05) f.missedCalls++;
    }
    if (action.type === 'exchangeJoker') f.swaps++;
    if (action.type !== 'discard') return;
    f.discards++;
    f.effort += decision.effort;
    if (verdict) {
      const level = verdict.open >= 0.5 ? 0 : verdict.open < 0.2 ? 2 : 1;
      f.split.of[level]++;
      if (verdict.loss >= BIG) {
        f.big++;
        f.split.big[level]++;
      }
    }
    if (isJoker(action.tile)) f.jokersThrown++;
    if (view.legal.some((l) => l.type === 'exchangeJoker')) f.missedSwaps++;
    this.seePlan(view, action, decision.memory);
  }

  private seeCall(view: SeatView, tiles: readonly TileId[]): void {
    const { f, card } = this;
    if (view.wallCount > 70) f.earlyCalls++;
    if (!this.called) {
      this.called = true;
      f.callers++;
      f.firstCall += view.wallCount;
    }
    if (view.phase.type !== 'callWindow') return;
    const { have, live } = know(view);
    const own = view.seats[view.seat].exposures.map(shape);
    const before = distance(plansFor(card, own), have, live);
    const rack = have.slice();
    for (const t of tiles) rack[kindAt(t)]--;
    const after = distance(plansFor(card, [...own, { kind: kindOf(view.phase.tile), size: tiles.length + 1 }]), rack, live);
    if (14 - before < 7) f.thinCalls++;
    if (after > 1 ? view.wallCount / 4 < 2 * after : view.wallCount < 3) f.vainCalls++;
  }

  private seePassing(view: SeatView, action: SeatAction): void {
    const { f } = this;
    if (action.type === 'charlestonVote') {
      f.votes++;
      if (action.stop) f.stops++;
    }
    if (action.type === 'pass' && view.legal.some((l) => l.type === 'pass' && l.maxBlind > 0)) {
      f.blindChances++;
      if (action.blind > 0) f.blind++;
    }
    if (action.type === 'courtesy') {
      f.courtesies++;
      f.offered += action.tiles.length;
    }
  }

  private seeReading(view: SeatView, thrown: number, plans: Plans, knowledge: Knowledge): void {
    const { f } = this;
    const book = openBook(view, this.card, knowledge);
    if (!book) return;
    f.readable++;
    if (!book.needed.has(thrown)) return;
    const without = (k: number): number => {
      const rack = knowledge.have.slice();
      rack[k]--;
      return distance(plans, rack, knowledge.live);
    };
    const safe = [...new Set(view.rack.map(kindAt))].filter((k) => k < JOKER && !book.maybe.has(k));
    const now = without(thrown);
    if (safe.some((k) => without(k) <= now)) f.fed[openBook(view, this.card, knowledge, 2)?.needed.has(thrown) ? 1 : 0]++;
    else if (view.wallCount < 30 && safe.length > 0) f.fedLate++;
  }

  private seePlan(view: SeatView, action: Extract<SeatAction, { type: 'discard' }>, memory: Decided['decision']['memory']): void {
    const { f, card } = this;
    const knowledge = know(view);
    const plans = plansFor(card, view.seats[view.seat].exposures.map(shape));
    const after = countTiles(view.rack.filter((t) => t !== action.tile));
    const threat = view.wallCount < 20 || SEATS.some((s) => s !== view.seat && view.seats[s].exposures.length >= 2);
    let nearest = 14;
    for (const k of new Set(view.rack.map(kindAt))) {
      const rack = knowledge.have.slice();
      rack[k]--;
      nearest = Math.min(nearest, distance(plans, rack, knowledge.live));
    }
    if (nearest < 14 && distance(plans, after, knowledge.live) > nearest) {
      if (threat) f.sacrifices++;
      else f.setbacks++;
    }
    const target = targetOf(knowledge, plans, after);
    this.seeReading(view, kindAt(action.tile), plans, knowledge);
    const wants = (memory as { lead?: string | null } | null)?.lead ?? (target >= 0 ? plans.hands[target].id : null);
    this.aim = wants ?? this.aim;
    if (wants !== null) {
      const hand = plans.hands.findIndex((h) => h.id === wants);
      const { away, idle } = standing(plans, hand, after, knowledge.live);
      if (idle > 0) f.idleJokers++;
      const without = (k: number): number => {
        const rack = knowledge.have.slice();
        rack[k]--;
        return standing(plans, hand, rack, knowledge.live).away;
      };
      if (!threat && away < 99 && view.rack.some((t) => kindAt(t) < JOKER && without(kindAt(t)) < away)) f.ownGoals++;
    }
    if (target >= 0) track(this.targets, target, () => f.switches++, () => f.backAgain++);
    const lead = (memory as { lead?: string | null } | null)?.lead;
    if (lead) track(this.plans, lead, () => f.planSwitches++, () => f.planBack++);
    if ((memory as { stage?: string } | null)?.stage === 'dogging') f.dogged++;
  }
}

function track<T>(seen: T[], now: T, onSwitch: () => void, onBack: () => void): void {
  if (seen.at(-1) === now) return;
  if (seen.length > 0) onSwitch();
  if (seen.at(-2) === now) onBack();
  seen.push(now);
}

/** Plays `games` deals with these four, moving everybody one seat on after each. Figures per level and style. */
export function measure(name: string, chairs: readonly Chair[], games: number, card: Card = BUNDLED_CARDS[0]): Map<string, Figures> {
  const all = new Map<string, Figures>();
  const of = (c: Chair): Figures => {
    const key = `${c.style} ${c.difficulty}`;
    if (!all.has(key)) all.set(key, none());
    return all.get(key)!;
  };
  for (let g = 0; g < games; g++) {
    const seated = SEATS.map((s) => chairs[(s + g) % 4]);
    const watches = SEATS.map((s) => new Watch(of(seated[s]), card));
    const { state } = playGame(`${name}:${g}`, seated, (d) => watches[d.seat].see(d), undefined, card);
    if (state.phase.type !== 'gameOver') throw new Error('not over');
    const { result } = state.phase;
    const stopped = state.log.some((e) => e.type === 'charlestonStopped');
    for (const s of SEATS) {
      const f = of(seated[s]);
      f.games++;
      if (stopped) f.stopped++;
      const { aim } = watches[s];
      if (aim !== null) {
        add(f.aims, aim);
        count(f.aimsAt, card.hands.find((h) => h.id === aim)!);
      }
      if (result.type === 'mahjong' && result.winner === s) {
        add(f.wonWith, result.match.handId);
        count(f.wonBy, card.hands.find((h) => h.id === result.match.handId)!);
        f.leftAtWin += state.wall.length;
      }
      else f.leftJokers += result.racks[s].filter(isJoker).length;
      if (result.type === 'wall') f.walls++;
      else {
        f.points += result.score.deltas[s];
        if (result.winner === s) f.wins++;
        if (result.discarder === s) f.dealtIn++;
      }
    }
  }
  return all;
}

/** Wins, points and deal-ins only. */
export function ladder(chairs: readonly Chair[], games: number): string {
  const all = new Map<string, Figures>();
  for (const c of chairs) all.set(`${c.style} ${c.difficulty}`, none());
  const won = new Map<string, [number, number]>();
  let turns = 0;
  for (let g = 0; g < games; g++) {
    const seated = SEATS.map((s) => chairs[(s + g) % 4]);
    const { state } = playGame(`ladder:${g}`, seated);
    if (state.phase.type !== 'gameOver') throw new Error('not over');
    const { result } = state.phase;
    turns += state.discards.length;
    if (result.type === 'mahjong') {
      const { style, difficulty } = seated[result.winner];
      const [pairs, hidden] = won.get(`${style} ${difficulty}`) ?? [0, 0];
      won.set(`${style} ${difficulty}`, [pairs + Number(result.match.singlesAndPairs), hidden + Number(result.match.concealed)]);
    }
    SEATS.forEach((s) => {
      const f = all.get(`${seated[s].style} ${seated[s].difficulty}`)!;
      f.games++;
      f.calls += state.seats[s].exposures.length;
      if (result.type === 'wall') return void f.walls++;
      f.points += result.score.deltas[s];
      if (result.winner === s) {
        f.wins++;
        f.leftAtWin += state.wall.length;
      }
      if (result.discarder === s) f.dealtIn++;
    });
  }
  const walls = [...all.values()].reduce((n, f) => n + f.walls, 0) / 4;
  const rows = [...all].map(([name, f]) => `  ${name}: wins ${percent(f.wins, f.games)}, ${(f.points / f.games).toFixed(1)} points, deals in ${percent(f.dealtIn, f.games)}, ${(f.calls / f.games).toFixed(2)} groups shown, ${(f.leftAtWin / f.wins).toFixed(0)} tiles left at its wins; of these wins ${percent(won.get(name)?.[1] ?? 0, f.wins)} concealed, ${percent(won.get(name)?.[0] ?? 0, f.wins)} singles and pairs`);
  return `ladder ${games} games: no winner ${percent(walls, games)}, ${(turns / games).toFixed(0)} discards\n${rows.join('\n')}`;
}

const percent = (n: number, of: number): string => (of === 0 ? '-' : `${((100 * n) / of).toFixed(1)}%`);

/** The most common entry and its share; how many different ones. */
function favourite(of: ReadonlyMap<string, number>): string {
  const all = [...of].sort((a, b) => b[1] - a[1]);
  const total = all.reduce((n, [, times]) => n + times, 0);
  return total === 0 ? '-' : `${percent(all[0][1], total)} ${all[0][0]} (${all.length} different)`;
}

const ROWS: [string, (f: Figures) => string][] = [
  ['Games with no winner', (f) => percent(f.walls, f.games)],
  ['Wins', (f) => percent(f.wins, f.games)],
  ['Points per game', (f) => (f.points / f.games).toFixed(1)],
  ['Dealt in', (f) => percent(f.dealtIn, f.games)],
  ['Big mistakes: discards', (f) => (f.big / f.games).toFixed(2)],
  ['... rate easy / medium / hard', (f) => f.split.big.map((n, i) => percent(n, f.split.of[i])).join(' / ')],
  ['Big mistakes: passes, calls', (f) => `${(f.bigPass / f.games).toFixed(2)}, ${(f.bigCall / f.games).toFixed(2)}`],
  ['Needless set-backs', (f) => (f.setbacks / f.games).toFixed(2)],
  ['Threw a tile its own hand needs, for no reason', (f) => (f.ownGoals / f.games).toFixed(2)],
  ['Set-backs under threat', (f) => (f.sacrifices / f.games).toFixed(2)],
  ['Jokers thrown', (f) => (f.jokersThrown / f.games).toFixed(2)],
  ['Calls made / missed', (f) => `${(f.calls / f.games).toFixed(2)} / ${(f.missedCalls / f.games).toFixed(2)}`],
  ['Joker swaps made / turns with one left', (f) => `${(f.swaps / f.games).toFixed(2)} / ${(f.missedSwaps / f.games).toFixed(2)}`],
  ['Best-looking line changes (A-B-A)', (f) => `${(f.switches / f.games).toFixed(2)} (${(f.backAgain / f.games).toFixed(3)})`],
  ['Own plan changes (A-B-A)', (f) => `${(f.planSwitches / f.games).toFixed(2)} (${(f.planBack / f.games).toFixed(3)})`],
  ['Discards while dogging', (f) => percent(f.dogged, f.discards)],
  ['Charleston: votes to stop, games stopped', (f) => `${percent(f.stops, f.votes)}, ${percent(f.stopped, f.games)}`],
  ['Blind passes where allowed', (f) => percent(f.blind, f.blindChances)],
  ['Tiles offered on the courtesy pass', (f) => (f.offered / f.courtesies).toFixed(2)],
  ['Tiles left in the wall at its wins', (f) => (f.leftAtWin / f.wins).toFixed(1)],
  ['Aimed at concealed hands / singles and pairs', (f) => `${percent(f.aimsAt.concealed, f.games)} / ${percent(f.aimsAt.pairs, f.games)}`],
  ['Won with concealed hands / singles and pairs', (f) => `${percent(f.wonBy.concealed, f.wins)} / ${percent(f.wonBy.pairs, f.wins)}`],
  ['Games with a call; wall at the first one', (f) => `${percent(f.callers, f.games)}; ${(f.firstCall / f.callers).toFixed(0)}`],
  ['Calls at wall over 70, per game', (f) => (f.earlyCalls / f.games).toFixed(2)],
  ['Calls with too few draws left; with under 7 tiles in place, per game', (f) => `${(f.vainCalls / f.games).toFixed(3)}; ${(f.thinCalls / f.games).toFixed(3)}`],
  ['Early calls that show a joker (wall over 70)', (f) => (f.earlyJokers / f.games).toFixed(3)],
  ['Turns holding a joker the hand cannot take', (f) => percent(f.idleJokers, f.discards)],
  ['Jokers left in the rack of those who did not win', (f) => (f.leftJokers / (f.games - f.wins)).toFixed(2)],
  ['Fed a hand that could be read needlessly: one group shown / more; late', (f) => `${(f.fed[0] / f.games).toFixed(3)} / ${(f.fed[1] / f.games).toFixed(3)}; ${(f.fedLate / f.games).toFixed(3)} (${(f.readable / f.games).toFixed(1)} turns)`],
  ['Most common hand aimed at', (f) => favourite(f.aims)],
  ['Most common hand won with', (f) => favourite(f.wonWith)],
  ['Average effort', (f) => (f.effort / f.discards).toFixed(2)],
  ['ms per decision (max)', (f) => `${(f.ms / f.decisions).toFixed(2)} (${f.maxMs.toFixed(0)})`],
];

export function tableOf(columns: ReadonlyMap<string, Figures>): string {
  const names = [...columns.keys()];
  const line = (cells: string[]): string => `| ${cells.join(' | ')} |`;
  return [
    line(['Per bot-game', ...names]), line(['', ...names].map(() => '---')),
    ...ROWS.map(([label, show]) => line([label, ...names.map((n) => show(columns.get(n)!))])),
  ].join('\n');
}

export const styled = (style: BotStyle, ...levels: Chair['difficulty'][]): Chair[] => levels.map((difficulty) => ({ difficulty, style }));
