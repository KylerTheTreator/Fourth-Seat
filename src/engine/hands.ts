/** Questions about hands that need the card: winning, dying, and what a discard could be used for. */
import { findWinningHands, handsMatchingExposures } from '../card';
import type { ExposedGroup, WinMatch } from '../card';
import { ALL_KINDS, countKinds, idsOfKind, isBlank, isJoker, kindIndex, kindOf, seatsAfter } from '../core';
import type { Seat, TileId, TileKind } from '../core';
import { earnsJokerlessBonus } from './score';
import { ATOMIC_HAND_ID } from './types';
import type { DeadHand, DiscardRecord, Exposure, ExposureOption, GameState } from './types';

const HAND_SIZE = 14;
const ATOMIC_VALUE = 50;
const HOT_WALL_TILES = 20;

const asGroup = (e: Pick<Exposure, 'kind' | 'tiles'>): ExposedGroup => ({
  kind: e.kind,
  size: e.tiles.length as ExposedGroup['size'],
  jokers: e.tiles.filter(isJoker).length,
});

/** The discard still lies on the table (not claimed, not taken with a blank). */
export const isOnTable = (d: DiscardRecord): boolean => d.claimedBy === null && d.swappedForBlank === null;

// ───────────────────────────── Winning

/** Every way `seat` wins with its tiles plus `extra` (a discard), best payment first; empty = not Mahjong. R9.1, R9.3 */
export function winningMatches(state: GameState, seat: Seat, extra: TileId | null = null): WinMatch[] {
  const { rack, exposures } = state.seats[seat];
  const tiles = extra === null ? rack : [...rack, extra];
  if (tiles.length + exposures.reduce((n, e) => n + e.tiles.length, 0) !== HAND_SIZE) return [];
  if (tiles.some(isBlank)) return [];
  const kinds = tiles.map(kindOf);
  const matches = [...findWinningHands(state.options.card, kinds, exposures.map(asGroup))];
  if (state.options.rules.atomic && exposures.length === 0) matches.push(...atomicMatch(kinds));
  const worth = (m: WinMatch): number => m.value * (earnsJokerlessBonus(m) ? 2 : 1);
  return matches.sort((a, b) => worth(b) - worth(a));
}

/** House rule R14.3: any seven pairs, no jokers. */
function atomicMatch(kinds: readonly TileKind[]): WinMatch[] {
  const counts = countKinds(kinds);
  if (counts[kindIndex('J')] > 0 || counts.some((n) => n % 2 !== 0)) return [];
  const pairs = ALL_KINDS.flatMap((kind, i) => Array.from({ length: counts[i] / 2 }, () => kind));
  return [
    {
      handId: ATOMIC_HAND_ID,
      section: ATOMIC_HAND_ID,
      value: ATOMIC_VALUE,
      concealed: true,
      groups: pairs.map((kind, groupIndex) => ({ kind, size: 2, groupIndex, jokers: 0, exposed: false })),
      jokers: 0,
      singlesAndPairs: true,
    },
  ];
}

/** R14.1: thrown with 20 or fewer tiles left, and no other tile of its kind was on the table before. */
export function isHotDiscard(state: GameState, tile: TileId, ownExposureId: number | null = null): boolean {
  if (!state.options.rules.hotWall || state.wall.length > HOT_WALL_TILES) return false;
  const same = (t: TileId): boolean => t !== tile && kindOf(t) === kindOf(tile);
  return (
    !state.discards.some((d) => isOnTable(d) && same(d.tile)) &&
    !state.seats.some((s) => s.exposures.some((e) => e.id !== ownExposureId && e.tiles.some(same)))
  );
}

// ───────────────────────────── Dead hands (R10)

/** Discards on the table plus the real tiles in other players' exposures. */
function publicTilesFor(state: GameState, seat: Seat, except: TileId | null): TileKind[] {
  const out: TileKind[] = [];
  for (const d of state.discards) if (isOnTable(d) && d.tile !== except) out.push(kindOf(d.tile));
  for (const s of seatsAfter(seat)) {
    for (const e of state.seats[s].exposures) for (const t of e.tiles) if (!isJoker(t)) out.push(kindOf(t));
  }
  return out;
}

/**
 * Whether these exposures make `seat`'s hand dead by R10.1 causes 1-2. Uses public information only.
 * `claimable` = a discard still open to claims: it does not count as gone.
 */
export function causeOfDeath(state: GameState, seat: Seat, claimable: TileId | null = null): DeadHand | null {
  const { exposures } = state.seats[seat];
  if (exposures.length === 0) return null; // R10.2
  const { card, rules } = state.options;
  const groups = exposures.map(asGroup);
  // One lookup settles the usual case. With blanks, discards can come back, so availability is not tested (R10.3).
  const gone = rules.blanks > 0 ? undefined : publicTilesFor(state, seat, claimable);
  if (handsMatchingExposures(card, groups, gone).length > 0) return null;
  const bad = exposures.find((_, i) => handsMatchingExposures(card, groups.slice(0, i + 1)).length === 0);
  return bad ? { reason: 'exposures', exposureId: bad.id } : { reason: 'unavailable', exposureId: null };
}

/** R10.5: would exposing this group leave the hand alive? */
function fitsCard(state: GameState, seat: Seat, discard: TileId, tiles: readonly TileId[]): boolean {
  const { card, rules } = state.options;
  const groups = [...state.seats[seat].exposures.map(asGroup), asGroup({ kind: kindOf(discard), tiles: [discard, ...tiles] })];
  const gone = rules.blanks > 0 ? undefined : publicTilesFor(state, seat, discard);
  return handsMatchingExposures(card, groups, gone).length > 0;
}

// ───────────────────────────── Exposing a discard (R6)

/**
 * Rack tiles that may join the discard, real ones first, limited to what fits in one group. At least one rack tile must
 * stay to be discarded: when the whole hand would be exposed, the claim to make is Mahjong.
 */
function joinable(state: GameState, seat: Seat, discard: TileId): TileId[] {
  const { rack } = state.seats[seat];
  const real = idsOfKind(kindOf(discard));
  const usable = [...rack.filter((t) => real.includes(t)), ...rack.filter(isJoker)];
  return usable.slice(0, Math.min(5, rack.length - 1));
}

export const canExpose = (state: GameState, seat: Seat, discard: TileId): boolean =>
  joinable(state, seat, discard).length >= 2;

/** One option per possible group size. */
export function exposureOptions(state: GameState, seat: Seat, discard: TileId): ExposureOption[] {
  const usable = joinable(state, seat, discard);
  const real = usable.filter((t) => !isJoker(t));
  // `joinable` stops at the largest group, so list the jokers again: a smaller group may use more of them.
  const jokers = state.seats[seat].rack.filter(isJoker);
  const options: ExposureOption[] = [];
  for (let n = 2; n <= usable.length; n++) {
    // As many real tiles as possible, unless only another mix leaves enough of them for a pair of the same tile (R6.8).
    const mixes: TileId[][] = [];
    for (let r = Math.min(n, real.length); r >= 0 && n - r <= jokers.length; r--) {
      mixes.push([...real.slice(0, r), ...jokers.slice(0, n - r)]);
    }
    const fitting = mixes.find((tiles) => fitsCard(state, seat, discard, tiles));
    const tiles = fitting ?? mixes[0];
    options.push({
      kind: kindOf(discard),
      size: (n + 1) as ExposureOption['size'],
      tiles,
      jokers: tiles.filter(isJoker).length,
      fitsCard: fitting !== undefined,
    });
  }
  return options;
}
