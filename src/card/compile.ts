/**
 * Turns a hand pattern into flat count vectors, one per concrete variant, and caches the result.
 * Everything else in the card module (matcher, analyzer, validation) works on these vectors.
 */
import { ALL_KINDS, DRAGONS, KIND_COUNT, NUMBERS, SUITS, WINDS, copiesOf, dragonKind, kindIndex, matchingDragon, suited } from '../core';
import type { Dragon, Suit, TileKind, TileNumber, Wind } from '../core';
import type { CardHand, DragonVar, HandGroup, HandVariant, NumberVar, SuitRef, SuitVar, WindVar } from './types';

/** One way of filling in the placeholders of a hand. */
export interface Assignment {
  suits: Partial<Record<SuitVar, Suit>>;
  numbers: Partial<Record<NumberVar, TileNumber>>;
  winds: Partial<Record<WindVar, Wind>>;
  dragons: Partial<Record<DragonVar, Dragon>>;
}

/**
 * All buildable variants of a hand. Variant v owns entries `start[v] .. start[v + 1] - 1`; each entry is one kind with
 * the copies wanted by its singles and pairs (`low`, no jokers) and by its groups of 3+ (`high`, jokers allowed).
 */
export interface CompiledHand {
  variantCount: number;
  groupCount: number;
  /** kind index of group g in variant v: groupKinds[v * groupCount + g] */
  groupKinds: Uint8Array;
  sizes: readonly number[];
  /** Tiles in all groups (14 for a valid hand) and in groups of 3+. */
  total: number;
  highTotal: number;
  start: Uint32Array;
  kind: Uint8Array;
  low: Uint8Array;
  high: Uint8Array;
}

export const JOKER = kindIndex('J');
export const COPIES: Uint8Array = Uint8Array.from(ALL_KINDS, (k) => copiesOf(k));
const FLOWER = kindIndex('F');
const SOAP = kindIndex('WD');

const isSuitVar = (s: SuitRef): s is SuitVar => s === 'a' || s === 'b' || s === 'c';
const isWindVar = (w: Wind | WindVar): w is WindVar => w.startsWith('any');
const isDragonVar = (d: Dragon | DragonVar): d is DragonVar => d.startsWith('any');

/** Placeholders and literals used by a hand, per type, in order of appearance. */
export interface Placeholders {
  suitVars: SuitVar[];
  suitLiterals: Suit[];
  numberVars: NumberVar[];
  numberLiterals: TileNumber[];
  windVars: WindVar[];
  windLiterals: Wind[];
  dragonVars: DragonVar[];
  dragonLiterals: Dragon[];
}

export function placeholdersOf(groups: readonly HandGroup[]): Placeholders {
  const p: Placeholders = {
    suitVars: [], suitLiterals: [], numberVars: [], numberLiterals: [],
    windVars: [], windLiterals: [], dragonVars: [], dragonLiterals: [],
  };
  const add = <T>(list: T[], value: T) => {
    if (!list.includes(value)) list.push(value);
  };
  const addSuit = (s: SuitRef) => (isSuitVar(s) ? add(p.suitVars, s) : add(p.suitLiterals, s));
  for (const { tile } of groups) {
    if (tile.t === 'number') {
      addSuit(tile.suit);
      if (typeof tile.n === 'number') add(p.numberLiterals, tile.n);
      else add(p.numberVars, tile.n.v);
    } else if (tile.t === 'wind') {
      if (isWindVar(tile.wind)) add(p.windVars, tile.wind);
      else add(p.windLiterals, tile.wind);
    } else if (tile.t === 'dragon') {
      if ('suit' in tile) addSuit(tile.suit);
      else if (isDragonVar(tile.dragon)) add(p.dragonVars, tile.dragon);
      else add(p.dragonLiterals, tile.dragon);
    }
  }
  return p;
}

