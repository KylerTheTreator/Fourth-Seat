/**
 * The plan of a human-like bot: which hands it has in mind and when it changes them. Works the way people count, with
 * tiles away and a few rules of thumb, on any card: it knows a hand only by its groups and its section.
 */
import { ALL_KINDS, copiesOf } from '../../core';
import type { SeatView } from '../../engine/types';
import type { Card } from '../../card/types';
import { Evaluator } from '../evaluate';
import type { EvaluatorOptions } from '../evaluate';
import { JOKER, NATURAL_KINDS, know, shape } from '../know';
import type { Knowledge } from '../know';
import { plansFor } from '../plans';
import type { ExposedShape, Plans } from '../plans';
import { LEVELS, personaOf } from './levels';
import type { Level, Persona } from './levels';
import type { BotMemory, Stage } from './memory';
import type { BotContext } from '../types';

/** One decision's working set. */
export interface Mind {
  view: SeatView;
  card: Card;
  level: Level;
  persona: Persona;
  knowledge: Knowledge;
  /** Copies it believes can still turn up. */
  live: Int8Array;
  plans: Plans;
  memory: BotMemory;
}

/** How a card hand looks from this rack, in its best version. */
export interface Line {
  /** Index into plans.hands. */
  hand: number;
  id: string;
  /** Tiles missing. */
  away: number;
  /** The same with everything a player feels makes it harder or easier. Lower is better. */
  feel: number;
  /** The version it looked at: an index into the plans. */
  version: number;
}

const ownShapes = (view: SeatView): ExposedShape[] => view.seats[view.seat].exposures.map(shape);

export function openMind(ctx: BotContext): Mind {
  const { view, card, difficulty } = ctx;
  const level = LEVELS[difficulty];
  const knowledge = know(view);
  const persona = personaOf(ctx.temper ?? `${view.cardId}:${view.seat}:${view.discards[0]?.tile ?? ''}`);
  const live = level.watches ? knowledge.live : knowledge.have.map((n, k) => Math.max(0, copies(k) - n)) as unknown as Int8Array;
  const old = ctx.memory;
  const mind: Mind = {
    view, card, level, persona, knowledge, live: Int8Array.from(live), plans: plansFor(card, ownShapes(view)),
    memory: old && old.seat === view.seat && old.cardId === card.id && old.events <= view.eventCount ? structured(old) : fresh(view, card),
  };
  mind.memory.events = view.eventCount;
  updatePlan(mind);
  return mind;
}

const copies = (k: number): number => (k > JOKER ? 0 : copiesOf(ALL_KINDS[k]));
const structured = (m: BotMemory): BotMemory => ({
  ...m, backups: [...m.backups], dropped: [...m.dropped], thrown: [...m.thrown], exposures: [...m.exposures], accused: [...m.accused],
});

const fresh = (view: SeatView, card: Card): BotMemory => ({
  seat: view.seat, cardId: card.id, events: view.eventCount, stage: 'explore', lead: null, backups: [], dropped: [], nearest: 14, stalled: 0,
  hopeless: 0, turns: view.discards.filter((d) => d.by === view.seat).length, thrown: [], exposures: [0, 0, 0, 0], accused: [], changed: false,
});

// ───────────────────────────── Looking at the card

/** What one missing tile, or a second one of the same, costs in a pair or single and in a group that takes jokers. */
const ONE_LOW = 0.9;
const MORE_LOW = 1.25;
const EASY_GROUP = 0.4;
const CONCEALED = 0.7;
/** The last copy is not one to count on; a copy that is gone needs a joker. */
const LAST_COPY = 0.5;
const GONE = 0.4;

