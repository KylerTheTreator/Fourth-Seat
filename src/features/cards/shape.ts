/**
 * Structural check for card data that cannot be trusted: stored JSON, links, pasted codes, files.
 * It returns a fresh object holding only known fields with legal types. It does NOT judge whether hands are
 * complete or playable (drafts are allowed); that is `validateCard`'s job.
 */
import { CARD_LIMITS, CARD_SCHEMA_VERSION } from '../../card';
import type { Card, CardHand, CardSection, HandGroup, NumberRef, NumberVar, TilePattern } from '../../card';
import type { TileNumber } from '../../core';

/** The validator's limits, so that whatever is stored here can also pass `validateCard`. */
export const NEWER_VERSION = 'This card was made with a newer version of the app';

export const LIMITS = {
  name: CARD_LIMITS.name,
  author: CARD_LIMITS.name,
  description: CARD_LIMITS.text,
  note: CARD_LIMITS.note,
  sectionName: CARD_LIMITS.name,
  id: CARD_LIMITS.id,
  sections: CARD_LIMITS.sections,
  hands: CARD_LIMITS.hands,
  /** The editor stops at 14 groups; a little slack keeps odd imports editable. */
  groups: 24,
  value: CARD_LIMITS.value,
} as const;

export type ParsedCard = { ok: true; card: Card } | { ok: false; error: string };

class ShapeError extends Error {}

const fail = (message: string): never => {
  throw new ShapeError(message);
};

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(`${what} is not readable`);
  return value as Record<string, unknown>;
}

function list(value: unknown, max: number, what: string): unknown[] {
  if (!Array.isArray(value)) return fail(`${what} is missing`);
  if (value.length > max) fail(`Too many ${what.toLowerCase()}`);
  return value;
}

function text(value: unknown, max: number, what: string): string {
  if (typeof value !== 'string') return fail(`${what} is not text`);
  return value.slice(0, max);
}

const optionalText = (value: unknown, max: number, what: string): string | undefined =>
  value === undefined || value === null || value === '' ? undefined : text(value, max, what);

function ident(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length > LIMITS.id || !/^[\w:.-]+$/.test(value) || value === '__proto__') {
    return fail(`${what} has a bad id`);
  }
  return value;
}

function oneOf<T extends string>(value: unknown, options: readonly T[], what: string): T {
  return options.includes(value as T) ? (value as T) : fail(`Unknown ${what}`);
}

function integer(value: unknown, min: number, max: number, what: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) fail(`Bad ${what}`);
  return value as number;
}

const SUIT_REFS = ['a', 'b', 'c', 'bam', 'crak', 'dot'] as const;
const WIND_REFS = ['N', 'E', 'W', 'S', 'any1', 'any2', 'any3', 'any4'] as const;
const DRAGON_REFS = ['red', 'green', 'white', 'any1', 'any2', 'any3'] as const;

function numberRef(value: unknown): NumberRef {
  if (typeof value === 'number') return integer(value, 1, 9, 'tile number') as TileNumber;
  const source = record(value, 'A tile number');
  const v = oneOf(source.v, ['x', 'y'] as const, 'number placeholder');
  const plus = source.plus === undefined ? 0 : integer(source.plus, -8, 8, 'number offset');
  return plus === 0 ? { v } : { v, plus };
}

function tilePattern(value: unknown): TilePattern {
  const source = record(value, 'A tile');
  switch (source.t) {
    case 'number':
      return { t: 'number', suit: oneOf(source.suit, SUIT_REFS, 'suit'), n: numberRef(source.n) };
    case 'wind':
      return { t: 'wind', wind: oneOf(source.wind, WIND_REFS, 'wind') };
    case 'dragon':
      return source.suit !== undefined
        ? { t: 'dragon', suit: oneOf(source.suit, SUIT_REFS, 'suit') }
        : { t: 'dragon', dragon: oneOf(source.dragon, DRAGON_REFS, 'dragon') };
    case 'zero':
      return { t: 'zero' };
    case 'flower':
      return { t: 'flower' };
    default:
      return fail('Unknown tile type');
  }
}

