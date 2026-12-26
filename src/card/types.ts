/**
 * CARD SCHEMA + matcher/analyzer data types.  Owner: Card team.
 *
 * A card is plain JSON; bundled and user-made cards use exactly the same shape.
 * One line on the paper card = one `CardHand` = an ordered list of `HandGroup`s totalling 14 tiles.
 *
 * THE ONE RULE TO REMEMBER — placeholders: a group's tile may refer to a placeholder (suit 'a', number 'x',
 * wind 'any1', ...). Within one hand, the SAME placeholder always resolves to the SAME thing, and DIFFERENT
 * placeholders of the same type always resolve to DIFFERENT things. Literals ('bam', 'N', 'red') count as
 * placeholders already filled in, so suit 'a' is never bam in a hand that also names 'bam', and number 'x' (the
 * placeholder itself, plus = 0) is never 5 in a hand that also names 5.
 *
 * How familiar card wording maps to the schema:
 *   any 1 suit                 every suited group uses suit 'a'
 *   any 2 / 3 suits            'a' and 'b' / 'a', 'b' and 'c'
 *   any consecutive run        numbers { v: 'x', plus: 0 }, { v: 'x', plus: 1 }, ...
 *   any like numbers           every number is { v: 'x' } in suits a, b, c
 *   any like ODD numbers       same, plus hand.numberIn = { x: [1,3,5,7,9] }
 *   2468, 13579, 369, addition literal numbers
 *   matching dragon            { t: 'dragon', suit: 'a' }   (bam-green, crak-red, dot-white)
 *   opposite dragon            { t: 'dragon', suit: 'b' }   where 'b' is not the suit of the numbers
 *   any dragon / any wind      { t: 'dragon', dragon: 'any1' } / { t: 'wind', wind: 'any1' }
 *   0 in a year                { t: 'zero' }                (physically a white dragon)
 *   NEWS, 2468, 2026 as singles  one size-1 group per tile, with `joined: true` on all but the first
 *   "A -or- B" lines, "any 1 or 3 suits"   write two separate hands
 */
import type { Dragon, Suit, TileKind, TileNumber, Wind } from '../core';

// ───────────────────────────── Schema (persisted / shared; bump CARD_SCHEMA_VERSION on breaking change)

export const CARD_SCHEMA_VERSION = 1;

export interface Card {
  schemaVersion: typeof CARD_SCHEMA_VERSION;
  /** Unique in the library. Bundled cards use 'bundled:<slug>'; user cards use 'user:<random>'. */
  id: string;
  name: string;
  author?: string;
  description?: string;
  /** Display order of the categories. */
  sections: CardSection[];
  /** Display order within each section follows this array. */
  hands: CardHand[];
}

export interface CardSection {
  /** Unique within the card, e.g. '2468'. */
  id: string;
  /** Heading as printed, e.g. 'Any Like Numbers'. */
  name: string;
}

export interface CardHand {
  /** Unique within the card and stable across edits. */
  id: string;
  /** CardSection.id */
  section: string;
  /** Group sizes must total exactly 14. */
  groups: HandGroup[];
  /** Points, positive integer (typically 25-75). */
  value: number;
  /** true = "C" (concealed: no calls except the winning tile); false = "X" (exposures allowed). */
  concealed: boolean;
  /** Restrict what a number placeholder itself (plus = 0) may be. Omitted = anything keeping all numbers in 1..9. */
  numberIn?: Partial<Record<NumberVar, TileNumber[]>>;
  /** Text in parentheses on the paper card. If omitted the UI shows `describeHand(hand)`. */
  note?: string;
}

/** 1 single, 2 pair, 3 pung, 4 kong, 5 quint, 6 sextet. Jokers may stand in only when size >= 3. */
export type GroupSize = 1 | 2 | 3 | 4 | 5 | 6;

/** `size` copies of ONE tile. Mixed blocks such as NEWS or 2468 are several size-1 groups. */
export interface HandGroup {
  size: GroupSize;
  tile: TilePattern;
  /** Display only: draw without a gap after the previous group (so N E W S prints as "NEWS"). */
  joined?: boolean;
}

export type TilePattern =
  | { t: 'number'; suit: SuitRef; n: NumberRef }
  | { t: 'wind'; wind: Wind | WindVar }
  /** A named or "any" dragon. */
  | { t: 'dragon'; dragon: Dragon | DragonVar }
  /** The dragon matching a suit. Not subject to the "different" rule against other dragon groups. */
  | { t: 'dragon'; suit: SuitRef }
  /** White dragon printed as 0. Also not subject to the "different" rule. */
  | { t: 'zero' }
  | { t: 'flower' };

export type SuitVar = 'a' | 'b' | 'c';
export type SuitRef = SuitVar | Suit;
export type NumberVar = 'x' | 'y';
/** A literal number, or a placeholder plus an offset (default 0). Must resolve within 1..9; runs never wrap. */
export type NumberRef = TileNumber | { v: NumberVar; plus?: number };
export type WindVar = 'any1' | 'any2' | 'any3' | 'any4';
export type DragonVar = 'any1' | 'any2' | 'any3';

