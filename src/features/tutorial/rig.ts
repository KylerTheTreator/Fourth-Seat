/** Stacked deals for the lessons: a real engine state with chosen tiles, the rest filled in from a fixed shuffle. */
import { SEATS, createRng, fullSet, idsOfKind, isTileKind, kindOf, perSeat, sortTiles } from '../../core';
import type { Seat, TileId, TileKind } from '../../core';
import { DEFAULT_RULES, createGame } from '../../engine';
import type { DiscardRecord, Exposure, GameState, Phase } from '../../engine';
import { TUTORIAL_CARD } from './card';

export const EAST: Seat = 0;
/** The learner always sits South. */
export const SOUTH: Seat = 1;
export const WEST: Seat = 2;
export const NORTH: Seat = 3;
export const LEARNER = SOUTH;

/** 'F F 2B J' -> kinds. Throws on typos so that a broken lesson fails its test. */
export function kinds(text: string): TileKind[] {
  return text.split(/\s+/).filter(Boolean).map((k) => {
    if (!isTileKind(k)) throw new Error(`Unknown tile ${k}`);
    return k;
  });
}

export interface Rig {
  /** Chosen rack tiles; short racks are filled with leftovers. */
  racks: Partial<Record<Seat, string>>;
  /** Groups such as '5C 5C J'; the first tile is the one that was called. */
  exposures?: Partial<Record<Seat, string[]>>;
  /** Next tiles to be drawn, in order. */
  wall?: string;
  /** Play the game down to this many wall tiles: the surplus becomes discards. */
  wallCount?: number;
  /** Never lay these out as filler discards. */
  notDiscarded?: string;
  start: 'charleston' | { turn: Seat; after: 'deal' | 'draw' } | { draw: Seat };
}

const RACK = 13;

export function rigGame(rig: Rig, seed: string): GameState {
  const state = createGame({ card: TUTORIAL_CARD, rules: { ...DEFAULT_RULES } }, seed);
  const pool = new Set(createRng(`rig:${seed}`).shuffle(fullSet()));
  const take = (kind: TileKind): TileId => {
    const id = idsOfKind(kind).find((t) => pool.has(t));
    if (id === undefined) throw new Error(`The lesson uses too many ${kind}`);
    pool.delete(id);
    return id;
  };
  const takeAny = (allowed: (t: TileId) => boolean): TileId => {
    for (const t of pool) {
      if (!allowed(t)) continue;
      pool.delete(t);
      return t;
    }
    throw new Error('Not enough tiles left for the lesson');
  };

  let exposureId = 0;
  const exposures = perSeat((s) =>
    (rig.exposures?.[s] ?? []).map((text): Exposure => {
      const tiles = kinds(text).map(take);
      return { id: exposureId++, kind: kindOf(tiles[0]), tiles, claimed: tiles[0], from: ((s + 3) % 4) as Seat };
    }),
  );
  const racks = perSeat((s) => kinds(rig.racks[s] ?? '').map(take));
  const wallTop = kinds(rig.wall ?? '').map(take);

  // Fourteen tiles for whoever is on turn; during the Charleston East already holds the extra one.
  const full: Seat | null = rig.start === 'charleston' ? EAST : 'turn' in rig.start ? rig.start.turn : null;
  for (const s of SEATS) {
    const size = RACK + (s === full ? 1 : 0) - exposures[s].reduce((n, e) => n + e.tiles.length, 0);
    if (racks[s].length > size) throw new Error(`Seat ${s} has ${racks[s].length} tiles, room for ${size}`);
    while (racks[s].length < size) racks[s].push(takeAny((t) => kindOf(t) !== 'J'));
  }

  const discards: DiscardRecord[] = [];
  if (rig.wallCount !== undefined) {
    const keep = [...kinds(rig.notDiscarded ?? ''), 'J'];
    while (pool.size + wallTop.length > rig.wallCount) {
      const by = (discards.length % 4) as Seat;
      discards.push({ tile: takeAny((t) => !keep.includes(kindOf(t))), by, claimedBy: null, swappedForBlank: null });
    }
  }

  state.seats = perSeat((s) => ({ rack: sortTiles(racks[s]), exposures: exposures[s], dead: null }));
  state.wall = [...wallTop, ...pool];
  state.discards = discards;
  state.log = [{ seq: 0, type: 'dealt', racks: perSeat((s) => [...state.seats[s].rack]) }];
  if (rig.start !== 'charleston') state.phase = startPhase(rig.start);
  return state;
}

function startPhase(start: Exclude<Rig['start'], 'charleston'>): Phase {
  return 'turn' in start
    ? { type: 'turn', seat: start.turn, after: start.after, drawn: null }
    : { type: 'draw', seat: start.draw };
}
