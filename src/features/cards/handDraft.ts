/**
 * Pure editing operations on a hand being typed.
 *
 * "Any numbers" editing: the player types sample digits (111 222 333) and flips one switch; the digits become
 * x, x+1, x+2 when stored. That only happens in `fromDraft`, so the order of typing does not matter.
 */
import type { CardHand, HandGroup, SuitRef, TilePattern } from '../../card';
import type { TileNumber } from '../../core';

export interface HandDraft {
  groups: HandGroup[];
  /** Digits are samples: any numbers with the same spacing. */
  anyNumbers: boolean;
  /** With `anyNumbers`: what the lowest number may be. null = anything that fits. */
  starts: TileNumber[] | null;
}

type NumberTile = Extract<TilePattern, { t: 'number' }>;

export function toDraft(hand: CardHand): HandDraft {
  const numbers = hand.groups.flatMap((g) => (g.tile.t === 'number' ? [g.tile.n] : []));
  const offsets = numbers.map((n) => (typeof n !== 'number' && n.v === 'x' ? (n.plus ?? 0) : null));
  const simple =
    offsets.length > 0 &&
    offsets.every((o) => o !== null && o >= 0 && o <= 8) &&
    Math.min(...(offsets as number[])) === 0 &&
    !hand.numberIn?.y;
  if (!simple) return { groups: hand.groups, anyNumbers: false, starts: null };
  const groups = hand.groups.map((g): HandGroup => {
    if (g.tile.t !== 'number' || typeof g.tile.n === 'number') return g;
    return { ...g, tile: { ...g.tile, n: ((g.tile.n.plus ?? 0) + 1) as TileNumber } };
  });
  return { groups, anyNumbers: true, starts: hand.numberIn?.x ?? null };
}

export function fromDraft(hand: CardHand, draft: HandDraft): CardHand {
  let groups = draft.groups;
  if (draft.anyNumbers) {
    const digits = groups.flatMap((g) => (g.tile.t === 'number' && typeof g.tile.n === 'number' ? [g.tile.n] : []));
    const low = Math.min(...digits);
    groups = groups.map((g): HandGroup => {
      if (g.tile.t !== 'number' || typeof g.tile.n !== 'number') return g;
      const plus = g.tile.n - low;
      return { ...g, tile: { ...g.tile, n: plus === 0 ? { v: 'x' } : { v: 'x', plus } } };
    });
  }
  const uses = (v: 'x' | 'y') =>
    groups.some((g) => g.tile.t === 'number' && typeof g.tile.n !== 'number' && g.tile.n.v === v);
  const x = draft.anyNumbers ? (draft.starts ?? undefined) : hand.numberIn?.x;
  const y = hand.numberIn?.y;
  const next: CardHand = { ...hand, groups };
  delete next.numberIn;
  if ((x && uses('x')) || (y && uses('y'))) {
    next.numberIn = { ...(x && uses('x') ? { x } : {}), ...(y && uses('y') ? { y } : {}) };
  }
  return next;
}

/** The suit placeholder or literal that colours a tile, if it has one. */
export function suitOf(tile: TilePattern): SuitRef | null {
  if (tile.t === 'number') return tile.suit;
  return tile.t === 'dragon' && 'suit' in tile ? tile.suit : null;
}

export function withSuit(tile: TilePattern, suit: SuitRef): TilePattern {
  if (tile.t === 'number') return { ...tile, suit };
  if (tile.t === 'dragon') return { t: 'dragon', suit };
  return tile;
}

const NEXT_SUIT: Record<SuitRef, SuitRef> = { a: 'b', b: 'c', c: 'a', bam: 'crak', crak: 'dot', dot: 'bam' };
export const nextSuit = (suit: SuitRef): SuitRef => NEXT_SUIT[suit];

export const isNumberTile = (tile: TilePattern): tile is NumberTile => tile.t === 'number';

/** Singles that print without a gap: NEWS, or the digits of a year. */
function joinClass(group: HandGroup): string | null {
  if (group.size !== 1) return null;
  if (group.tile.t === 'wind') return 'wind';
  return group.tile.t === 'number' || group.tile.t === 'zero' ? 'digit' : null;
}

/** Insert after `after` (or at the end). Returns the new list and the index of the inserted group. */
export function insertGroup(
  groups: readonly HandGroup[],
  group: HandGroup,
  after: number | null = null,
): { groups: HandGroup[]; index: number } {
  const index = after === null ? groups.length : after + 1;
  const previous = groups[index - 1];
  const cls = joinClass(group);
  const added: HandGroup = previous && cls && joinClass(previous) === cls ? { ...group, joined: true } : group;
  const next = [...groups];
  next.splice(index, 0, added);
  return { groups: next, index };
}

export function replaceGroup(groups: readonly HandGroup[], index: number, group: HandGroup): HandGroup[] {
  return groups.map((g, i) => (i === index ? group : g));
}

export function removeGroup(groups: readonly HandGroup[], index: number): HandGroup[] {
  const next = groups.filter((_, i) => i !== index);
  // Whatever now starts the word the removed group started must not stick to the word before.
  const follower = next[index];
  if (follower?.joined && !groups[index]?.joined) next[index] = { size: follower.size, tile: follower.tile };
  return next;
}

/** Rename suit placeholders so they appear in order a, b, c. Same meaning; keeps colours predictable. */
export function canonicalSuits(groups: readonly HandGroup[]): HandGroup[] {
  const order: SuitRef[] = [];
  for (const { tile } of groups) {
    const suit = suitOf(tile);
    if (suit && suit.length === 1 && !order.includes(suit)) order.push(suit);
  }
  const rename = new Map(order.map((suit, i) => [suit, (['a', 'b', 'c'] as const)[i]]));
  return groups.map((g) => {
    const suit = suitOf(g.tile);
    const to = suit ? rename.get(suit) : undefined;
    return to && to !== suit ? { ...g, tile: withSuit(g.tile, to) } : g;
  });
}