// ───────────────────────────── Validation

export type CardIssueCode =
  | 'schema' // wrong shape / type / version (also untrusted imports)
  | 'tile-count' // groups do not total 14
  | 'infeasible' // no assignment works with 4 of each tile, 8 flowers and 8 jokers (jokers only in size >= 3)
  | 'bad-value'
  | 'unknown-section'
  | 'duplicate-id'
  | 'duplicate-hand' // warning: same hand written twice
  | 'empty';

export interface CardIssue {
  severity: 'error' | 'warning';
  code: CardIssueCode;
  /** Short and player-friendly; shown in the editor. */
  message: string;
  handId?: string;
  /** Index into hand.groups. */
  groupIndex?: number;
}

/** `ok` means there are no errors (warnings are allowed). `card` is a cleaned copy with unknown fields removed. */
export type CardValidation = { ok: true; card: Card; issues: CardIssue[] } | { ok: false; issues: CardIssue[] };

// ───────────────────────────── Display

/** One coloured chunk of a printed hand; e.g. "FF", "2222", "NEWS" (4 joined tokens). */
export interface NotationToken {
  groupIndex: number;
  /**
   * Text such as '2222', 'FF', 'DDD', 'N', '0'. Number and wind placeholders print a sample (x -> 1, 2, 3 ...).
   * Named dragons print R, G and 0 (Soap); every other dragon prints D.
   */
  text: string;
  /** Colour by suit placeholder: each distinct SuitRef in order of appearance gets the next colour. Rest neutral. */
  color: 'neutral' | 'suit1' | 'suit2' | 'suit3';
  joined: boolean;
}

// ───────────────────────────── Matching

/** A hand with all placeholders filled in. `groups[i]` corresponds to `hand.groups[i]`. */
export interface HandVariant {
  handId: string;
  groups: ConcreteGroup[];
}
export interface ConcreteGroup {
  kind: TileKind;
  size: GroupSize;
}

/** An exposure as the matcher sees it. `kind` is the real tile (never 'J'); size includes the jokers. */
export interface ExposedGroup {
  kind: TileKind;
  size: 3 | 4 | 5 | 6;
  jokers: number;
}

export interface GroupAssignment extends ConcreteGroup {
  groupIndex: number;
  /** Jokers standing in within this group. */
  jokers: number;
  exposed: boolean;
}

/** A complete, valid Mahjong. At most one per card hand: different readings of the same 14 tiles score the same. */
export interface WinMatch {
  handId: string;
  section: string;
  /** Card value before doubling. */
  value: number;
  concealed: boolean;
  /** In hand.groups order. */
  groups: GroupAssignment[];
  /** Total jokers across the 14 tiles. 0 = jokerless. */
  jokers: number;
  /** Hand has no group of 3+, so it can never use jokers and earns no jokerless bonus. */
  singlesAndPairs: boolean;
}

// ───────────────────────────── Analysis

/** Counts add up to `distance`. A kind needed both for a pair and for a group of 3+ appears twice (jokerOk differs). */
export interface TileNeed {
  kind: TileKind;
  /** Copies still missing for this variant. */
  count: number;
  /** true if the missing copies belong to a group of 3+, so a joker would also do. */
  jokerOk: boolean;
  /** Copies not in your tiles, your exposures or `knownDeadTiles` (may be 0 when jokerOk). */
  live: number;
}

/** How one card hand looks for a player, using its best variant (smallest distance, then most live tiles). */
export interface HandAnalysis {
  handId: string;
  section: string;
  value: number;
  concealed: boolean;
  /** false = cannot be completed any more; see `blockedBy`. */
  possible: boolean;
  /**
   * 14 minus the most tiles already in place (jokers counted where allowed, exposures included).
   * 0 = Mahjong, 1 = waiting for one tile. When !possible it is 14. Always finite, so it is JSON-safe.
   */
  distance: number;
  /**
   * exposures: they match no variant · concealed: C hand but you have exposed ·
   * tiles: a required tile is gone (all copies dead and no joker allowed or left)
   */
  blockedBy?: 'exposures' | 'concealed' | 'tiles';
  /** Fields below describe the best variant; empty / null when !possible. */
  variant: HandVariant | null;
  /** One shopping list. Jokers you hold are placed where naturals are scarcest, so other tiles may help too: see `improves`. */
  needed: TileNeed[];
  /**
   * Every kind (and 'J') that would bring this variant one tile closer right now, even if none is live.
   * Always set by the analyzer; optional only so that hand-made test objects stay short.
   */
  improves?: TileKind[];
  /** Tiles from `tiles` this variant uses (including jokers). */
  keep: TileKind[];
  /** Tiles from `tiles` it has no use for: safe to pass or discard for this hand. */
  spare: TileKind[];
  /** Jokers from `tiles` placed in this variant. */
  jokersUsed: number;
}

export interface AnalyzeOptions {
  /** Return only the best N hands (after sorting). Default: all. */
  limit?: number;
  /** Leave out hands with possible = false. Default false. */
  possibleOnly?: boolean;
}
