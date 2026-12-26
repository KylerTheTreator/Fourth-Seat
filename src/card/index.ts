/**
 * Public API of the card module.  Owner: Card team.
 * Signatures are the contract; bodies are stubs until the Card team lands. All functions are pure.
 * Tiles are passed as kinds, not physical ids: `rack.map(kindOf)`.
 */
import { notImplemented } from '../core';
import type { TileKind } from '../core';
import type {
  AnalyzeOptions, Card, CardHand, CardIssue, CardValidation, ExposedGroup, HandAnalysis, HandVariant, NotationToken,
  WinMatch,
} from './types';
import { EXAMPLE_CARD } from './fixtures';

export * from './types';

/** Cards shipped with the app; the first one is the default. TODO(Card): replace with the original practice card. */
export const BUNDLED_CARDS: readonly Card[] = [EXAMPLE_CARD];

/** Validate any value (parsed JSON, editor draft, imported link). Never throws. */
export function validateCard(_input: unknown): CardValidation {
  return notImplemented('Card', 'validateCard');
}

/** Validate one hand for live editor feedback. An empty array means valid. */
export function validateHand(_hand: CardHand): CardIssue[] {
  return notImplemented('Card', 'validateHand');
}

/** Every distinct concrete version of a hand that can be built from the set. Should be memoised per hand object. */
export function expandHand(_hand: CardHand): readonly HandVariant[] {
  return notImplemented('Card', 'expandHand');
}

/**
 * Every way these 14 tiles win, highest card value first; empty = not Mahjong. Rules: docs/RULES.md R9.1.
 * `concealed` is the rack INCLUDING the winning tile (drawn or claimed); with exposures it must total 14.
 * Exposures must equal a whole group (same kind and size). C hands match only when `exposures` is empty.
 */
export function findWinningHands(
  _card: Card,
  _concealed: readonly TileKind[],
  _exposures: readonly ExposedGroup[],
): WinMatch[] {
  return notImplemented('Card', 'findWinningHands');
}

/** Kinds (possibly including 'J') that would complete Mahjong when added to a 13-tile hand. */
export function winningTiles(
  _card: Card,
  _concealed: readonly TileKind[],
  _exposures: readonly ExposedGroup[],
): TileKind[] {
  return notImplemented('Card', 'winningTiles');
}

/**
 * Ids of X hands these exposures could still belong to. Empty = dead hand (docs/RULES.md R10.1).
 * With `publicTiles` (every discard including jokers, plus the real tiles in OTHER players' exposures), hands that can
 * no longer be completed by the public-information test in R10.3 are left out too.
 */
export function handsMatchingExposures(
  _card: Card,
  _exposures: readonly ExposedGroup[],
  _publicTiles?: readonly TileKind[],
): string[] {
  return notImplemented('Card', 'handsMatchingExposures');
}

/**
 * Analyse one hand. `tiles` = concealed tiles (any number, normally 13 or 14).
 * `knownDeadTiles` = everything visible elsewhere (discards, other players' exposures); not your own tiles.
 */
export function analyzeHand(
  _hand: CardHand,
  _tiles: readonly TileKind[],
  _exposures: readonly ExposedGroup[],
  _knownDeadTiles?: readonly TileKind[],
): HandAnalysis {
  return notImplemented('Card', 'analyzeHand');
}

/**
 * Analyse the whole card, best first: possible, then distance, then most live needed tiles, then value.
 * Bots and the coach call this on every turn: target under 10 ms on a phone for a 55-hand card.
 */
export function analyzeCard(
  _card: Card,
  _tiles: readonly TileKind[],
  _exposures: readonly ExposedGroup[],
  _knownDeadTiles?: readonly TileKind[],
  _options?: AnalyzeOptions,
): HandAnalysis[] {
  return notImplemented('Card', 'analyzeCard');
}

/** Paper-card notation with colour groups. */
export function handNotation(_hand: CardHand): NotationToken[] {
  return notImplemented('Card', 'handNotation');
}

/** Generated wording such as 'Any 3 consecutive numbers, any 2 suits, matching dragons'. */
export function describeHand(_hand: CardHand): string {
  return notImplemented('Card', 'describeHand');
}

/** true when no group has 3+ tiles (no jokers possible, no jokerless bonus). */
export const isSinglesAndPairs = (hand: CardHand): boolean => hand.groups.every((g) => g.size < 3);
