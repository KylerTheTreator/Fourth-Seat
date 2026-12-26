/** Reading a position the way the coach does (docs/TUTORIAL_SCRIPT.md, section D). Uses only what the player can see. */
import { analyzeCard, analyzeHand, expandHand, handsMatchingExposures } from '../../../card';
import type { Card, CardHand, ConcreteGroup, ExposedGroup, HandAnalysis, HandGroup } from '../../../card';
import { ALL_KINDS, countKinds, isJoker, kindIndex, kindOf, seatsAfter } from '../../../core';
import type { Seat, TileId, TileKind, TileNumber, Wind } from '../../../core';
import type { Exposure, SeatView } from '../../../engine';

export type Risk = 'safe' | 'low' | 'medium' | 'high';
const RISK_ORDER: Record<Risk, number> = { safe: 0, low: 1, medium: 2, high: 3 };
const WEIGHTS = [1, 0.6, 0.4];
/** Below this many wall tiles a single exposure is already worth fearing. */
const LATE = 40;
const VERY_LATE = 30;

export const asGroup = (e: Pick<Exposure, 'kind' | 'tiles'>): ExposedGroup => ({
  kind: e.kind,
  size: e.tiles.length as ExposedGroup['size'],
  jokers: e.tiles.filter(isJoker).length,
});

export interface Threat {
  seat: Seat;
  exposures: number;
  /** Kinds some card hand that fits this player's exposures still uses in its hidden part. */
  wants: ReadonlySet<TileKind>;
}

/** Everything the hints need about one position. */
export interface Reading {
  view: SeatView;
  card: Card;
  tiles: TileKind[];
  exposures: ExposedGroup[];
  dead: TileKind[];
  /** Up to three closest hands that can still be made. */
  targets: HandAnalysis[];
  /** How much the best hands lose without this kind, when `gone` copies of it have left already. 0 = spare. */
  need: (kind: TileKind, gone?: number) => number;
  risk: (kind: TileKind) => Risk;
  threats: Threat[];
}

export const handById = (card: Card, id: string): CardHand | undefined => card.hands.find((h) => h.id === id);

/**
 * The version of a hand that was worked out for these tiles: 'any' numbers and winds become the ones in the groups, so
 * nobody who collects 5 to 8 is told to go for 1 to 4. `groups` is in card order.
 */
export const planOf = (hand: CardHand, groups: readonly ConcreteGroup[]): CardHand => ({
  ...hand,
  groups: hand.groups.map((g, i): HandGroup => {
    const { kind } = groups[i];
    if (g.tile.t === 'number') return { ...g, tile: { ...g.tile, n: Number(kind[0]) as TileNumber } };
    return g.tile.t === 'wind' ? { ...g, tile: { t: 'wind', wind: kind as Wind } } : g;
  }),
});

/** Discards on the table and the real tiles in other players' groups. A discard that can be claimed is not dead. */
function deadTiles(view: SeatView): TileKind[] {
  const { phase } = view;
  const live = phase.type === 'callWindow' ? phase.tile : null;
  const out: TileKind[] = [];
  for (const d of view.discards) if (d.claimedBy === null && d.swappedForBlank === null && d.tile !== live) out.push(kindOf(d.tile));
  for (const s of seatsAfter(view.seat)) {
    for (const e of view.seats[s].exposures) for (const t of e.tiles) if (!isJoker(t)) out.push(kindOf(t));
  }
  return out;
}

export function read(view: SeatView, card: Card): Reading {
  const tiles = view.rack.map(kindOf);
  const exposures = view.seats[view.seat].exposures.map(asGroup);
  const gone = deadTiles(view);
  // With blanks in play a discard can be fetched back, so it is not lost (R10.3).
  const dead = view.rules.blanks > 0 ? deadTiles({ ...view, discards: [] }) : gone;
  const targets = analyzeCard(card, tiles, exposures, dead, { limit: 3, possibleOnly: true });

  const scores = new Map<string, number>();
  const need = (kind: TileKind, gone = 0): number => {
    if (kind === 'J') return Infinity;
    const key = `${kind}${gone}`;
    let score = scores.get(key);
    if (score === undefined) {
      const rest = without(tiles, kind, gone + 1);
      score = 0;
      targets.forEach((t, i) => {
        // Tiles the analyzer lists as spare cannot matter; for the others see whether the hand really gets further away.
        if (t.keep.includes(kind) && distanceTo(card, t.handId, rest, exposures, dead) > t.distance) score! += WEIGHTS[i];
      });
      scores.set(key, score);
    }
    return score;
  };

  const threats = readThreats(view, card);
  const seen = countKinds([...tiles, ...exposures.flatMap((e) => Array<TileKind>(e.size - e.jokers).fill(e.kind)), ...gone]);
  const discarded = new Set(view.discards.map((d) => kindOf(d.tile)));
  const risk = (kind: TileKind): Risk => {
    if (kind === 'J' || kind === 'X') return 'safe'; // cannot be claimed
    const copies = kind === 'F' ? 8 : 4;
    if (seen[kindIndex(kind)] >= copies && threats.length === 0) return 'safe';
    const wanting = threats.filter((t) => t.wants.has(kind));
    if (wanting.some((t) => t.exposures >= 2 || view.wallCount <= LATE)) return 'high';
    if (wanting.length > 0 || (view.wallCount <= VERY_LATE && !discarded.has(kind))) return 'medium';
    return discarded.has(kind) ? 'safe' : 'low';
  };

  return { view, card, tiles, exposures, dead, targets, need, risk, threats };
}

