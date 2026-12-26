/**
 * A whole card as plain text, one hand per line, close to how the paper card prints it:
 *
 *   Card: My 2026 card
 *   By: Rose
 *
 *   # 2468
 *   FF 2222 44 6666 88 X 25 (Any 1 suit)
 *   222 444b 666 888b FF [any even] C 30
 *
 * Tiles use the notation in quickEntry.ts. After them, in any order: `X 25` or `C 30`; a note in ( ); and
 *   [any]                   digits are samples: any numbers with the same spacing (111 222 333 = any run)
 *   [any odd] [any 1 3 5]   the same, and what the lowest number may be
 *   [x odd] [y 2 4]         limits for the placeholders written with ~ and ^
 * A line starting with "or" takes X/C and points from the line above. Pure functions; the input is untrusted.
 */
import type { Card, CardHand, CardSection, NumberVar } from '../../card';
import type { TileNumber } from '../../core';
import { randomId } from './ids';
import { fromDraft, toDraft } from './handDraft';
import { formatHandText, parseHandText } from './quickEntry';
import { LIMITS } from './shape';
import { handProblems } from './validation';

export const MAX_TEXT_CHARS = 200_000;
const MAX_LINES = 3000;
const MAX_LINE_CHARS = 700;

const ODD: TileNumber[] = [1, 3, 5, 7, 9];
const EVEN: TileNumber[] = [2, 4, 6, 8];

// ───────────────────────────── Writing

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((n, i) => n === b[i]);
const numbersText = (list: readonly number[]) => (same(list, ODD) ? 'odd' : same(list, EVEN) ? 'even' : list.join(' '));
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The tiles and limits of a hand, without points and note. */
export function formatTiles(hand: CardHand): string {
  const draft = toDraft(hand);
  const parts = [formatHandText(draft.groups)];
  if (draft.anyNumbers) parts.push(draft.starts ? `[any ${numbersText(draft.starts)}]` : '[any]');
  else {
    for (const v of ['x', 'y'] as const) {
      const used = hand.groups.some((g) => g.tile.t === 'number' && typeof g.tile.n !== 'number' && g.tile.n.v === v);
      const only = hand.numberIn?.[v];
      if (used && only) parts.push(`[${v} ${numbersText(only)}]`);
    }
  }
  return parts.join(' ').trim();
}

export function formatHandLine(hand: CardHand): string {
  const note = hand.note ? oneLine(hand.note) : '';
  return `${formatTiles(hand)} ${hand.concealed ? 'C' : 'X'} ${hand.value}${note ? ` (${note})` : ''}`.trim();
}

export function formatCardText(card: Card): string {
  const lines = [`Card: ${oneLine(card.name)}`];
  if (card.author) lines.push(`By: ${oneLine(card.author)}`);
  if (card.description) lines.push(`About: ${oneLine(card.description)}`);
  for (const section of card.sections) {
    lines.push('', `# ${oneLine(section.name)}`.trim());
    for (const hand of card.hands) if (hand.section === section.id) lines.push(formatHandLine(hand));
  }
  return `${lines.join('\n')}\n`;
}

// ───────────────────────────── Reading one hand

export interface HandLine {
  groups: CardHand['groups'];
  numberIn?: CardHand['numberIn'];
  /** Missing when the line does not say. */
  concealed?: boolean;
  value?: number;
  note?: string;
}
export type ParsedHandLine = { ok: true; hand: HandLine } | { ok: false; error: string };

function numberList(text: string): TileNumber[] | null {
  const words = text.toLowerCase().replace(/^(?:from|starting at|start)\b/, '').split(/[\s,]+/).filter(Boolean);
  if (words.length === 1 && words[0] === 'odd') return ODD;
  if (words.length === 1 && words[0] === 'even') return EVEN;
  if (words.length === 0 || !words.every((w) => /^[1-9]$/.test(w))) return null;
  return [...new Set(words.map((w) => Number(w) as TileNumber))].sort((a, b) => a - b);
}