/** Every way to give each variable a different value from `pool`, skipping values already `taken` by literals. */
function injections<V extends string, T>(
  vars: readonly V[],
  pool: readonly T[],
  taken: readonly T[],
  allowed: (v: V, value: T) => boolean = () => true,
): Partial<Record<V, T>>[] {
  let partial: Partial<Record<V, T>>[] = [{}];
  for (const v of vars) {
    const next: Partial<Record<V, T>>[] = [];
    for (const done of partial) {
      const used = Object.values(done) as T[];
      for (const value of pool) {
        if (!taken.includes(value) && !used.includes(value) && allowed(v, value)) next.push({ ...done, [v]: value });
      }
    }
    partial = next;
  }
  return partial;
}

/** Possible values per placeholder type; the assignments of a hand are the product of the four lists. */
export function assignmentLists(hand: Pick<CardHand, 'groups' | 'numberIn'>) {
  const p = placeholdersOf(hand.groups);
  const offsets: Record<NumberVar, number[]> = { x: [], y: [] };
  for (const { tile } of hand.groups) {
    if (tile.t === 'number' && typeof tile.n !== 'number') offsets[tile.n.v].push(tile.n.plus ?? 0);
  }
  const numberOk = (v: NumberVar, n: TileNumber): boolean => {
    const only = hand.numberIn?.[v];
    return (!only || only.includes(n)) && offsets[v].every((plus) => n + plus >= 1 && n + plus <= 9);
  };
  return {
    suits: injections(p.suitVars, SUITS, p.suitLiterals),
    numbers: injections(p.numberVars, NUMBERS, p.numberLiterals, numberOk),
    winds: injections(p.windVars, WINDS, p.windLiterals),
    dragons: injections(p.dragonVars, DRAGONS, p.dragonLiterals),
  };
}

export const resolveSuit = (s: SuitRef, a: Assignment): Suit => (isSuitVar(s) ? a.suits[s]! : s);

/** Index of the concrete tile of a group. */
export function resolveGroup({ tile }: HandGroup, a: Assignment): number {
  switch (tile.t) {
    case 'number': {
      const n = typeof tile.n === 'number' ? tile.n : a.numbers[tile.n.v]! + (tile.n.plus ?? 0);
      return kindIndex(suited(n as TileNumber, resolveSuit(tile.suit, a)));
    }
    case 'wind':
      return kindIndex(isWindVar(tile.wind) ? a.winds[tile.wind]! : tile.wind);
    case 'dragon': {
      if ('suit' in tile) return kindIndex(dragonKind(matchingDragon(resolveSuit(tile.suit, a))));
      return kindIndex(dragonKind(isDragonVar(tile.dragon) ? a.dragons[tile.dragon]! : tile.dragon));
    }
    case 'zero':
      return SOAP;
    case 'flower':
      return FLOWER;
  }
}

const lowScratch = new Uint8Array(KIND_COUNT);
const highScratch = new Uint8Array(KIND_COUNT);

/** Calls `visit(kinds)` for each assignment that the 152-tile set can build. Return true from `visit` to stop. */
export function eachBuildable(
  hand: Pick<CardHand, 'groups' | 'numberIn'>,
  visit: (kinds: readonly number[], assignment: Assignment) => boolean | void,
): void {
  const { groups } = hand;
  const lists = assignmentLists(hand);
  const kinds = new Array<number>(groups.length);
  for (const suits of lists.suits) {
    for (const numbers of lists.numbers) {
      for (const winds of lists.winds) {
        for (const dragons of lists.dragons) {
          const a: Assignment = { suits, numbers, winds, dragons };
          for (let g = 0; g < groups.length; g++) kinds[g] = resolveGroup(groups[g], a);
          if (isBuildable(groups, kinds) && visit(kinds, a)) return;
        }
      }
    }
  }
}

function isBuildable(groups: readonly HandGroup[], kinds: readonly number[]): boolean {
  lowScratch.fill(0);
  highScratch.fill(0);
  for (let g = 0; g < groups.length; g++) (groups[g].size < 3 ? lowScratch : highScratch)[kinds[g]] += groups[g].size;
  let jokers = 0;
  for (const k of kinds) {
    if (lowScratch[k] > COPIES[k]) return false;
    jokers += Math.max(0, highScratch[k] - (COPIES[k] - lowScratch[k]));
    highScratch[k] = 0; // count each kind once
  }
  return jokers <= COPIES[JOKER];
}