function without(tiles: readonly TileKind[], kind: TileKind, copies: number): TileKind[] {
  let left = copies;
  return tiles.filter((t) => t !== kind || left-- <= 0);
}

function distanceTo(card: Card, handId: string, tiles: TileKind[], exposures: ExposedGroup[], dead: TileKind[]): number {
  const hand = handById(card, handId);
  return hand ? analyzeHand(hand, tiles, exposures, dead).distance : 14;
}

/** Smallest distance after a change to rack or exposures. */
export const bestDistance = (card: Card, tiles: TileKind[], exposures: ExposedGroup[], dead: TileKind[]): number =>
  analyzeCard(card, tiles, exposures, dead, { limit: 1, possibleOnly: true })[0]?.distance ?? 14;

// ───────────────────────────── Opponents

/** What a set of exposures may still need. Exposures change rarely, so remember the answers. */
const wantsCache = new WeakMap<Card, Map<string, ReadonlySet<TileKind>>>();

function wantsOf(card: Card, exposures: readonly ExposedGroup[]): ReadonlySet<TileKind> {
  const key = exposures.map((e) => e.kind + e.size).sort().join(' ');
  let known = wantsCache.get(card);
  if (!known) wantsCache.set(card, (known = new Map()));
  let wants = known.get(key);
  if (!wants) known.set(key, (wants = findWants(card, exposures)));
  return wants;
}

function findWants(card: Card, exposures: readonly ExposedGroup[]): Set<TileKind> {
  const wants = new Set<TileKind>();
  const fitting = new Set(handsMatchingExposures(card, exposures));
  for (const hand of card.hands) {
    if (!fitting.has(hand.id)) continue;
    for (const { groups } of expandHand(hand)) {
      const left = [...groups];
      const fits = exposures.every((e) => {
        const at = left.findIndex((g) => g.kind === e.kind && g.size === e.size);
        if (at >= 0) left.splice(at, 1);
        return at >= 0;
      });
      if (fits) for (const g of left) wants.add(g.kind);
    }
    if (wants.size === ALL_KINDS.length - 2) break; // everything but jokers and blanks
  }
  return wants;
}

const readThreats = (view: SeatView, card: Card): Threat[] =>
  seatsAfter(view.seat)
    .filter((s) => view.seats[s].exposures.length > 0 && !view.seats[s].dead)
    .map((seat) => ({
      seat,
      exposures: view.seats[seat].exposures.length,
      wants: wantsOf(card, view.seats[seat].exposures.map(asGroup)),
    }));

// ───────────────────────────── Choosing tiles

/** Rack tiles from least to most useful, as if they left in that order. Jokers always come last. */
export function leastUseful(r: Reading, allowed: readonly TileId[], safetyFirst = false): TileId[] {
  const copies = countKinds(r.tiles);
  const taken = new Map<TileKind, number>();
  const rated = [...allowed].sort((x, y) => x - y).map((t) => {
    const kind = kindOf(t);
    const gone = taken.get(kind) ?? 0;
    taken.set(kind, gone + 1);
    // Half a point for breaking up a pair or more; flowers fit many hands, so among equals they go last.
    const keep = r.need(kind, gone) + (copies[kindIndex(kind)] - gone >= 2 ? 0.5 : 0);
    const risk = RISK_ORDER[r.risk(kind)];
    return { t, rate: [isJoker(t) ? 1 : 0, ...(safetyFirst ? [risk, keep] : [keep, risk]), kind === 'F' ? 1 : 0, t] };
  });
  const byRate = (x: number[], y: number[]): number => {
    const i = x.findIndex((v, k) => v !== y[k]);
    return i < 0 ? 0 : x[i] < y[i] ? -1 : 1;
  };
  return rated.sort((x, y) => byRate(x.rate, y.rate)).map((x) => x.t);
}

/** Tiles none of the best hands would miss, even if all of them went. */
export function spareTiles(r: Reading, allowed: readonly TileId[]): TileId[] {
  const taken = new Map<TileKind, number>();
  return leastUseful(r, allowed).filter((t) => {
    const kind = kindOf(t);
    const gone = taken.get(kind) ?? 0;
    if (r.need(kind, gone) > 0) return false;
    taken.set(kind, gone + 1);
    return true;
  });
}
