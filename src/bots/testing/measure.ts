/** Figures about how bots play: strength, mistakes as the review's judge sees them, and habits no person has. */
import { BUNDLED_CARDS } from '../../card';
import type { Card } from '../../card';
import { SEATS, isJoker } from '../../core';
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
  effort: number;
  decisions: number;
  ms: number;
  maxMs: number;
}

const none = (): Figures => ({
  games: 0, wins: 0, points: 0, dealtIn: 0, walls: 0, discards: 0, big: 0, bigPass: 0, bigCall: 0,
  split: { big: [0, 0, 0], of: [0, 0, 0] }, setbacks: 0, jokersThrown: 0, calls: 0, missedCalls: 0, swaps: 0, missedSwaps: 0,
  switches: 0, backAgain: 0, planSwitches: 0, planBack: 0, sacrifices: 0, blindSacrifices: 0, dogged: 0, effort: 0, decisions: 0, ms: 0, maxMs: 0,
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

class Watch {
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
    if (action.type === 'claim') {
      if (action.claim.type === 'expose') f.calls++;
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
    for (const s of SEATS) {
      const f = of(seated[s]);
      f.games++;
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
      if (result.winner === s) f.wins++;
      if (result.discarder === s) f.dealtIn++;
    });
  }
  const walls = [...all.values()].reduce((n, f) => n + f.walls, 0) / 4;
  const rows = [...all].map(([name, f]) => `  ${name}: wins ${percent(f.wins, f.games)}, ${(f.points / f.games).toFixed(1)} points, deals in ${percent(f.dealtIn, f.games)}, ${(f.calls / f.games).toFixed(2)} calls; of its wins ${percent(won.get(name)?.[1] ?? 0, f.wins)} concealed, ${percent(won.get(name)?.[0] ?? 0, f.wins)} singles and pairs`);
  return `ladder ${games} games: no winner ${percent(walls, games)}, ${(turns / games).toFixed(0)} discards\n${rows.join('\n')}`;
}

const percent = (n: number, of: number): string => (of === 0 ? '-' : `${((100 * n) / of).toFixed(1)}%`);

const ROWS: [string, (f: Figures) => string][] = [
  ['Games with no winner', (f) => percent(f.walls, f.games)],
  ['Wins', (f) => percent(f.wins, f.games)],
  ['Points per game', (f) => (f.points / f.games).toFixed(1)],
  ['Dealt in', (f) => percent(f.dealtIn, f.games)],
  ['Big mistakes: discards', (f) => (f.big / f.games).toFixed(2)],
  ['... rate easy / medium / hard', (f) => f.split.big.map((n, i) => percent(n, f.split.of[i])).join(' / ')],
  ['Big mistakes: passes, calls', (f) => `${(f.bigPass / f.games).toFixed(2)}, ${(f.bigCall / f.games).toFixed(2)}`],
  ['Needless set-backs', (f) => (f.setbacks / f.games).toFixed(2)],
  ['Set-backs under threat', (f) => (f.sacrifices / f.games).toFixed(2)],
  ['Jokers thrown', (f) => (f.jokersThrown / f.games).toFixed(2)],
  ['Calls made / missed', (f) => `${(f.calls / f.games).toFixed(2)} / ${(f.missedCalls / f.games).toFixed(2)}`],
  ['Joker swaps made / turns with one left', (f) => `${(f.swaps / f.games).toFixed(2)} / ${(f.missedSwaps / f.games).toFixed(2)}`],
  ['Best-looking line changes (A-B-A)', (f) => `${(f.switches / f.games).toFixed(2)} (${(f.backAgain / f.games).toFixed(3)})`],
  ['Own plan changes (A-B-A)', (f) => `${(f.planSwitches / f.games).toFixed(2)} (${(f.planBack / f.games).toFixed(3)})`],
  ['Discards while dogging', (f) => percent(f.dogged, f.discards)],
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