/** One hand as typed; X/C, points and note are optional here. Never throws. */
export function parseHandLine(input: string): ParsedHandLine {
  const bad = (error: string): ParsedHandLine => ({ ok: false, error });
  if (input.length > MAX_LINE_CHARS) return bad('This line is far too long for a hand');
  let rest = input;
  let note: string | undefined;
  const open = rest.indexOf('(');
  if (open >= 0) {
    const close = rest.lastIndexOf(')');
    const end = close > open ? close : rest.length;
    note = oneLine(rest.slice(open + 1, end)).slice(0, LIMITS.note) || undefined;
    rest = `${rest.slice(0, open)} ${rest.slice(end + 1)}`;
  }

  let any: { starts: TileNumber[] | null } | null = null;
  const numberIn: Partial<Record<NumberVar, TileNumber[]>> = {};
  let tagError = '';
  rest = rest.replace(/\[([^\]]*)\]?/g, (_, body: string) => {
    const tag = /^\s*(any|x|y)\b(.*)$/i.exec(body);
    const list = tag ? numberList(tag[2].replace(/^\s*(?:numbers?|run)\b|:/i, '').trim()) : null;
    const word = tag?.[1].toLowerCase();
    if (word === 'any' && (list || !tag![2].replace(/numbers?|run/i, '').trim())) any = { starts: list };
    else if ((word === 'x' || word === 'y') && list) numberIn[word] = list;
    else tagError ||= `Don't know [${body.trim().slice(0, 20)}]. Use [any], [any odd], [any even] or [any 1 3 5]`;
    return ' ';
  });
  if (tagError) return bad(tagError);

  rest = ` ${rest} `.replace(/[|,;]/g, ' ').replace(/\s[+=×–—-](?=\s)/g, ' ').trim();
  const tail = /(?:^|\s)(?:([XC])\s*(\d{1,4})|(\d{1,4})(?:\s*(X)|\s+(C)))$/i.exec(rest);
  const hand: HandLine = { groups: [] };
  if (tail) {
    rest = rest.slice(0, tail.index);
    hand.value = Number(tail[2] ?? tail[3]);
    hand.concealed = (tail[1] ?? tail[4] ?? tail[5]).toUpperCase() === 'C';
    if (hand.value < 1 || hand.value > LIMITS.value) return bad(`Points must be from 1 to ${LIMITS.value}`);
  }
  const tiles = parseHandText(rest);
  if (!tiles.ok) return tiles;
  hand.groups = tiles.groups;
  if (note) hand.note = note;
  if (any) {
    if (!tiles.groups.some((g) => g.tile.t === 'number' && typeof g.tile.n === 'number')) {
      return bad('[any] needs numbers to work on');
    }
    const { starts } = any as { starts: TileNumber[] | null };
    const built = fromDraft(
      { id: '', section: '', value: 1, concealed: false, groups: [], numberIn },
      { groups: tiles.groups, anyNumbers: true, starts },
    );
    hand.groups = built.groups;
    if (built.numberIn) hand.numberIn = built.numberIn;
  } else if (numberIn.x || numberIn.y) hand.numberIn = numberIn;
  return { ok: true, hand };
}

// ───────────────────────────── Reading a card

export interface TextProblem {
  /** 1-based. */
  line: number;
  message: string;
  /** true = the line could not be read and is not on the card. false = it is there, but the hand is unfinished. */
  skipped: boolean;
}
export interface ParsedCardText {
  name?: string;
  author?: string;
  description?: string;
  sections: CardSection[];
  hands: CardHand[];
  problems: TextProblem[];
}

const META = /^(card|name|by|author|about|description)\s*:\s*(.*)$/i;

/** The heading a line stands for, or null. `loose`: also accept headings without a # sign. */
function heading(line: string, loose: boolean): string | null {
  if (line.startsWith('==')) {
    // Not one regex: with "=" and spaces free to fall in several of its parts, a made-up line took minutes.
    let from = 0;
    let to = line.length;
    while (line[from] === '=') from++;
    while (to > from && line[to - 1] === '=') to--;
    return line.slice(from, to).trim();
  }
  const marked = /^#{1,6}\s+(.*)$|^#(.*)$/.exec(line);
  if (marked) return marked[1] ?? marked[2] ?? '';
  if (!loose) return null;
  if (/^[^:]{1,60}:$/.test(line)) return line.slice(0, -1);
  // "2468" or "13579" alone; "Consecutive Run": a word that is clearly not tiles.
  if (/^\d{3,9}$/.test(line)) return line;
  return line.split(/[\s&/,–-]+/).some((w) => /^[a-z]{3,}$/i.test(w) && /[^fnewsdrghxc]/i.test(w)) ? line : null;
}