function handGroup(value: unknown): HandGroup {
  const source = record(value, 'A group');
  const group: HandGroup = {
    size: integer(source.size, 1, 6, 'group size') as HandGroup['size'],
    tile: tilePattern(source.tile),
  };
  if (source.joined === true) group.joined = true;
  return group;
}

function numberIn(value: unknown): CardHand['numberIn'] {
  if (value === undefined) return undefined;
  const source = record(value, 'A number limit');
  const out: Partial<Record<NumberVar, TileNumber[]>> = {};
  for (const v of ['x', 'y'] as const) {
    if (source[v] === undefined) continue;
    const numbers = list(source[v], 9, 'Numbers').map((n) => integer(n, 1, 9, 'number limit') as TileNumber);
    if (numbers.length) out[v] = [...new Set(numbers)].sort((a, b) => a - b);
  }
  return out.x || out.y ? out : undefined;
}

/** Make `id` unique within `seen` (and record it). */
function unique(id: string, seen: Set<string>): string {
  let candidate = id;
  for (let i = 2; seen.has(candidate); i++) candidate = `${id.slice(0, LIMITS.id - 6)}-${i}`;
  seen.add(candidate);
  return candidate;
}

function read(input: unknown): Card {
  const source = record(input, 'The card');
  if (source.schemaVersion !== CARD_SCHEMA_VERSION) {
    fail(
      typeof source.schemaVersion === 'number' && source.schemaVersion > CARD_SCHEMA_VERSION
        ? NEWER_VERSION
        : 'This is not a Mahjong card',
    );
  }

  const sectionIds = new Set<string>();
  const sections: CardSection[] = list(source.sections, LIMITS.sections, 'Sections').map((value) => {
    const section = record(value, 'A section');
    return {
      id: unique(ident(section.id, 'A section'), sectionIds),
      name: text(section.name, LIMITS.sectionName, 'A section name'),
    };
  });

  const handIds = new Set<string>();
  const hands: CardHand[] = list(source.hands, LIMITS.hands, 'Hands').map((value) => {
    const raw = record(value, 'A hand');
    const id = unique(ident(raw.id, 'A hand'), handIds);
    let section = ident(raw.section, 'A hand section');
    if (!sectionIds.has(section)) {
      section = 'other';
      if (!sectionIds.has(section)) {
        sectionIds.add(section);
        sections.push({ id: section, name: 'Other' });
      }
    }
    if (typeof raw.concealed !== 'boolean') fail('A hand does not say X or C');
    const hand: CardHand = {
      id,
      section,
      groups: list(raw.groups, LIMITS.groups, 'Groups').map(handGroup),
      value: integer(raw.value, 1, LIMITS.value, 'hand value'),
      concealed: raw.concealed as boolean,
    };
    const limits = numberIn(raw.numberIn);
    if (limits) hand.numberIn = limits;
    const note = optionalText(raw.note, LIMITS.note, 'A note');
    if (note) hand.note = note;
    return hand;
  });

  const card: Card = {
    schemaVersion: CARD_SCHEMA_VERSION,
    id: ident(source.id, 'The card'),
    name: text(source.name, LIMITS.name, 'The card name'),
    sections,
    hands,
  };
  const author = optionalText(source.author, LIMITS.author, 'The author');
  if (author) card.author = author;
  const description = optionalText(source.description, LIMITS.description, 'The description');
  if (description) card.description = description;
  return card;
}

/** Never throws. */
export function parseCardShape(input: unknown): ParsedCard {
  try {
    return { ok: true, card: read(input) };
  } catch (error) {
    return { ok: false, error: error instanceof ShapeError ? error.message : 'This card could not be read' };
  }
}
