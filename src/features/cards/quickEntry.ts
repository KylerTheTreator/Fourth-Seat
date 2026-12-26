/**
 * Type a hand the way a card prints it: "FF 2222 44 6666 88". Pure functions.
 *
 * Words are separated by spaces. Inside a word each run of one character is a group (NEWS = four joined singles).
 *   1-9  number       0  white dragon as zero     F  flower
 *   N E W S  winds    D  dragon matching a suit   R G H  red, green, white (soap) dragon
 * Marks apply to the groups written since the previous mark:
 *   a b c            1st / 2nd / 3rd suit colour (default a)     .bam .crak .dot   that exact suit
 *   ~  ^             digits are placeholders: x (or y) + digit - 1
 *   *  *2 *3 *4      any wind (W*) or any dragon (D*), the 2nd one, ...
 * Rare: `3<x-1>` is three of (x - 1), for offsets a digit cannot show; `_` joins two groups that would merge (0_0).
 */
import type { HandGroup, NumberRef, SuitRef, TilePattern } from '../../card';
import type { TileNumber } from '../../core';

export type ParsedHandText = { ok: true; groups: HandGroup[] } | { ok: false; error: string };

export const MAX_GROUPS = 14;

interface Marks {
  suit?: SuitRef;
  shift?: 'x' | 'y';
  any?: number;
}
interface Run {
  /** '#' = a number written out as <x-1>; see `n`. */
  char: string;
  size: number;
  n?: NumberRef;
}