/** Read card text. Bad lines are reported and skipped, never thrown. */
export function parseCardText(input: string): ParsedCardText {
  const out: ParsedCardText = { sections: [], hands: [], problems: [] };
  const report = (line: number, message: string, skipped = true) => out.problems.push({ line, message, skipped });
  if (input.length > MAX_TEXT_CHARS) {
    report(1, 'This text is far too long to be a card');
    return out;
  }
  const lines = input.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').split(/\r\n?|[\n\u2028\u2029]/);
  let section: CardSection | null = null;
  let previous: CardHand | null = null;

  const startSection = (name: string, line: number): boolean => {
    if (out.sections.length >= LIMITS.sections) {
      report(line, `A card can have at most ${LIMITS.sections} sections`);
      return false;
    }
    section = { id: randomId('s-'), name: oneLine(name).slice(0, LIMITS.sectionName) || 'Unnamed section' };
    out.sections.push(section);
    return true;
  };

  for (const [index, raw] of lines.entries()) {
    const at = index + 1;
    if (at > MAX_LINES) {
      report(at, 'Too many lines; the rest was left out');
      break;
    }
    let line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    // Before anything looks closer: links are read without a tap, so an odd line must stay cheap.
    if (line.length > MAX_LINE_CHARS) {
      report(at, 'This line is far too long for a hand');
      continue;
    }
    const meta: RegExpExecArray | null = out.sections.length ? null : META.exec(line);
    if (meta) {
      const key = meta[1].toLowerCase();
      if (key === 'card' || key === 'name') out.name = oneLine(meta[2]).slice(0, LIMITS.name);
      else if (key === 'by' || key === 'author') out.author = oneLine(meta[2]).slice(0, LIMITS.author);
      else out.description = oneLine(meta[2]).slice(0, LIMITS.description);
      continue;
    }
    const marked = heading(line, false);
    if (marked !== null) {
      startSection(marked, at);
      continue;
    }
    const or = /^[-–—]?\s*or\b\s*[-–—:]?\s*/i.exec(line);
    if (or) line = line.slice(or[0].length);

    const parsed = parseHandLine(line);
    const hasScore = parsed.ok && parsed.hand.value !== undefined;
    if (!or && !hasScore) {
      const title = heading(line, true);
      // A hand with a typo and a score is a bad hand, not a heading.
      if (title !== null && !/(?:^|\s)[XC]\s*\d{1,3}\s*(?:\(.*)?$/i.test(line)) {
        startSection(title, at);
        continue;
      }
    }
    if (!parsed.ok) {
      report(at, parsed.error);
      continue;
    }
    const { value, concealed, ...tiles } = parsed.hand;
    const like: CardHand | null = or ? previous : null;
    if (value === undefined && !like) {
      report(at, 'Add X or C and the points at the end, like X 25');
      continue;
    }
    if (out.hands.length >= LIMITS.hands) {
      report(at, `A card can have at most ${LIMITS.hands} hands; the rest was left out`);
      break;
    }
    if (!section && !startSection('Hands', at)) break;
    const hand: CardHand = {
      id: randomId('h-'),
      section: section!.id,
      ...tiles,
      value: value ?? like!.value,
      concealed: concealed ?? like!.concealed,
    };
    out.hands.push(hand);
    previous = hand;
    const problem = handProblems(hand)[0];
    if (problem?.severity === 'error') report(at, problem.message, false);
  }
  return out;
}

const tilesKey = (hand: CardHand) => JSON.stringify([hand.groups, hand.numberIn ?? null]);

/**
 * The card after its text was edited. Hands and sections that are still there keep their ids; a missing "Card:" line
 * keeps the old name.
 */
export function applyCardText(card: Card, parsed: ParsedCardText): Card {
  const oldSections = [...card.sections];
  const newId = new Map<string, string>();
  const sections = parsed.sections.map((s) => {
    const at = oldSections.findIndex((o) => (oneLine(o.name) || 'Unnamed section') === s.name);
    const id = at >= 0 ? oldSections.splice(at, 1)[0].id : s.id;
    newId.set(s.id, id);
    return { id, name: s.name };
  });
  const old = new Map<string, CardHand[]>();
  for (const hand of card.hands) {
    const key = tilesKey(hand);
    old.set(key, [...(old.get(key) ?? []), hand]);
  }
  const hands = parsed.hands.map((h) => {
    const section = newId.get(h.section)!;
    const twins = old.get(tilesKey(h)) ?? [];
    const at = Math.max(0, twins.findIndex((t) => t.section === section));
    return { ...h, id: twins.splice(at, 1)[0]?.id ?? h.id, section };
  });
  const next: Card = { ...card, name: parsed.name ?? card.name, sections, hands };
  if (parsed.author) next.author = parsed.author;
  else delete next.author;
  if (parsed.description) next.description = parsed.description;
  else delete next.description;
  return next;
}