/** Every hand that can still be made, the most promising first. `have` may be another rack than the one held. */
export function readLines(mind: Mind, plans: Plans = mind.plans, have: Uint8Array = mind.knowledge.have): Line[] {
  const { level, persona, knowledge, live } = mind;
  const { start, kind, low, high, hand, hands } = plans;
  const best: (Line | undefined)[] = [];
  for (let p = 0; p < plans.count; p++) {
    let missingLow = 0;
    let missingHigh = 0;
    let gone = 0;
    let extra = 0;
    let possible = true;
    let open = 0;
    for (let e = start[p], end = start[p + 1]; e < end; e++) {
      const k = kind[e];
      const spare = have[k] - low[e];
      if (spare < 0) {
        if (knowledge.live[k] < -spare) {
          possible = false;
          break;
        }
        missingLow -= spare;
        extra += spare === -1 ? ONE_LOW - 1 : MORE_LOW * -spare + spare;
        if (live[k] + spare === 0 && level.watches) extra += LAST_COPY;
      }
      const gap = high[e] - (spare > 0 ? spare : 0);
      if (gap > 0) {
        missingHigh += gap;
        gone += Math.max(0, gap - live[k] + (spare < 0 ? -spare : 0));
        open++;
      }
    }
    if (!possible) continue;
    const jokers = Math.min(have[JOKER], missingHigh);
    const away = missingLow + missingHigh - jokers;
    let feel = away;
    if (level.weighsShape) {
      feel += extra - EASY_GROUP * Math.min(open, missingHigh - jokers);
      feel += GONE * Math.max(0, gone - jokers);
    }
    const h = hand[p];
    // A common beginner's error: jokers will do for the pairs too.
    if (persona.jokersInPairs && !level.weighsShape) feel -= 0.7 * Math.min(have[JOKER] - jokers, missingLow);
    const known = best[h];
    if (!known || feel < known.feel) best[h] = { hand: h, id: hands[h].id, away, feel, version: p };
  }
  const lines: Line[] = [];
  for (const line of best) {
    if (!line) continue;
    const { section, value, concealed } = hands[line.hand];
    line.feel -= level.greed * (value / 25) + persona.likes(section);
    if (concealed && level.weighsShape) line.feel += CONCEALED;
    if (!persona.knows(section)) line.feel += level.unfamiliar;
    lines.push(line);
  }
  return lines.sort((a, b) => a.feel - b.feel);
}

// ───────────────────────────── Keeping and changing the plan

/** With this few tiles left in the wall nobody looks for anything new. */
const LATE = 40;

const inPlay = (view: SeatView): boolean => {
  const { type } = view.phase;
  return type === 'turn' || type === 'callWindow' || type === 'draw';
};

/** Brings the memory up to date with the rack. Changes the lead only on the own turn, and for a reason. */
function updatePlan(mind: Mind): void {
  const { view, memory } = mind;
  if (memory.stage === 'dogging') return;
  const lines = readLines(mind);
  const byId = new Map(lines.map((l) => [l.id, l]));
  const wasExploring = memory.stage === 'explore';
  const stage: Stage = !inPlay(view) ? 'explore' : view.seats[view.seat].exposures.length > 0 || view.wallCount < LATE ? 'committed' : 'lean';
  memory.stage = stage;
  const lead = memory.lead === null ? undefined : byId.get(memory.lead);

  if (memory.lead === null || (stage === 'explore' && wasExploring) || (wasExploring && memory.turns === 0)) {
    // Still sorting tiles: what came in decides, with a slight preference for what it was thinking of already.
    const feel = (l: Line): number => l.feel - (l.id === memory.lead ? mind.level.attached : memory.backups.includes(l.id) ? 0.2 : 0);
    lines.sort((a, b) => feel(a) - feel(b));
    setLead(memory, lines[0]);
  } else if (!lead) {
    // For those who do not look around it takes a while to sink in.
    if (view.phase.type === 'turn') memory.hopeless++;
    if (memory.hopeless > mind.level.denial || !hasVersion(mind, memory.lead)) change(memory, lines);
  } else if (view.phase.type === 'turn') {
    const best = lines.find((l) => l.id !== lead.id && !memory.dropped.includes(l.id));
    if (best && betterBy(mind, lead, best)) change(memory, lines);
  }
  keepBackups(mind, lines);
}

/** Does any version of the hand still fit the own exposures? */
function hasVersion({ plans }: Mind, id: string): boolean {
  const h = plans.hands.findIndex((x) => x.id === id);
  return plans.hand.includes(h);
}

function betterBy({ level, persona, memory }: Mind, lead: Line, other: Line): boolean {
  const margin = Math.max(0.6, (memory.stalled >= level.patience ? level.stalledMargin : level.margin) + persona.stubborn);
  return other.away < lead.away && lead.feel - other.feel >= margin;
}

function setLead(memory: BotMemory, line: Line | undefined): void {
  if (memory.lead === (line?.id ?? null)) return;
  memory.lead = line?.id ?? null;
  memory.nearest = line?.away ?? 14;
  memory.stalled = 0;
  memory.hopeless = 0;
}

/** Give up the lead for the best of the others. */
function change(memory: BotMemory, lines: readonly Line[]): void {
  const old = memory.lead;
  if (old !== null) memory.dropped.push(old);
  const next = lines.find((l) => !memory.dropped.includes(l.id)) ?? lines[0];
  setLead(memory, next);
  memory.changed = memory.lead !== old;
}

