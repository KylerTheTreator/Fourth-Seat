/** How a hand is printed on the paper-style card: coloured chunks and the wording in parentheses. */
import type { TileNumber } from '../core';
import { assignmentLists, eachBuildable, placeholdersOf } from './compile';
import type { Assignment } from './compile';
import type { CardHand, HandGroup, NotationToken, NumberVar, SuitRef } from './types';

/** Placeholder values to print: the first buildable assignment, or a rough one for unfinished drafts. */
function sampleOf(hand: CardHand): Assignment {
  let sample: Assignment | undefined;
  eachBuildable(hand, (_, a) => {
    sample = a;
    return true;
  });
  if (sample) return sample;
  const lists = assignmentLists(hand);
  return {
    suits: {},
    numbers: lists.numbers[0] ?? {},
    winds: lists.winds[0] ?? {},
    dragons: {},
  };
}

function glyph({ tile }: HandGroup, a: Assignment): string {
  switch (tile.t) {
    case 'number': {
      if (typeof tile.n === 'number') return String(tile.n);
      const n = (a.numbers[tile.n.v] ?? (tile.n.v === 'x' ? 1 : 2)) + (tile.n.plus ?? 0);
      return n >= 1 && n <= 9 ? String(n) : '?';
    }
    case 'wind':
      if (tile.wind === 'any1' || tile.wind === 'any2' || tile.wind === 'any3' || tile.wind === 'any4') {
        return a.winds[tile.wind] ?? '?';
      }
      return tile.wind;
    case 'dragon':
      if ('suit' in tile) return 'D';
      if (tile.dragon === 'red') return 'R';
      if (tile.dragon === 'green') return 'G';
      return tile.dragon === 'white' ? '0' : 'D';
    case 'zero':
      return '0';
    case 'flower':
      return 'F';
  }
}

const COLORS = ['suit1', 'suit2', 'suit3'] as const;

/** See index.ts. */
export function handNotation(hand: CardHand): NotationToken[] {
  const sample = sampleOf(hand);
  const suits: SuitRef[] = [];
  return hand.groups.map((group, groupIndex) => {
    let color: NotationToken['color'] = 'neutral';
    if ('suit' in group.tile) {
      if (!suits.includes(group.tile.suit)) suits.push(group.tile.suit);
      color = COLORS[suits.indexOf(group.tile.suit)] ?? 'neutral';
    }
    return {
      groupIndex,
      text: glyph(group, sample).repeat(group.size),
      color,
      joined: groupIndex > 0 && group.joined === true,
    };
  });
}

/** The printed line as plain text, e.g. 'FF 2222 NEWS'. For search, screen readers and logs. */
export function handText(hand: CardHand): string {
  return handNotation(hand).reduce((s, t) => s + (t.joined || s === '' ? '' : ' ') + t.text, '');
}

const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
const list = (items: readonly (string | number)[], word: string) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;

function numberWords(hand: CardHand): string[] {
  const offsets: Record<NumberVar, number[]> = { x: [], y: [] };
  const uses: Record<NumberVar, number> = { x: 0, y: 0 };
  for (const { tile } of hand.groups) {
    if (tile.t !== 'number' || typeof tile.n === 'number') continue;
    uses[tile.n.v]++;
    const plus = tile.n.plus ?? 0;
    if (!offsets[tile.n.v].includes(plus)) offsets[tile.n.v].push(plus);
  }
  const vars = (['x', 'y'] as const).filter((v) => uses[v] > 0);
  const same = (a: readonly number[] | undefined, b: readonly number[]) =>
    a !== undefined && a.length === b.length && b.every((n) => a.includes(n as TileNumber));
  if (vars.length === 2 && vars.every((v) => offsets[v].length === 1 && !hand.numberIn?.[v])) {
    return ['any 2 different numbers'];
  }
  return vars.map((v, i) => {
    const run = [...offsets[v]].sort((a, b) => a - b);
    const only = hand.numberIn?.[v];
    const other = i > 0 ? 'other ' : '';
    if (run.length === 1) {
      const parity = same(only, [1, 3, 5, 7, 9]) ? 'odd ' : same(only, [2, 4, 6, 8]) ? 'even ' : '';
      const words = uses[v] > 1 ? `any ${other}like ${parity}numbers` : `any ${other}${parity}number`;
      return only && !parity ? `${words} (${list(only.map((n) => n + run[0]), 'or')})` : words;
    }
    const from = only ? `, starting at ${list(only.map((n) => n + run[0]), 'or')}` : '';
    if (run.every((n, j) => n === run[0] + j)) return `any ${other}${run.length} consecutive numbers${from}`;
    return `any numbers spaced like ${run.map((n) => n - run[0] + 1).join('-')}${from}`;
  });
}

/** See index.ts. */
export function describeHand(hand: CardHand): string {
  const parts = numberWords(hand);
  const numberSuits: SuitRef[] = [];
  const dragonSuits: SuitRef[] = [];
  for (const { tile } of hand.groups) {
    if (!('suit' in tile)) continue;
    const refs = tile.t === 'number' ? numberSuits : dragonSuits;
    if (!refs.includes(tile.suit)) refs.push(tile.suit);
  }
  const names = { bam: 'Bams', crak: 'Craks', dot: 'Dots' } as const;
  const isLiteral = (s: SuitRef): s is keyof typeof names => s in names;
  const literal = numberSuits.filter(isLiteral);
  const free = numberSuits.length - literal.length;
  if (literal.length > 0) parts.push(`${list(literal.map((s) => names[s]), 'and')}${free ? '' : ' only'}`);
  if (free > 0) parts.push(`any ${free} ${literal.length ? 'other ' : ''}${plural(free, 'suit')}`);

  const matching = dragonSuits.filter((s) => numberSuits.includes(s)).length;
  const opposite = dragonSuits.length - matching;
  const p = placeholdersOf(hand.groups);
  let anyDragons = p.dragonVars.length;
  if (matching > 0) parts.push(`matching ${plural(matching, 'dragon')}`);
  if (opposite > 0) {
    if (numberSuits.length === 0) anyDragons += opposite;
    else if (numberSuits.length === 2) parts.push('dragon of the third suit');
    else parts.push(opposite === 1 ? 'an opposite dragon' : 'both opposite dragons');
  }
  if (anyDragons > 0) parts.push(anyDragons === 1 ? 'any dragon' : `${anyDragons === 3 ? 'all' : 'any'} ${anyDragons} dragons`);
  if (p.windVars.length > 0) parts.push(p.windVars.length === 1 ? 'any wind' : `${p.windVars.length === 4 ? 'all' : 'any'} ${p.windVars.length} winds`);
  if (hand.groups.some((g) => g.tile.t === 'zero' || (g.tile.t === 'dragon' && 'dragon' in g.tile && g.tile.dragon === 'white'))) {
    parts.push('0 is Soap');
  }
  if (parts.length === 0) return 'Exactly as shown';
  const text = parts.join(', ');
  return text[0].toUpperCase() + text.slice(1);
}

/** Text to print in parentheses beside a hand: the author's note, or generated wording. */
export const handNote = (hand: CardHand): string => hand.note?.trim() || describeHand(hand);
