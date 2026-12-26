/**
 * What the coach remembers between positions: hints that compare then and now, "first time only" hints, and not
 * nagging. One CoachMemory per player and game; asking twice about the same position gives the same answer.
 */
import { analyzeHand } from '../../../card';
import type { HandVariant } from '../../../card';
import { copiesOf, countKinds, isJoker, kindIndex, kindName, kindOf, seatsAfter } from '../../../core';
import type { TileId, TileKind } from '../../../core';
import type { SeatView } from '../../../engine';
import type { TableSnapshot } from '../../../session';
import { a, adviseFrom, list, nameOfPlan, nameOfWin, needsText, riskReason, standing, tilesHeld } from './advice';
import type { Advice, Hint, NameOf } from './advice';
import { handById, read, spareTiles } from './read';
import type { Reading } from './read';

/** Tiles the player has lifted, if the table reports them. */
export interface Selection {
  tiles: readonly TileId[];
  blind: number;
}

interface Before {
  /** Closest hand and how far away it was. */
  handId: string | null;
  name: string;
  away: number;
  variant: HandVariant | null;
  /** Hint ids already used up this game, with their subject where it matters. */
  said: Set<string>;
  exposures: number[];
  dead: boolean[];
  charleston: boolean;
}

export class CoachMemory {
  private before: Before | null = null;
  private last: { snapshot: TableSnapshot; reading: Reading; advice: Advice } | null = null;
  private lastPosition = '';
  private lastNews: Hint | null = null;
  /** How far away the player was when that news came up. */
  private newsAway = 14;
  private game = 0;
  private seen = 0;

  /** The one thing to say now. Call it for every snapshot in which the player's rack is showing. */
  advise(snapshot: TableSnapshot, selection?: Selection): Advice {
    const base = this.position(snapshot);
    // Never warn against the coach's own suggestion: "Why?" already names the risk.
    const warning = selection && this.last && !follows(selection.tiles, base.tiles) ? selectionHint(this.last.reading, selection, nameOf(snapshot)) : null;
    return warning ? { ...base, hint: warning } : base;
  }

  private position(snapshot: TableSnapshot): Advice {
    if (this.last?.snapshot === snapshot) return this.last.advice;
    const view = snapshot.view!;
    if (snapshot.gameNumber !== this.game || view.eventCount < this.seen) {
      this.before = null;
      this.last = null;
      this.lastPosition = '';
      this.lastNews = null;
    }
    this.game = snapshot.gameNumber;
    this.seen = view.eventCount;

    // Much of what makes a new snapshot (a timer, someone else voting) changes nothing for the coach.
    const key = positionKey(view);
    if (this.last && key === this.lastPosition) {
      this.last = { ...this.last, snapshot };
      return this.last.advice;
    }
    this.lastPosition = key;
    const name = nameOf(snapshot);
    const reading = read(view, snapshot.card);
    const advice = this.withNews(reading, adviseFrom(reading, name), name, snapshot);
    this.last = { snapshot, reading, advice };
    return advice;
  }

