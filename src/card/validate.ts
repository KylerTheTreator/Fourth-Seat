/** Validation of cards from anywhere: bundled, editor drafts, pasted links. Never throws. */
import { ALL_KINDS, KIND_COUNT, kindName } from '../core';
import type { TileNumber } from '../core';
import { COPIES, JOKER, assignmentLists, eachBuildable, handSignature, placeholdersOf, resolveGroup } from './compile';
import type { Card, CardHand, CardIssue, CardSection, CardValidation, GroupSize, HandGroup, NumberVar, TilePattern } from './types';

/** Limits that keep imported cards sane; far above any real card. */
export const CARD_LIMITS = { hands: 200, sections: 40, value: 999, id: 100, name: 60, text: 500, note: 160 } as const;

const HAND_TILES = 14;
type Obj = Record<string, unknown>;
type Report = (issue: Omit<CardIssue, 'severity'> & { severity?: CardIssue['severity'] }) => void;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(v: unknown, options: readonly T[]): v is T => options.includes(v as T);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const text = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : undefined;
const isId = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= CARD_LIMITS.id;

const SUIT_REFS = ['a', 'b', 'c', 'bam', 'crak', 'dot'] as const;
const WIND_REFS = ['any1', 'any2', 'any3', 'any4', 'N', 'E', 'W', 'S'] as const;
const DRAGON_REFS = ['any1', 'any2', 'any3', 'red', 'green', 'white'] as const;

/** Clean copy of a tile pattern, or null if it is not one. */
function cleanTile(v: unknown): TilePattern | null {
  if (!isObj(v)) return null;
  switch (v.t) {
    case 'number': {
      if (!oneOf(v.suit, SUIT_REFS)) return null;
      if (isInt(v.n, 1, 9)) return { t: 'number', suit: v.suit, n: v.n as TileNumber };
      if (!isObj(v.n) || !oneOf(v.n.v, ['x', 'y'] as const)) return null;
      if (v.n.plus !== undefined && !isInt(v.n.plus, -8, 8)) return null;
      return { t: 'number', suit: v.suit, n: v.n.plus ? { v: v.n.v, plus: v.n.plus } : { v: v.n.v } };
    }
    case 'wind':
      return oneOf(v.wind, WIND_REFS) ? { t: 'wind', wind: v.wind } : null;
    case 'dragon':
      if (v.suit !== undefined && v.dragon !== undefined) return null;
      if (oneOf(v.suit, SUIT_REFS)) return { t: 'dragon', suit: v.suit };
      return oneOf(v.dragon, DRAGON_REFS) ? { t: 'dragon', dragon: v.dragon } : null;
    case 'zero':
      return { t: 'zero' };
    case 'flower':
      return { t: 'flower' };
    default:
      return null;
  }
}

/** Variants a whole card may still use; below 0 = too many. */
interface Budget {
  left: number;
}

/** Checks one hand and returns a clean copy, or null when its shape is unusable. */
function checkHand(v: unknown, handId: string | undefined, report: Report, budget?: Budget): CardHand | null {
  const issue: Report = (i) => report({ handId, ...i });
  if (!isObj(v)) {
    issue({ code: 'schema', message: 'This hand is not readable.' });
    return null;
  }
  let ok = true;
  const bad = (message: string, groupIndex?: number) => {
    ok = false;
    issue({ code: 'schema', message, ...(groupIndex === undefined ? {} : { groupIndex }) });
  };
  if (!isId(v.id)) bad('This hand has no valid id.');
  if (typeof v.section !== 'string') bad('Choose a section for this hand.');
  if (typeof v.concealed !== 'boolean') bad('Choose whether the hand is exposed (X) or concealed (C).');
  if (!isInt(v.value, 1, CARD_LIMITS.value)) {
    ok = false;
    issue({ code: 'bad-value', message: `The value must be a whole number from 1 to ${CARD_LIMITS.value}.` });
  }

  if (!Array.isArray(v.groups)) {
    bad('This hand has no tile groups.');
    return null;
  }
  if (v.groups.length === 0) {
    issue({ code: 'empty', message: 'Add some tiles to this hand.' });
    return null;
  }
  if (v.groups.length > HAND_TILES) {
    issue({ code: 'tile-count', message: 'This hand has too many groups; a hand has exactly 14 tiles.' });
    return null;
  }
  const groups: HandGroup[] = [];
  v.groups.forEach((g: unknown, i) => {
    const tile = isObj(g) ? cleanTile(g.tile) : null;
    if (!isObj(g) || !tile) return bad(`Group ${i + 1} has no valid tile.`, i);
    if (!isInt(g.size, 1, 6)) return bad(`Group ${i + 1} must have 1 to 6 tiles.`, i);
    groups.push({ size: g.size as GroupSize, tile, ...(i > 0 && g.joined === true ? { joined: true } : {}) });
  });

  const numberIn: Partial<Record<NumberVar, TileNumber[]>> = {};
  if (v.numberIn !== undefined) {
    if (!isObj(v.numberIn)) bad('The number limits are not readable.');
    else {
      const used = placeholdersOf(groups).numberVars;
      for (const name of ['x', 'y'] as const) {
        const only = v.numberIn[name];
        if (only === undefined || !used.includes(name)) continue;
        if (!Array.isArray(only) || only.length === 0 || !only.every((n) => isInt(n, 1, 9))) {
          bad('Choose at least one number from 1 to 9 for the number limit.');
        } else numberIn[name] = [...new Set(only as TileNumber[])].sort((a, b) => a - b);
      }
    }
  }
  if (groups.length < v.groups.length) return null;

  const shape = { groups, ...(Object.keys(numberIn).length ? { numberIn } : {}) };
  const total = groups.reduce((n, g) => n + g.size, 0);
  if (total !== HAND_TILES) {
    ok = false;
    const gap = Math.abs(HAND_TILES - total);
    const fix = total < HAND_TILES ? `add ${gap} more` : `remove ${gap}`;
    issue({ code: 'tile-count', message: `This hand has ${total} ${total === 1 ? 'tile' : 'tiles'}. It needs exactly 14: ${fix}.` });
  }
  // Counted before they are tried, and for impossible hands too: those try every single variant.
  if (budget && (budget.left -= rawVariants(shape)) < 0) return null;
  const problem = whyInfeasible(shape);
  if (problem) {
    ok = false;
    issue({ code: 'infeasible', ...problem });
  }
  if (!ok) return null;
  const note = text(v.note, CARD_LIMITS.note);
  return {
    id: v.id as string,
    section: v.section as string,
    groups: shape.groups,
    value: v.value as number,
    concealed: v.concealed as boolean,
    ...(shape.numberIn ? { numberIn: shape.numberIn } : {}),
    ...(note ? { note } : {}),
  };
}