const takesSuit = (char: string) => /[1-9D#]/.test(char);
const EXPLICIT = /^([1-6])<([xy])(?:([+-])([1-8]))?>/i;
const MARK = /^(\.(?:bam|crak|dot)|[abc]|~|\^|\*[1-4]?)/i;

class TextError extends Error {}

function tileFor({ char, n }: Run, marks: Marks): TilePattern {
  if (n !== undefined) return { t: 'number', suit: marks.suit ?? 'a', n };
  if (char >= '1' && char <= '9') {
    const suit = marks.suit ?? 'a';
    const digit = Number(char) as TileNumber;
    if (!marks.shift) return { t: 'number', suit, n: digit };
    return { t: 'number', suit, n: digit === 1 ? { v: marks.shift } : { v: marks.shift, plus: digit - 1 } };
  }
  if (char === 'D') {
    if (marks.any === undefined) return { t: 'dragon', suit: marks.suit ?? 'a' };
    if (marks.any > 3) throw new TextError('There are only 3 dragons');
    return { t: 'dragon', dragon: `any${marks.any as 1 | 2 | 3}` };
  }
  if (char === 'W' && marks.any !== undefined) return { t: 'wind', wind: `any${marks.any as 1 | 2 | 3 | 4}` };
  if (char === '0') return { t: 'zero' };
  if (char === 'F') return { t: 'flower' };
  if (char === 'R') return { t: 'dragon', dragon: 'red' };
  if (char === 'G') return { t: 'dragon', dragon: 'green' };
  if (char === 'H') return { t: 'dragon', dragon: 'white' };
  return { t: 'wind', wind: char as 'N' | 'E' | 'W' | 'S' };
}

/** One space-separated word. */
function parseWord(word: string): HandGroup[] {
  const groups: HandGroup[] = [];
  let pending: Run[] = [];
  let at = 0;

  const flush = (marks: Marks) => {
    if (marks.suit !== undefined && !pending.some((r) => takesSuit(r.char))) {
      throw new TextError(`A suit letter in "${word}" has nothing to colour`);
    }
    if (marks.shift && !pending.some((r) => /[1-9]/.test(r.char))) {
      throw new TextError(`"${word}" has no numbers to shift`);
    }
    if (marks.any !== undefined && !pending.some((r) => r.char === 'W' || r.char === 'D')) {
      throw new TextError('* only goes after W (any wind) or D (any dragon)');
    }
    for (const run of pending) {
      if (run.size > 6) throw new TextError(`At most 6 of one tile in a group ("${word}")`);
      const group: HandGroup = { size: run.size as HandGroup['size'], tile: tileFor(run, marks) };
      if (groups.length > 0) group.joined = true;
      groups.push(group);
    }
    pending = [];
  };

  while (at < word.length) {
    const char = word[at].toUpperCase();
    const explicit = EXPLICIT.exec(word.slice(at));
    if (explicit) {
      const v = explicit[2].toLowerCase() as 'x' | 'y';
      const plus = Number(`${explicit[3] ?? '+'}${explicit[4] ?? 0}`);
      pending.push({ char: '#', size: Number(explicit[1]), n: plus ? { v, plus } : { v } });
      at += explicit[0].length;
      continue;
    }
    if (char === '_' && at > 0) {
      flush({});
      at++;
      continue;
    }
    if (/[0-9FNEWSDRGH]/.test(char)) {
      let size = 0;
      while (at < word.length && word[at].toUpperCase() === char) {
        size++;
        at++;
      }
      pending.push({ char, size });
      continue;
    }
    if (pending.length === 0) throw new TextError(`Don't know "${word.slice(at)}"`);
    const marks: Marks = {};
    let match: RegExpExecArray | null;
    while ((match = MARK.exec(word.slice(at)))) {
      const mark = match[1].toLowerCase();
      if (mark === '~' || mark === '^') marks.shift = mark === '~' ? 'x' : 'y';
      else if (mark.startsWith('*')) marks.any = Number(mark[1] ?? 1);
      else marks.suit = (mark.startsWith('.') ? mark.slice(1) : mark) as SuitRef;
      at += match[0].length;
    }
    if (at < word.length && !/[0-9FNEWSDRGH_]/i.test(word[at])) throw new TextError(`Don't know "${word[at]}"`);
    flush(marks);
  }
  if (pending.length) flush({});
  return groups;
}

export function parseHandText(text: string): ParsedHandText {
  try {
    const groups = text.split(/[\s,]+/).filter(Boolean).flatMap(parseWord);
    if (groups.length > MAX_GROUPS) throw new TextError('Too many groups for 14 tiles');
    return { ok: true, groups };
  } catch (error) {
    if (error instanceof TextError) return { ok: false, error: error.message };
    throw error;
  }
}

interface Piece {
  body: string;
  suit: SuitRef | null;
  extra: string;
  joined: boolean;
}

function piece(group: HandGroup): Piece {
  const { tile, size } = group;
  let char: string;
  let suit: SuitRef | null = null;
  let extra = '';
  switch (tile.t) {
    case 'number': {
      suit = tile.suit;
      if (typeof tile.n === 'number') char = String(tile.n);
      else {
        const digit = (tile.n.plus ?? 0) + 1;
        if (digit < 1 || digit > 9) {
          return { body: `${size}<${tile.n.v}${digit > 9 ? '+' : ''}${digit - 1}>`, suit, extra, joined: !!group.joined };
        }
        char = String(digit);
        extra = tile.n.v === 'x' ? '~' : '^';
      }
      break;
    }
    case 'dragon':
      if ('suit' in tile) {
        char = 'D';
        suit = tile.suit;
      } else if (tile.dragon === 'red') char = 'R';
      else if (tile.dragon === 'green') char = 'G';
      else if (tile.dragon === 'white') char = 'H';
      else {
        char = 'D';
        extra = tile.dragon === 'any1' ? '*' : `*${tile.dragon.slice(3)}`;
      }
      break;
    case 'wind':
      if (tile.wind.length === 1) char = tile.wind;
      else {
        char = 'W';
        extra = tile.wind === 'any1' ? '*' : `*${tile.wind.slice(3)}`;
      }
      break;
    case 'zero':
      char = '0';
      break;
    case 'flower':
      char = 'F';
      break;
  }
  return { body: char.repeat(size), suit, extra, joined: !!group.joined };
}

const suitMark = (suit: SuitRef) => (suit.length === 1 ? suit : `.${suit}`);

/** One word: runs that can share a mark are written together with the mark after them, as in 2468b. */
function writeWord(word: readonly Piece[]): string {
  const parts: { body: string; suit: SuitRef | null; extra: string; last: string }[] = [];
  for (const p of word) {
    const part = parts[parts.length - 1];
    const char = p.body[0];
    // Equal neighbours would read as one bigger group.
    const fits = part && part.last !== char && part.extra === p.extra && (!part.extra || part.suit === p.suit);
    if (fits && (!part.suit || !p.suit || part.suit === p.suit)) {
      part.body += p.body;
      part.suit ??= p.suit;
      part.last = char;
    } else parts.push({ body: p.body, suit: p.suit, extra: p.extra, last: char });
  }
  return parts.reduce((out, { body, suit, extra }, i) => {
    const mark = (suit && (suit !== 'a' || parts.length > 1) ? suitMark(suit) : '') + extra;
    const next = parts[i + 1];
    // Unmarked runs would take the next mark, and "D*" before a 1 would become "D*1".
    const apart = next && (!mark || (extra === '*' && /[1-4]/.test(next.body[0])));
    return out + body + mark + (apart ? '_' : '');
  }, '');
}

function write(pieces: Piece[]): string {
  const words: Piece[][] = [];
  for (const p of pieces) {
    if (p.joined && words.length) words[words.length - 1].push(p);
    else words.push([p]);
  }
  return words.map(writeWord).join(' ');
}

/** Text that `parseHandText` reads back as exactly these groups. */
export const formatHandText = (groups: readonly HandGroup[]): string => write(groups.map(piece));