  /** News outranks the routine line, except when the player has to act: then only the most urgent news does. */
  private withNews(r: Reading, advice: Advice, name: NameOf, snapshot: TableSnapshot): Advice {
    const { view, card } = r;
    const was = this.before;
    const said = was?.said ?? new Set<string>();
    const top = r.targets[0];
    const now: Before = {
      handId: top?.handId ?? null,
      name: top ? nameOfPlan(card, top) : '',
      away: top?.distance ?? 14,
      variant: top?.variant ?? null,
      said,
      exposures: view.seats.map((s) => s.exposures.length),
      dead: view.seats.map((s) => s.dead !== null),
      charleston: isCharleston(view),
    };
    this.before = now;

    const ending = endHint(view, card, name, snapshot);
    if (ending) return { ...advice, hint: ending, tiles: [] };

    const once = (id: string, make: () => Hint): Hint | null => {
      if (said.has(id)) return null;
      said.add(id);
      return make();
    };
    if (now.dead[view.seat]) {
      const reason = view.seats[view.seat].dead!.reason;
      return { ...advice, targets: [], tiles: [], hint: { id: 'E2', tone: 'warn', text: `Your hand is dead: ${DEATHS[reason]}. You’re out until the next game, but it’s a great lesson.`, why: 'A dead hand no longer draws or calls. If someone wins, you still pay like everyone else.' } };
    }
    if (URGENT.has(advice.hint.id)) return advice;

    const news = this.news(r, was, now, once, name);
    const waiting = advice.action === null || advice.action.type === 'draw';
    if (news && (waiting || INTERRUPTS.has(news.id))) {
      this.lastNews = news;
      this.newsAway = now.away;
      return { ...advice, hint: news };
    }
    // Keep news for while the others play, unless you are waiting for one tile: that matters more.
    const stale = this.lastNews && COUNTS_AWAY.has(this.lastNews.id) && now.away !== this.newsAway;
    if (waiting && this.lastNews && !stale && advice.hint.id !== 'H4') return { ...advice, hint: this.lastNews };
    this.lastNews = news;
    this.newsAway = now.away;
    return advice;
  }

  private news(r: Reading, was: Before | null, now: Before, once: (id: string, make: () => Hint) => Hint | null, name: NameOf): Hint | null {
    const { view } = r;
    const top = r.targets[0];
    if (was && top) {
      if (was.handId && was.handId !== now.handId && was.exposures[view.seat] === now.exposures[view.seat]) {
        const hand = handById(r.card, was.handId);
        if (hand && !analyzeHand(hand, r.tiles, r.exposures, r.dead).possible) {
          const gone = lostTile(r, was.variant);
          return {
            id: 'H6', tone: 'warn',
            text: `${was.name} can’t be finished now${gone ? `: ${kindName(gone)} is gone` : ''}. Try ${now.name}.`,
            why: `Too many tiles it needs are already on the table. For ${now.name} you still need ${needsText(top)}.`,
          };
        }
      }
      if (was.handId !== now.handId && was.away - now.away >= 2 && !was.charleston) {
        return { id: 'H5', tone: 'good', text: `Consider switching to ${now.name}: only ${now.away} away.`, why: `You still need ${needsText(top)}.` };
      }
      if (was.charleston && !now.charleston) {
        return { id: 'CH10', tone: 'tip', text: `You’re closest to ${now.name}: ${now.away} away.`, why: `You still need ${needsText(top)}.` };
      }
    }
    if (was) {
      const other = seatsAfter(view.seat);
      const died = other.find((s) => now.dead[s] && !was.dead[s]);
      if (died !== undefined) {
        return { id: 'E3', tone: 'good', text: `${name(died)}’s hand is dead. One less to worry about.`, why: view.seats[died].dead!.reason === 'false-mahjong' ? 'They called Mahjong without a winning hand. They still pay the winner.' : 'Their exposed groups fit no hand that can still be made. They still pay the winner.' };
      }
      const close = other.find((s) => now.exposures[s] >= 2 && was.exposures[s] < 2 && !now.dead[s]);
      if (close !== undefined) {
        return { id: 'D7', tone: 'warn', text: `${name(close)} is getting close. Discard tiles you’ve already seen.`, why: 'Two exposed groups show most of a plan. Tiles that were discarded before are the safest.' };
      }
    }
    if (view.seats[view.seat].exposures.some((e) => e.tiles.some(isJoker))) {
      const heads = once('J4', () => ({ id: 'J4', tone: 'tip', text: 'Heads up: others can swap for the Joker in your group.', why: 'Anyone holding the real tile can take that Joker on their turn. Your group stays complete.' }));
      if (heads) return heads;
    }
    if (view.wallCount <= 16 && !now.charleston) {
      const late = once('E1', () => ({ id: 'E1', tone: 'warn', text: 'The wall is almost empty. Think safety.', why: 'If you are not close, discard what was discarded before. A wall game costs you nothing.' }));
      if (late) return late;
    }
    if (top?.concealed && top.distance <= 4 && !now.charleston) {
      const quiet = once('H7', () => ({ id: 'H7', tone: 'tip', text: `${now.name} is concealed: don’t call unless it wins.`, why: 'The C on the card means no exposed groups. You may still call the one tile that completes your hand.' }));
      if (quiet) return quiet;
    }
    if (was && top && was.handId === now.handId && now.away < was.away && now.away > 1 && !now.charleston && tilesHeld(r) === 14) {
      return { id: 'H2', tone: 'good', text: `Nice! Now ${now.away} away from ${now.name}.`, why: `You still need ${needsText(top)}.` };
    }
    if (top?.concealed && r.tiles.some((k) => k === 'J') && r.targets.every((t) => t.jokersUsed === 0) && !now.charleston) {
      return once('J3', () => ({ id: 'J3', tone: 'tip', text: `Your Joker has no home in ${now.name}. It needs a group of 3 or more.`, why: 'Look for a hand with bigger groups, or keep the Joker in case you switch.' }));
    }
    return null;
  }
}