/** null if the set can build the hand; otherwise a player-friendly reason. */
function whyInfeasible(hand: Pick<CardHand, 'groups' | 'numberIn'>): { message: string; groupIndex?: number } | null {
  let buildable = false;
  eachBuildable(hand, () => (buildable = true));
  if (buildable) return null;

  const p = placeholdersOf(hand.groups);
  if (p.suitVars.length + p.suitLiterals.length > 3) {
    return { message: 'This hand uses more than 3 different suits. There are only Bams, Craks and Dots.' };
  }
  if (p.windVars.length + p.windLiterals.length > 4) return { message: 'This hand uses more than 4 different winds.' };
  if (p.dragonVars.length + p.dragonLiterals.length > 3) {
    return { message: 'This hand uses more than 3 different dragons.' };
  }
  const lists = assignmentLists(hand);
  if (lists.numbers.length === 0) {
    return { message: 'No numbers fit this pattern. Runs must stay between 1 and 9, and different numbers cannot be equal.' };
  }
  const a = { suits: lists.suits[0], numbers: lists.numbers[0], winds: lists.winds[0], dragons: lists.dragons[0] };
  const kinds = hand.groups.map((g) => resolveGroup(g, a));
  const low = new Array<number>(KIND_COUNT).fill(0);
  hand.groups.forEach((g, i) => {
    if (g.size < 3) low[kinds[i]] += g.size;
  });
  const over = low.findIndex((n, k) => n > COPIES[k]);
  if (over >= 0) {
    const name = kindName(ALL_KINDS[over]);
    return {
      message: `Not enough tiles: singles and pairs need ${low[over]} of the same tile (such as ${name}), but there are only ${COPIES[over]}. Jokers cannot be used there.`,
      groupIndex: hand.groups.findIndex((g, i) => g.size < 3 && kinds[i] === over),
    };
  }
  return { message: `Not enough tiles: this hand would need more than the ${COPIES[JOKER]} jokers in the set.` };
}

/** Collects issues; a hostile getter or a cyclic structure ends up as one 'schema' issue instead of an exception. */
function collect(run: (report: Report) => void): CardIssue[] {
  const issues: CardIssue[] = [];
  try {
    run((i) => issues.push({ ...i, severity: i.severity ?? 'error' }));
  } catch {
    issues.push({ severity: 'error', code: 'schema', message: 'This card could not be read.' });
  }
  return issues;
}

/** See index.ts. */
export function validateHand(hand: CardHand): CardIssue[] {
  return collect((report) => checkHand(hand, isId(hand?.id) ? hand.id : undefined, report));
}

/** Comparing whole expansions is only worth it for hands of a normal size. */
const MAX_SIGNATURE_VARIANTS = 3000;
/**
 * Stops a malicious link from freezing the app: bots weigh every variant at every move, which at 380,000 of them took
 * seconds per move and half a gigabyte on a laptop. The practice card needs about 2,000; an extreme real hand 648; one
 * hand with every placeholder there is, 62,208.
 */
const MAX_CARD_VARIANTS = 100_000;