/** Take up a hand on purpose, for example because a call decided it. */
export function turnTo(memory: BotMemory, line: Line): void {
  if (memory.lead === line.id) return;
  if (memory.lead !== null) memory.dropped.push(memory.lead);
  setLead(memory, line);
  memory.backups = memory.backups.filter((id) => id !== line.id);
  memory.changed = true;
}

function keepBackups({ level, memory }: Mind, lines: readonly Line[]): void {
  const { stage } = memory;
  if (stage === 'dogging') return;
  const room = level.hands[stage] - 1;
  memory.backups = lines
    .filter((l) => l.id !== memory.lead && !memory.dropped.includes(l.id))
    .map((l) => ({ id: l.id, feel: l.feel - (memory.backups.includes(l.id) ? 0.3 : 0) }))
    .sort((a, b) => a.feel - b.feel)
    .slice(0, room)
    .map((l) => l.id);
}

/** Notes how the turn went; called when the own discard is chosen. */
export function endTurn({ memory, view }: Mind, away: number, thrown: number, junk: boolean): void {
  if (away < memory.nearest) {
    memory.nearest = away;
    memory.stalled = 0;
  } else memory.stalled++;
  memory.turns++;
  // A tile given up for safety or for want of a better one may still be picked up again.
  memory.thrown = [...memory.thrown, junk ? thrown : -1].slice(-4);
  memory.exposures = view.seats.map((s) => s.exposures.length) as BotMemory['exposures'];
  memory.changed = false;
}

// ───────────────────────────── What a tile is worth to the plan

/** How much a hand it could fall back on counts compared with the lead, while both are far away. */
const BACKUP = 0.6;

export interface Worth {
  evaluator: Evaluator;
  /** Versions of the hands it has in mind. */
  shortlist: Uint32Array;
}

/** Everything the bot wants, or only some hands of it. `extra` = groups it would have shown by then. */
export function weigh(
  mind: Mind, have: Uint8Array, { extra = [], only, ...options }: EvaluatorOptions & { extra?: readonly ExposedShape[]; only?: readonly string[] } = {},
): Worth {
  const { memory, card, view, level, knowledge } = mind;
  const plans = extra.length === 0 ? mind.plans : plansFor(card, [...ownShapes(view), ...extra]);
  const wanted = only ?? (memory.lead === null ? [] : [memory.lead, ...memory.backups]);
  const taste = (id: string): number => (id === memory.lead ? 1 : BACKUP);
  const evaluator = new Evaluator(knowledge, plans, level.sense, taste, { live: mind.live, ...options });
  const mine = Uint8Array.from(plans.hands, (h) => (wanted.includes(h.id) ? 1 : 0));
  const picked: number[] = [];
  const weights: number[] = [];
  let best = 0;
  for (let p = 0; p < plans.count; p++) {
    if (!mine[plans.hand[p]]) continue;
    const w = evaluator.weigh(p, have);
    if (w === 0) continue;
    picked.push(p);
    weights.push(w);
    if (w > best) best = w;
  }
  return { evaluator, shortlist: Uint32Array.from(picked.filter((_, i) => weights[i] >= best * level.faint)) };
}

/** By kind index: the share of the plan's worth that goes with one tile of it. NaN for kinds not held. */
export function lossOfEach({ evaluator, shortlist }: Worth, have: Uint8Array): Float64Array {
  const scores = evaluator.withoutEach(have, shortlist);
  let top = 0;
  for (const s of scores) if (s > top) top = s;
  return scores.map((s) => (Number.isNaN(s) ? NaN : top === 0 ? 0 : Math.max(0, 1 - s / top)));
}

/** Hands this much further away than the best one still come to mind when looking for a use for a tile. */
const NEARBY = 2.5;

/** By kind index: the share of the other hands within reach that could use the tile. */
export function usefulness(mind: Mind): Float64Array {
  const { plans, knowledge } = mind;
  const use = new Float64Array(NATURAL_KINDS);
  const lines = readLines(mind);
  const near = lines.filter((l) => l.feel <= lines[0].feel + NEARBY);
  for (const { version: p } of near) {
    for (let e = plans.start[p]; e < plans.start[p + 1]; e++) {
      const k = plans.kind[e];
      if (knowledge.have[k] > 0 && knowledge.have[k] <= plans.low[e] + plans.high[e]) use[k] += 1 / near.length;
    }
  }
  return use;
}
