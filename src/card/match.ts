/** Matching and analysis: count-vector maths over the compiled variants of each hand. */
import { ALL_KINDS, KIND_COUNT, kindIndex } from '../core';
import type { TileKind } from '../core';
import { COPIES, JOKER, compileHand, toVariant, variantKinds } from './compile';
import type { CompiledHand } from './compile';
import type { AnalyzeOptions, Card, CardHand, ExposedGroup, GroupAssignment, HandAnalysis, TileNeed, WinMatch } from './types';

/** A player's position, prepared once and shared by every hand of the card. */
interface Situation {
  tiles: readonly TileKind[];
  /** Concealed tiles by kind index. */
  have: Uint8Array;
  jokers: number;
  exposures: readonly ExposedGroup[];
  /** Exposures as kind * 8 + size. */
  exposedKeys: number[];
  /** Tiles in exposures, in total and per kind (jokers counted as the kind they stand for). */
  exposedTotal: number;
  exposed: Uint8Array;
  /** Copies not dead and not locked in own exposures: in hand or still to come. */
  free: Int8Array;
  /** Jokers that are not dead (jokers in exposures can come back by exchange, R10.3). */
  freeJokers: number;
  /** Copies you cannot see at all. */
  live: Int8Array;
}

function situation(
  tiles: readonly TileKind[],
  exposures: readonly ExposedGroup[],
  dead: readonly TileKind[],
): Situation {
  const have = new Uint8Array(KIND_COUNT);
  const exposed = new Uint8Array(KIND_COUNT);
  const free = Int8Array.from(COPIES);
  const live = Int8Array.from(COPIES);
  const exposedKeys: number[] = [];
  let exposedTotal = 0;
  for (const t of tiles) {
    const k = kindIndex(t);
    have[k]++;
    live[k]--;
  }
  for (const t of dead) {
    const k = kindIndex(t);
    free[k]--;
    live[k]--;
  }
  const freeJokers = free[JOKER];
  for (const e of exposures) {
    const k = kindIndex(e.kind);
    exposedKeys.push(k * 8 + e.size);
    exposedTotal += e.size;
    exposed[k] += e.size;
    free[k] -= e.size - e.jokers;
    live[k] -= e.size - e.jokers;
    live[JOKER] -= e.jokers;
  }
  for (let k = 0; k < KIND_COUNT; k++) if (live[k] < 0) live[k] = 0;
  return { tiles, have, jokers: have[JOKER], exposures, exposedKeys, exposedTotal, exposed, free, freeJokers, live };
}

/** Group index for each exposure (same kind, same size, each group used once), or null if they do not fit. R8.4 */
function placeExposures(c: CompiledHand, v: number, s: Situation): number[] | null {
  const placed: number[] = [];
  const base = v * c.groupCount;
  outer: for (const key of s.exposedKeys) {
    for (let g = 0; g < c.groupCount; g++) {
      if (c.groupKinds[base + g] * 8 + c.sizes[g] === key && !placed.includes(g)) {
        placed.push(g);
        continue outer;
      }
    }
    return null;
  }
  return placed;
}

const TILES_IN_HAND = 14;
const IMPOSSIBLE = -1;

/** Can this variant still be finished with the tiles that are not dead? (R10.3, looking at unexposed groups only.) */
function canFinish(c: CompiledHand, v: number, s: Situation): boolean {
  let short = 0;
  for (let e = c.start[v], end = c.start[v + 1]; e < end; e++) {
    const k = c.kind[e];
    const spare = s.free[k] - c.low[e];
    if (spare < 0 && c.low[e] > 0) return false;
    const high = c.high[e] - s.exposed[k];
    if (high > spare) short += high - Math.max(0, spare);
  }
  return short <= s.freeJokers;
}

