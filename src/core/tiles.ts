/**
 * Tile model for the 152-tile American set (plus optional "blank" house-rule tiles).
 *
 * Two identifiers are used everywhere:
 *  - `TileKind` — what is printed on the tile: a short stable string ('3B', 'N', 'RD', 'F', 'J').
 *  - `TileId`   — one physical tile: an integer 0..151 (152..159 are blanks). `kindOf(id)` maps to its kind.
 *
 * Card/matcher code works in kinds; engine/UI code works in ids. Both are safe to persist and send over the wire.
 */

export type Suit = 'bam' | 'crak' | 'dot';
export type TileNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type Wind = 'N' | 'E' | 'W' | 'S';
export type Dragon = 'red' | 'green' | 'white';

export type SuitLetter = 'B' | 'C' | 'D';
export type SuitedKind = `${TileNumber}${SuitLetter}`;
export type DragonKind = 'RD' | 'GD' | 'WD';
/** 'F' flower, 'J' joker, 'X' blank (house rule only; never in the standard set, never on a card). */
export type TileKind = SuitedKind | Wind | DragonKind | 'F' | 'J' | 'X';

/** One physical tile. 0..135 = suited/winds/dragons (4 copies each), 136..143 flowers, 144..151 jokers, 152..159 blanks. */
export type TileId = number;