/** Number of ways to fill in the placeholders, before removing duplicates and unbuildable ones. */
function rawVariants(hand: Pick<CardHand, 'groups' | 'numberIn'>): number {
  const lists = assignmentLists(hand);
  return lists.suits.length * lists.numbers.length * lists.winds.length * lists.dragons.length;
}

/** More ways to fill in the placeholders than `validateCard` accepts for one card. Cheap; the hands must be well formed. */
export function tooManyVariants(hands: readonly Pick<CardHand, 'groups' | 'numberIn'>[]): boolean {
  let total = 0;
  return hands.some((hand) => (total += rawVariants(hand)) > MAX_CARD_VARIANTS);
}

function checkCard(input: unknown, report: Report): Card | null {
  if (!isObj(input)) {
    report({ code: 'schema', message: 'This is not a Mahjong card.' });
    return null;
  }
  if (input.schemaVersion !== 1) {
    report({
      code: 'schema',
      message:
        typeof input.schemaVersion === 'number' && input.schemaVersion > 1
          ? 'This card was made with a newer version of the app. Refresh the app and try again.'
          : 'This is not a Mahjong card.',
    });
    return null;
  }
  if (!isId(input.id)) report({ code: 'schema', message: 'The card has no valid id.' });
  const name = text(input.name, CARD_LIMITS.name);
  if (!name) report({ code: 'schema', message: 'Give the card a name.' });

  const sections: CardSection[] = [];
  const sectionIds = new Set<string>();
  if (!Array.isArray(input.sections)) report({ code: 'schema', message: 'The card has no sections.' });
  else if (input.sections.length > CARD_LIMITS.sections) {
    report({ code: 'schema', message: `A card can have at most ${CARD_LIMITS.sections} sections.` });
  } else {
    input.sections.forEach((s: unknown, i) => {
      const sectionName = isObj(s) ? text(s.name, CARD_LIMITS.name) : undefined;
      if (!isObj(s) || !isId(s.id)) return report({ code: 'schema', message: `Section ${i + 1} is not readable.` });
      if (!sectionName) report({ code: 'schema', message: `Give section ${i + 1} a name.` });
      if (sectionIds.has(s.id)) return report({ code: 'duplicate-id', message: `Two sections share the id "${s.id}".` });
      sectionIds.add(s.id);
      sections.push({ id: s.id, name: sectionName ?? s.id });
    });
  }

  const hands: CardHand[] = [];
  if (!Array.isArray(input.hands)) {
    report({ code: 'schema', message: 'The card has no hands.' });
    return null;
  }
  if (input.hands.length === 0) report({ code: 'empty', message: 'Add at least one hand to this card.' });
  if (input.hands.length > CARD_LIMITS.hands) {
    report({ code: 'schema', message: `A card can have at most ${CARD_LIMITS.hands} hands.` });
    return null;
  }
  const ids = new Set<string>();
  const signatures = new Map<string, string>();
  /** Hands seen so far per section: the editor numbers them that way. */
  const inSection = new Map<string, number>();
  const budget: Budget = { left: MAX_CARD_VARIANTS };
  for (const h of input.hands as unknown[]) {
    const id = isObj(h) && isId(h.id) ? h.id : undefined;
    if (id !== undefined) {
      if (ids.has(id)) report({ code: 'duplicate-id', handId: id, message: `Two hands share the id "${id}".` });
      ids.add(id);
    }
    const hand = checkHand(h, id, report, budget);
    if (budget.left < 0) {
      report({ code: 'schema', message: 'This card has too many hands with a lot of "any" choices.' });
      return null;
    }
    if (isObj(h) && typeof h.section === 'string' && !sectionIds.has(h.section)) {
      report({ code: 'unknown-section', handId: id, message: 'This hand belongs to a section that is not on the card.' });
    }
    const at = isObj(h) && typeof h.section === 'string' ? (inSection.get(h.section) ?? 0) + 1 : 1;
    if (isObj(h) && typeof h.section === 'string') inSection.set(h.section, at);
    if (!hand) continue;
    hands.push(hand);
    if (rawVariants(hand) > MAX_SIGNATURE_VARIANTS) continue;
    const signature = handSignature(hand);
    const first = signatures.get(signature);
    if (first === undefined) signatures.set(signature, `hand ${at} in ${sections.find((s) => s.id === hand.section)?.name ?? 'another section'}`);
    else {
      report({
        severity: 'warning', code: 'duplicate-hand', handId: id,
        message: `This is the same as ${first}.`,
      });
    }
  }
  const author = text(input.author, CARD_LIMITS.name);
  const description = text(input.description, CARD_LIMITS.text);
  return {
    schemaVersion: 1,
    id: input.id as string,
    name: name ?? '',
    ...(author ? { author } : {}),
    ...(description ? { description } : {}),
    sections,
    hands,
  };
}

/** See index.ts. */
export function validateCard(input: unknown): CardValidation {
  let card: Card | null = null;
  const issues = collect((report) => {
    card = checkCard(input, report);
  });
  if (!card || issues.some((i) => i.severity === 'error')) return { ok: false, issues };
  return { ok: true, card, issues };
}