/** Distance of a variant whose exposures fit, ignoring dead tiles. Naturals go to singles and pairs first. */
function distanceOf(c: CompiledHand, v: number, s: Situation): number {
  let low = 0;
  let high = 0;
  for (let e = c.start[v], end = c.start[v + 1]; e < end; e++) {
    const k = c.kind[e];
    const h = s.have[k];
    if (h === 0) continue;
    const l = c.low[e];
    if (h <= l) low += h;
    else {
      const wanted = c.high[e] - s.exposed[k];
      low += l;
      high += h - l < wanted ? h - l : wanted;
    }
  }
  const room = c.highTotal - s.exposedTotal - high;
  return TILES_IN_HAND - s.exposedTotal - low - high - (s.jokers < room ? s.jokers : room);
}

/** Unseen copies that would bring the variant one tile closer (jokers included when they would help). */
function liveHelp(c: CompiledHand, v: number, s: Situation): number {
  let lowLive = 0;
  let highLive = 0;
  let highMissing = 0;
  for (let e = c.start[v], end = c.start[v + 1]; e < end; e++) {
    const k = c.kind[e];
    const h = s.have[k];
    const l = c.low[e];
    if (h < l) lowLive += s.live[k];
    const missing = c.high[e] - s.exposed[k] - Math.max(0, h - l);
    if (missing > 0) {
      highMissing += missing;
      if (h >= l) highLive += s.live[k];
    }
  }
  return highMissing > s.jokers ? lowLive + highLive + s.live[JOKER] : lowLive;
}

const scan = { variant: IMPOSSIBLE, distance: TILES_IN_HAND, live: 0, exposuresFit: false };

/** Best variant of a hand: smallest distance, then most live tiles. Result in `scan` (reused to avoid garbage). */
function scanHand(c: CompiledHand, s: Situation): void {
  scan.variant = IMPOSSIBLE;
  scan.distance = TILES_IN_HAND + 1;
  scan.live = -1;
  scan.exposuresFit = false;
  const exposed = s.exposedKeys.length > 0;
  for (let v = 0; v < c.variantCount; v++) {
    if (exposed) {
      if (!placeExposures(c, v, s)) continue;
      scan.exposuresFit = true;
    }
    const d = distanceOf(c, v, s);
    if (d > scan.distance || !canFinish(c, v, s)) continue;
    const live = liveHelp(c, v, s);
    if (d < scan.distance || live > scan.live) {
      scan.variant = v;
      scan.distance = d;
      scan.live = live;
    }
  }
  if (!exposed) scan.exposuresFit = c.variantCount > 0;
}

interface Ranked {
  hand: CardHand;
  compiled: CompiledHand;
  variant: number;
  distance: number;
  live: number;
  blockedBy?: HandAnalysis['blockedBy'];
}

function rank(hand: CardHand, s: Situation): Ranked {
  const compiled = compileHand(hand);
  if (hand.concealed && s.exposures.length > 0) {
    return { hand, compiled, variant: IMPOSSIBLE, distance: TILES_IN_HAND, live: 0, blockedBy: 'concealed' };
  }
  scanHand(compiled, s);
  if (scan.variant === IMPOSSIBLE) {
    const blockedBy = scan.exposuresFit || s.exposures.length === 0 ? 'tiles' : 'exposures';
    return { hand, compiled, variant: IMPOSSIBLE, distance: TILES_IN_HAND, live: 0, blockedBy };
  }
  return { hand, compiled, variant: scan.variant, distance: scan.distance, live: scan.live };
}

