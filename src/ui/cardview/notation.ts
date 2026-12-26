/**
 * What the card views need from the card module, with local fallbacks so a half-typed hand (or an unfinished card
 * module) still draws something instead of throwing.
 */
import { DRAGONS, SUITS, WINDS, dragonKind, matchingDragon, suited } from '../../core';
import type { Suit, TileKind, TileNumber } from '../../core';
import { describeHand, expandHand, handNotation } from '../../card';
import type { CardHand, HandGroup, NotationToken, NumberVar, SuitRef, TilePattern } from '../../card';

const clampNumber = (n: number): TileNumber => Math.min(9, Math.max(1, n)) as TileNumber;

function suitRefOf(tile: TilePattern): SuitRef | null {
  if (tile.t === 'number') return tile.suit;
  return tile.t === 'dragon' && 'suit' in tile ? tile.suit : null;
}

/** One concrete filling of every placeholder, for drawing only (no legality guarantees for broken hands). */
export function sampleKinds(hand: CardHand): TileKind[] {
  const taken = new Set<Suit>();
  for (const { tile } of hand.groups) {
    const ref = suitRefOf(tile);
    if (ref && (SUITS as readonly string[]).includes(ref)) taken.add(ref as Suit);
  }
  const free = SUITS.filter((s) => !taken.has(s));
  const suitVars = new Map<SuitRef, Suit>();
  const suitFor = (ref: SuitRef): Suit => {
    if ((SUITS as readonly string[]).includes(ref)) return ref as Suit;
    let suit = suitVars.get(ref);
    if (!suit) {
      suit = free[suitVars.size] ?? 'dot';
      suitVars.set(ref, suit);
    }
    return suit;
  };

  const x = hand.numberIn?.x?.[0] ?? 1;
  const y = hand.numberIn?.y?.find((n) => n !== x) ?? (x === 1 ? 2 : 1);
  const numberVars: Record<NumberVar, number> = { x, y };

  const literalWinds = new Set(hand.groups.flatMap((g) => (g.tile.t === 'wind' ? [g.tile.wind] : [])));
  const freeWinds = WINDS.filter((w) => !literalWinds.has(w));
  const literalDragons = new Set(
    hand.groups.flatMap((g) => (g.tile.t === 'dragon' && 'dragon' in g.tile ? [g.tile.dragon] : [])),
  );
  const freeDragons = DRAGONS.filter((d) => !literalDragons.has(d));

  return hand.groups.map(({ tile }): TileKind => {
    switch (tile.t) {
      case 'number': {
        const n = typeof tile.n === 'number' ? tile.n : clampNumber(numberVars[tile.n.v] + (tile.n.plus ?? 0));
        return suited(n, suitFor(tile.suit));
      }
      case 'wind':
        return tile.wind.length === 1 ? (tile.wind as TileKind) : (freeWinds[Number(tile.wind.slice(3)) - 1] ?? 'N');
      case 'dragon': {
        if ('suit' in tile) return dragonKind(matchingDragon(suitFor(tile.suit)));
        if (tile.dragon === 'red' || tile.dragon === 'green' || tile.dragon === 'white') return dragonKind(tile.dragon);
        return dragonKind(freeDragons[Number(tile.dragon.slice(3)) - 1] ?? 'red');
      }
      case 'zero':
        return 'WD';
      case 'flower':
        return 'F';
    }
  });
}

function fallbackText(group: HandGroup, kind: TileKind): string {
  const { tile } = group;
  const char =
    tile.t === 'number' ? kind[0]
    : tile.t === 'wind' ? kind
    : tile.t === 'dragon' ? 'D'
    : tile.t === 'zero' ? '0'
    : 'F';
  return char.repeat(group.size);
}

/** Local version of `handNotation`, following the contract on NotationToken. */
export function fallbackNotation(hand: CardHand): NotationToken[] {
  const kinds = sampleKinds(hand);
  const refs: SuitRef[] = [];
  return hand.groups.map((group, groupIndex) => {
    const ref = suitRefOf(group.tile);
    let color: NotationToken['color'] = 'neutral';
    if (ref) {
      if (!refs.includes(ref)) refs.push(ref);
      color = (['suit1', 'suit2', 'suit3'] as const)[Math.min(refs.indexOf(ref), 2)];
    }
    return { groupIndex, text: fallbackText(group, kinds[groupIndex]), color, joined: !!group.joined };
  });
}

export function handTokens(hand: CardHand): NotationToken[] {
  try {
    return handNotation(hand);
  } catch {
    return fallbackNotation(hand);
  }
}

/** The hand's printed note, else generated wording, else nothing. */
export function handNote(hand: CardHand): string {
  if (hand.note) return hand.note;
  try {
    return describeHand(hand);
  } catch {
    return '';
  }
}

/** Example tiles for each group of the hand. */
export function exampleGroups(hand: CardHand): TileKind[][] {
  let kinds: TileKind[];
  try {
    const variant = expandHand(hand)[0];
    kinds = variant ? variant.groups.map((g) => g.kind) : sampleKinds(hand);
  } catch {
    kinds = sampleKinds(hand);
  }
  return hand.groups.map((group, i) => Array<TileKind>(group.size).fill(kinds[i]));
}