export const SUITS: readonly Suit[] = ['bam', 'crak', 'dot'];
export const NUMBERS: readonly TileNumber[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
/** Printed order on American cards: N-E-W-S. (Seat order is E-S-W-N; see seats.ts.) */
export const WINDS: readonly Wind[] = ['N', 'E', 'W', 'S'];
export const DRAGONS: readonly Dragon[] = ['red', 'green', 'white'];

const SUIT_LETTER: Record<Suit, SuitLetter> = { bam: 'B', crak: 'C', dot: 'D' };
const LETTER_SUIT: Record<SuitLetter, Suit> = { B: 'bam', C: 'crak', D: 'dot' };
const DRAGON_KIND: Record<Dragon, DragonKind> = { red: 'RD', green: 'GD', white: 'WD' };
const SUIT_DRAGON: Record<Suit, Dragon> = { bam: 'green', crak: 'red', dot: 'white' };

export const suited = (n: TileNumber, suit: Suit): SuitedKind => `${n}${SUIT_LETTER[suit]}`;
export const dragonKind = (dragon: Dragon): DragonKind => DRAGON_KIND[dragon];
/** The dragon that "matches" a suit: Bam-Green, Crak-Red, Dot-White (Soap). */
export const matchingDragon = (suit: Suit): Dragon => SUIT_DRAGON[suit];

/**
 * All kinds in canonical (sorting) order. Index in this array = `kindIndex`.
 * 0-8 bams, 9-17 craks, 18-26 dots, 27-30 N E W S, 31-33 red green white, 34 flower, 35 joker, 36 blank.
 */
export const ALL_KINDS: readonly TileKind[] = [
  ...SUITS.flatMap((s) => NUMBERS.map((n) => suited(n, s))),
  ...WINDS,
  ...DRAGONS.map(dragonKind),
  'F',
  'J',
  'X',
];
export const KIND_COUNT = ALL_KINDS.length;
/** The 36 kinds of the standard set (no blank). */
export const STANDARD_KINDS: readonly TileKind[] = ALL_KINDS.slice(0, 36);

const KIND_INDEX = new Map<string, number>(ALL_KINDS.map((k, i) => [k, i]));

/** Dense 0..36 index of a kind; handy for fast count arrays (`new Uint8Array(KIND_COUNT)`). */
export const kindIndex = (kind: TileKind): number => KIND_INDEX.get(kind)!;
export const isTileKind = (value: unknown): value is TileKind => typeof value === 'string' && KIND_INDEX.has(value);

/** Copies of a kind in the set: 4, or 8 for flowers, jokers and (when enabled) blanks. */
export const copiesOf = (kind: TileKind): number => (kind === 'F' || kind === 'J' || kind === 'X' ? 8 : 4);

export const TILE_COUNT = 152;
const FIRST_FLOWER = 136;
const FIRST_JOKER = 144;
const FIRST_BLANK = 152;
const END = 160;

/** Kind of a physical tile. Throws on ids outside 0..159. */
export function kindOf(id: TileId): TileKind {
  if (!Number.isInteger(id) || id < 0 || id >= END) throw new RangeError(`Invalid tile id: ${id}`);
  if (id < FIRST_FLOWER) return ALL_KINDS[id >> 2];
  if (id < FIRST_JOKER) return 'F';
  return id < FIRST_BLANK ? 'J' : 'X';
}

/** Every physical tile id of a kind, ascending. */
export function idsOfKind(kind: TileKind): TileId[] {
  const start =
    kind === 'F' ? FIRST_FLOWER : kind === 'J' ? FIRST_JOKER : kind === 'X' ? FIRST_BLANK : kindIndex(kind) * 4;
  return Array.from({ length: copiesOf(kind) }, (_, i) => start + i);
}

/** Ordered, unshuffled set: ids 0..151, plus `blanks` (0-8) blank tiles. */
export function fullSet(blanks = 0): TileId[] {
  if (!Number.isInteger(blanks) || blanks < 0 || blanks > 8) throw new RangeError('blanks must be 0..8');
  return Array.from({ length: TILE_COUNT + blanks }, (_, i) => i);
}

export type TileInfo =
  | { type: 'suited'; suit: Suit; number: TileNumber }
  | { type: 'wind'; wind: Wind }
  | { type: 'dragon'; dragon: Dragon }
  | { type: 'flower' }
  | { type: 'joker' }
  | { type: 'blank' };

const INFO = new Map<TileKind, TileInfo>(
  ALL_KINDS.map((kind): [TileKind, TileInfo] => {
    if (kind === 'F') return [kind, { type: 'flower' }];
    if (kind === 'J') return [kind, { type: 'joker' }];
    if (kind === 'X') return [kind, { type: 'blank' }];
    if (kind.length === 1) return [kind, { type: 'wind', wind: kind as Wind }];
    const dragon = DRAGONS.find((d) => DRAGON_KIND[d] === kind);
    if (dragon) return [kind, { type: 'dragon', dragon }];
    return [
      kind,
      { type: 'suited', suit: LETTER_SUIT[kind[1] as SuitLetter], number: Number(kind[0]) as TileNumber },
    ];
  }),
);

/** Structured description of a kind (shared object: do not mutate). */
export const tileInfo = (kind: TileKind): TileInfo => INFO.get(kind)!;

export const isJoker = (id: TileId): boolean => id >= FIRST_JOKER && id < FIRST_BLANK;
export const isFlower = (id: TileId): boolean => id >= FIRST_FLOWER && id < FIRST_JOKER;
export const isBlank = (id: TileId): boolean => id >= FIRST_BLANK && id < END;

/** Comparators for canonical order (bams, craks, dots, winds, dragons, flowers, jokers, blanks). */
export const compareKinds = (a: TileKind, b: TileKind): number => kindIndex(a) - kindIndex(b);
export const compareTiles = (a: TileId, b: TileId): number => a - b;
/** Sorted copy. */
export const sortTiles = (ids: readonly TileId[]): TileId[] => [...ids].sort(compareTiles);

/** Count array indexed by `kindIndex`. */
export function countKinds(kinds: readonly TileKind[]): number[] {
  const counts = new Array<number>(KIND_COUNT).fill(0);
  for (const k of kinds) counts[kindIndex(k)]++;
  return counts;
}

export const SUIT_NAMES: Record<Suit, string> = { bam: 'Bam', crak: 'Crak', dot: 'Dot' };
export const WIND_NAMES: Record<Wind, string> = { N: 'North', E: 'East', W: 'West', S: 'South' };
export const DRAGON_NAMES: Record<Dragon, string> = { red: 'Red Dragon', green: 'Green Dragon', white: 'Soap' };

/** Full display / screen-reader name: '3 Bam', 'North', 'Red Dragon', 'Soap', 'Flower', 'Joker', 'Blank'. */
export function kindName(kind: TileKind): string {
  const info = tileInfo(kind);
  switch (info.type) {
    case 'suited':
      return `${info.number} ${SUIT_NAMES[info.suit]}`;
    case 'wind':
      return WIND_NAMES[info.wind];
    case 'dragon':
      return DRAGON_NAMES[info.dragon];
    case 'flower':
      return 'Flower';
    case 'joker':
      return 'Joker';
    case 'blank':
      return 'Blank';
  }
}
export const tileName = (id: TileId): string => kindName(kindOf(id));