function details(r: Ranked, s: Situation): HandAnalysis {
  const { hand, compiled: c, variant: v } = r;
  const base = { handId: hand.id, section: hand.section, value: hand.value, concealed: hand.concealed };
  if (v === IMPOSSIBLE) {
    return {
      ...base, possible: false, distance: TILES_IN_HAND, blockedBy: r.blockedBy,
      variant: null, needed: [], improves: [], keep: [], spare: [...s.tiles], jokersUsed: 0,
    };
  }
  const use = new Uint8Array(KIND_COUNT);
  const needed: TileNeed[] = [];
  const improves: TileKind[] = [];
  /** Kinds with gaps in groups of 3+, before placing jokers. */
  const gaps: { k: number; missing: number }[] = [];
  let missingHigh = 0;
  for (let e = c.start[v]; e < c.start[v + 1]; e++) {
    const k = c.kind[e];
    const h = s.have[k];
    const low = Math.min(h, c.low[e]);
    const wanted = c.high[e] - s.exposed[k];
    const high = Math.min(h - low, wanted);
    use[k] = low + high;
    if (low < c.low[e]) {
      needed.push({ kind: ALL_KINDS[k], count: c.low[e] - low, jokerOk: false, live: s.live[k] });
      improves.push(ALL_KINDS[k]);
    }
    if (high < wanted) {
      gaps.push({ k, missing: wanted - high });
      missingHigh += wanted - high;
    }
  }
  // Put the jokers where naturals are hardest to get: first the copies that no longer exist, then the scarcest kinds.
  let jokers = Math.min(s.jokers, missingHigh);
  use[JOKER] = jokers;
  if (missingHigh > jokers) {
    for (const { k } of gaps) if (!improves.includes(ALL_KINDS[k])) improves.push(ALL_KINDS[k]);
    improves.push('J');
  }
  for (const gap of gaps) {
    const n = Math.min(jokers, Math.max(0, gap.missing - s.live[gap.k]));
    gap.missing -= n;
    jokers -= n;
  }
  for (const gap of [...gaps].sort((a, b) => s.live[a.k] - s.live[b.k])) {
    const n = Math.min(jokers, gap.missing);
    gap.missing -= n;
    jokers -= n;
  }
  for (const { k, missing } of gaps) {
    if (missing > 0) needed.push({ kind: ALL_KINDS[k], count: missing, jokerOk: true, live: s.live[k] });
  }
  const jokersUsed = use[JOKER];
  const keep: TileKind[] = [];
  const spare: TileKind[] = [];
  for (const t of s.tiles) {
    const k = kindIndex(t);
    if (use[k] > 0) {
      use[k]--;
      keep.push(t);
    } else spare.push(t);
  }
  return {
    ...base, possible: true, distance: r.distance, variant: toVariant(hand, c, v),
    needed, improves, keep, spare, jokersUsed,
  };
}

/** See index.ts. */
export function analyzeHand(
  hand: CardHand,
  tiles: readonly TileKind[],
  exposures: readonly ExposedGroup[],
  knownDeadTiles: readonly TileKind[] = [],
): HandAnalysis {
  const s = situation(tiles, exposures, knownDeadTiles);
  return details(rank(hand, s), s);
}

/** See index.ts. */
export function analyzeCard(
  card: Card,
  tiles: readonly TileKind[],
  exposures: readonly ExposedGroup[],
  knownDeadTiles: readonly TileKind[] = [],
  options: AnalyzeOptions = {},
): HandAnalysis[] {
  const s = situation(tiles, exposures, knownDeadTiles);
  let ranked = card.hands.map((hand) => rank(hand, s));
  if (options.possibleOnly) ranked = ranked.filter((r) => r.variant !== IMPOSSIBLE);
  // Impossible hands have distance 14, but so may a hopeless possible one: compare `possible` first.
  ranked.sort(
    (a, b) =>
      Number(b.variant !== IMPOSSIBLE) - Number(a.variant !== IMPOSSIBLE) ||
      a.distance - b.distance ||
      b.live - a.live ||
      b.hand.value - a.hand.value,
  );
  if (options.limit !== undefined) ranked.length = Math.min(ranked.length, Math.max(0, options.limit));
  return ranked.map((r) => details(r, s));
}

const isWellFormed = (e: ExposedGroup): boolean =>
  kindIndex(e.kind) < JOKER && e.size >= 3 && e.size <= 6 && e.jokers >= 0 && e.jokers <= e.size;