const URGENT = new Set(['K1', 'K2', 'K4', 'K6', 'J1', 'J2']);
/** News worth showing in place of a discard or call suggestion. */
const INTERRUPTS = new Set(['H6']);
/** Lifted tiles are (part of) what was suggested. Kinds and numbers count, not which copy. */
function follows(lifted: readonly TileId[], suggested: readonly TileId[]): boolean {
  const left = suggested.map(kindOf);
  return lifted.every((t) => {
    const at = left.indexOf(kindOf(t));
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  });
}

/** News that says how far away you are: wrong as soon as that changes. */
const COUNTS_AWAY = new Set(['H2', 'H5']);
const DEATHS = {
  exposures: 'your exposed groups fit no hand on the card',
  unavailable: 'the tiles you still need are all gone',
  'false-mahjong': 'that wasn’t Mahjong',
} as const;

const nameOf = (snapshot: TableSnapshot): NameOf => (seat) => snapshot.players[snapshot.playerAtSeat[seat]].name;
const isCharleston = (view: SeatView): boolean => ['charleston', 'charlestonVote', 'courtesy'].includes(view.phase.type);

/** Everything the advice depends on. */
const positionKey = (view: SeatView): string =>
  JSON.stringify([
    view.phase.type, view.rack, view.legal.map((l) => l.type),
    view.seats.map((s) => [s.exposures.map((e) => e.tiles), s.dead !== null]),
    view.discards.length, view.wallCount, view.phase.type === 'charleston' ? [view.phase.round, view.phase.direction] : 0,
  ]);

/** The single or pair in the old plan that can no longer be built. */
function lostTile(r: Reading, plan: HandVariant | null): TileKind | null {
  const dead = countKinds(r.dead);
  return plan?.groups.find((g) => g.size < 3 && copiesOf(g.kind) - dead[kindIndex(g.kind)] < g.size)?.kind ?? null;
}

// ───────────────────────────── The end

function endHint(view: SeatView, card: TableSnapshot['card'], name: NameOf, snapshot: TableSnapshot): Hint | null {
  if (view.phase.type !== 'gameOver') return null;
  const { result } = view.phase;
  if (result.type === 'wall') {
    return { id: 'E7', tone: 'tip', text: 'Wall game: no one pays. Shuffle up!', why: 'Nobody finished a hand before the tiles ran out. It happens a lot.' };
  }
  const line = nameOfWin(card, result.match);
  if (result.winner === view.seat) {
    return { id: 'E5', tone: 'good', text: `Mahjong! ${line}: you earned ${result.score.deltas[view.seat]} points.`, why: result.score.jokerless ? 'No Jokers, so every payment was doubled.' : 'The card value, doubled for whoever discarded the tile, or for everyone if you drew it yourself.' };
  }
  const winner = snapshot.players[snapshot.playerAtSeat[result.winner]].name;
  if (result.discarder === view.seat && result.winningTile !== null) {
    return { id: 'E6', tone: 'tip', text: `That happens to everyone. ${winner} needed ${a(kindOf(result.winningTile))} for ${line}.`, why: 'Late in the game, look at the exposed groups before you discard.' };
  }
  return { id: 'E8', tone: 'tip', text: `${name(result.winner)} won with ${line}. Next one’s yours!`, why: `You pay ${-result.score.deltas[view.seat]} points.` };
}