/** Order-free identity of a variant: its groups as sorted (kind, size) codes. */
const variantKey = (sizes: readonly number[], kinds: readonly number[]): string =>
  String.fromCharCode(...kinds.map((k, g) => k * 8 + sizes[g]).sort((a, b) => a - b));

function build(hand: CardHand): CompiledHand {
  const sizes = hand.groups.map((g) => g.size);
  const groupKinds: number[] = [];
  const start = [0];
  const kind: number[] = [];
  const low: number[] = [];
  const high: number[] = [];
  const seen = new Set<string>();
  eachBuildable(hand, (kinds) => {
    const key = variantKey(sizes, kinds);
    if (seen.has(key)) return;
    seen.add(key);
    const first = kind.length;
    for (let g = 0; g < kinds.length; g++) {
      groupKinds.push(kinds[g]);
      let e = kind.indexOf(kinds[g], first);
      if (e < 0) {
        e = kind.push(kinds[g]) - 1;
        low.push(0);
        high.push(0);
      }
      (sizes[g] < 3 ? low : high)[e] += sizes[g];
    }
    start.push(kind.length);
  });
  return {
    variantCount: seen.size,
    groupCount: sizes.length,
    groupKinds: Uint8Array.from(groupKinds),
    sizes,
    total: sizes.reduce((n, s) => n + s, 0),
    highTotal: sizes.reduce((n, s) => (s >= 3 ? n + s : n), 0),
    start: Uint32Array.from(start),
    kind: Uint8Array.from(kind),
    low: Uint8Array.from(low),
    high: Uint8Array.from(high),
  };
}

const byHand = new WeakMap<CardHand, CompiledHand>();
/** Second level, by content: keeps the cache warm when a card is cloned (saved games, network, structuredClone). */
const byContent = new Map<string, CompiledHand>();
const MAX_CONTENT_ENTRIES = 1000;

/** Compiled form of a hand. Cached: treat hands as immutable (make a new object when editing). */
export function compileHand(hand: CardHand): CompiledHand {
  let compiled = byHand.get(hand);
  if (compiled) return compiled;
  const key = JSON.stringify([hand.groups.map((g) => [g.size, g.tile]), hand.numberIn ?? 0]);
  compiled = byContent.get(key);
  if (!compiled) {
    compiled = build(hand);
    if (byContent.size >= MAX_CONTENT_ENTRIES) byContent.clear();
    byContent.set(key, compiled);
  }
  byHand.set(hand, compiled);
  return compiled;
}

/** Per compiled hand, so validating a card again does not sort every variant again. */
const signatures = new WeakMap<CompiledHand, string>();

/** Sorted variant keys: two hands with equal signatures are the same hand, however they are written. */
export function handSignature(hand: CardHand): string {
  const c = compileHand(hand);
  let signature = signatures.get(c);
  if (signature === undefined) {
    const keys: string[] = [];
    for (let v = 0; v < c.variantCount; v++) keys.push(variantKey(c.sizes, variantKinds(c, v)));
    signatures.set(c, (signature = keys.sort().join('|')));
  }
  return signature;
}

export const variantKinds = (c: CompiledHand, v: number): number[] =>
  Array.from(c.groupKinds.subarray(v * c.groupCount, (v + 1) * c.groupCount));

/** The public, readable form of variant `v`. */
export function toVariant(hand: CardHand, c: CompiledHand, v: number): HandVariant {
  return {
    handId: hand.id,
    groups: variantKinds(c, v).map((k, g) => ({ kind: ALL_KINDS[k] as TileKind, size: hand.groups[g].size })),
  };
}

const expanded = new WeakMap<CardHand, readonly HandVariant[]>();

/** Every distinct concrete version of a hand that can be built from the set. Memoised per hand object. */
export function expandHand(hand: CardHand): readonly HandVariant[] {
  let variants = expanded.get(hand);
  if (!variants) {
    const c = compileHand(hand);
    variants = Array.from({ length: c.variantCount }, (_, v) => toVariant(hand, c, v));
    expanded.set(hand, variants);
  }
  return variants;
}