/** See index.ts. */
export function findWinningHands(
  card: Card,
  concealed: readonly TileKind[],
  exposures: readonly ExposedGroup[],
): WinMatch[] {
  const s = situation(concealed, exposures, []);
  if (concealed.length + s.exposedTotal !== TILES_IN_HAND || !exposures.every(isWellFormed)) return [];
  const wins: WinMatch[] = [];
  for (const hand of card.hands) {
    if (hand.concealed && exposures.length > 0) continue;
    const c = compileHand(hand);
    if (c.total !== TILES_IN_HAND) continue;
    for (let v = 0; v < c.variantCount; v++) {
      const placed = placeExposures(c, v, s);
      if (!placed || distanceOf(c, v, s) !== 0) continue;
      wins.push(winMatch(hand, c, v, placed, s));
      break; // other variants would use the same 14 tiles for the same score
    }
  }
  return wins.sort((a, b) => b.value - a.value || Number(a.singlesAndPairs) - Number(b.singlesAndPairs));
}

function winMatch(hand: CardHand, c: CompiledHand, v: number, placed: readonly number[], s: Situation): WinMatch {
  const left = Uint8Array.from(s.have);
  const groups: GroupAssignment[] = variantKinds(c, v).map((k, g) => {
    const exposure = placed.indexOf(g);
    return {
      groupIndex: g,
      kind: ALL_KINDS[k],
      size: hand.groups[g].size,
      jokers: exposure < 0 ? 0 : s.exposures[exposure].jokers,
      exposed: exposure >= 0,
    };
  });
  // Singles and pairs take their naturals first; whatever a group of 3+ lacks is a joker.
  for (const g of groups) if (g.size < 3) left[kindIndex(g.kind)] -= g.size;
  for (const g of groups) {
    if (g.size < 3 || g.exposed) continue;
    const k = kindIndex(g.kind);
    const naturals = Math.min(left[k], g.size);
    left[k] -= naturals;
    g.jokers = g.size - naturals;
  }
  return {
    handId: hand.id,
    section: hand.section,
    value: hand.value,
    concealed: hand.concealed,
    groups,
    jokers: groups.reduce((n, g) => n + g.jokers, 0),
    singlesAndPairs: c.highTotal === 0,
  };
}

/** See index.ts. */
export function winningTiles(
  card: Card,
  concealed: readonly TileKind[],
  exposures: readonly ExposedGroup[],
): TileKind[] {
  const s = situation(concealed, exposures, []);
  if (concealed.length + s.exposedTotal !== TILES_IN_HAND - 1 || !exposures.every(isWellFormed)) return [];
  const wins = new Uint8Array(KIND_COUNT);
  for (const hand of card.hands) {
    if (hand.concealed && exposures.length > 0) continue;
    const c = compileHand(hand);
    if (c.total !== TILES_IN_HAND) continue;
    for (let v = 0; v < c.variantCount; v++) {
      if (!placeExposures(c, v, s) || distanceOf(c, v, s) !== 1) continue;
      // All 13 tiles are in place. Either one single/pair tile is missing, or one tile of any group of 3+ with a gap.
      let lowGap = -1;
      for (let e = c.start[v]; e < c.start[v + 1]; e++) if (s.have[c.kind[e]] < c.low[e]) lowGap = c.kind[e];
      if (lowGap >= 0) {
        wins[lowGap] = 1;
        continue;
      }
      wins[JOKER] = 1;
      for (let e = c.start[v]; e < c.start[v + 1]; e++) {
        const k = c.kind[e];
        if (s.have[k] < c.low[e] + c.high[e] - s.exposed[k]) wins[k] = 1;
      }
    }
  }
  // `live` counts copies outside this player's own tiles: you cannot be waiting for a fifth copy.
  return ALL_KINDS.filter((_, k) => wins[k] === 1 && s.live[k] > 0);
}

/** See index.ts. */
export function handsMatchingExposures(
  card: Card,
  exposures: readonly ExposedGroup[],
  publicTiles?: readonly TileKind[],
): string[] {
  const s = situation([], exposures, publicTiles ?? []);
  const fits = (hand: CardHand): boolean => {
    if (hand.concealed) return false;
    const c = compileHand(hand);
    for (let v = 0; v < c.variantCount; v++) {
      if (placeExposures(c, v, s) && (!publicTiles || canFinish(c, v, s))) return true;
    }
    return false;
  };
  return card.hands.filter(fits).map((h) => h.id);
}