// ───────────────────────────── Warnings about lifted tiles

/** Is there something the player should know before sending these tiles? Null = nothing to add. */
export function selectionHint(r: Reading, selection: Selection, name: NameOf): Hint | null {
  const { view } = r;
  const chosen = selection.tiles.filter((t) => view.rack.includes(t));
  if (chosen.length === 0) return null;
  const chosenKinds = chosen.map(kindOf);
  const top = r.targets[0];
  const topName = top ? nameOfPlan(r.card, top) : '';
  const types = view.legal.map((l) => l.type);

  if (types.includes('pass') || types.includes('courtesy')) {
    if (chosenKinds.includes('J')) return { id: 'CH5', tone: 'warn', text: 'Jokers can’t be passed. Lucky you, keep it!', why: 'Not in any pass. Everything else may go.' };
    const spare = spareTiles(r, chosen);
    const missed = chosen.find((t) => !spare.includes(t) && top?.keep.includes(kindOf(t)) && r.need(kindOf(t)) >= 1);
    if (missed !== undefined && kindOf(missed) === 'F') return { id: 'CH4', tone: 'tip', text: `${topName} uses Flowers. Maybe keep it.`, why: standing(r).text };
    if (missed !== undefined) return { id: 'CH2', tone: 'warn', text: `Careful, ${a(kindOf(missed))} helps ${topName}.`, why: standing(r).text };
    const pair = chosenKinds.find((k, i) => chosenKinds.indexOf(k) !== i);
    if (pair) return { id: 'CH3', tone: 'tip', text: 'That’s a pair. Pairs are hard to rebuild. Sure?', why: 'A pair can’t use Jokers and can’t be called, except to win.' };
    return null;
  }
  if (!types.includes('discard') || chosen.length !== 1) return null;
  const kind = chosenKinds[0];
  if (kind === 'J') return { id: 'D5', tone: 'warn', text: 'That’s a Joker! Discarding it loses its magic for good.', why: 'Nobody can call a discarded Joker, but you can’t get it back either.' };
  const risk = r.risk(kind);
  if (risk === 'high') {
    const threat = r.threats.find((t) => t.wants.has(kind))!;
    const shown = list(view.seats[threat.seat].exposures.map((e) => `${kindName(e.kind)}s`));
    return { id: 'D2', tone: 'warn', text: `That discard is risky: ${name(threat.seat)} may need ${a(kind)} (their ${shown} suggest it).`, why: 'Exposed groups give away which hands a player can still be making.' };
  }
  if (risk === 'medium' && view.wallCount <= 40) return { id: 'D3', tone: 'tip', text: `There’s some risk in discarding the ${kindName(kind)}.`, why: riskReason(r, kind, name) };
  if (top && r.need(kind) >= 1) return { id: 'D4', tone: 'tip', text: `${kindName(kind)} helps ${topName}. Sure you want to discard it?`, why: standing(r).text };
  return null;
}

// ───────────────────────────── One memory per player

const memories = new Map<number, CoachMemory>();
/** The coach panel comes and goes with the private screen; the memory stays. */
export function memoryFor(viewer: number): CoachMemory {
  let memory = memories.get(viewer);
  if (!memory) memories.set(viewer, (memory = new CoachMemory()));
  return memory;
}
