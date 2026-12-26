/** Live hand and card checks, on top of the card module's validator. */
import { validateCard, validateHand } from '../../card';
import type { Card, CardHand } from '../../card';

export const tileCount = (hand: Pick<CardHand, 'groups'>): number =>
  hand.groups.reduce((total, group) => total + group.size, 0);

export interface HandProblem {
  severity: 'error' | 'warning';
  message: string;
}

/** Hands are never changed in place, so each one is checked once. */
const problemsOf = new WeakMap<CardHand, readonly HandProblem[]>();

/** Player-friendly problems with a hand, worst first. Empty = good to play. */
export function handProblems(hand: CardHand): readonly HandProblem[] {
  let problems = problemsOf.get(hand);
  if (!problems) {
    problems = validateHand(hand)
      .map(({ severity, message }) => ({ severity, message }))
      .sort((a, b) => Number(a.severity === 'warning') - Number(b.severity === 'warning'));
    problemsOf.set(hand, problems);
  }
  return problems;
}

export const isPlayableHand = (hand: CardHand): boolean => handProblems(hand).every((p) => p.severity !== 'error');

/** `validateCard` refuses cards beyond this; it checks after the work, so untrusted cards are measured first. */
const MAX_VARIANTS = 500_000;

/** Ways to fill in the placeholders of a hand; an upper bound. */
function variantBound(hand: CardHand): number {
  const seen = new Set<string>();
  let ways = 1;
  const choose = (key: string, from: number) => {
    if (seen.has(key)) return;
    const used = [...seen].filter((k) => k[0] === key[0]).length;
    seen.add(key);
    ways *= Math.max(1, from - used);
  };
  for (const { tile } of hand.groups) {
    if ('suit' in tile && tile.suit.length === 1) choose(`s${tile.suit}`, 3);
    if (tile.t === 'number' && typeof tile.n !== 'number') choose(`n${tile.n.v}`, 9);
    if (tile.t === 'wind' && tile.wind.length > 1) choose(`w${tile.wind}`, 4);
    if (tile.t === 'dragon' && 'dragon' in tile && tile.dragon.startsWith('any')) choose(`d${tile.dragon}`, 3);
  }
  return ways;
}

/** A made-up card that would freeze the app: far beyond any real one. */
export const isTooComplex = (card: Card): boolean =>
  card.hands.reduce((total, hand) => total + variantBound(hand), 0) > MAX_VARIANTS;

/** Card-wide warnings that only `validateCard` knows about (e.g. the same hand written twice), keyed by hand id. */
export function cardWarnings(card: Card): Map<string, string> {
  const warnings = new Map<string, string>();
  for (const issue of validateCard(card).issues) {
    if (issue.severity === 'warning' && issue.handId) warnings.set(issue.handId, issue.message);
  }
  return warnings;
}

const checked = new WeakMap<Card, { card: Card | null; reason: string | null }>();

function checkPlayable(card: Card): { card: Card | null; reason: string | null } {
  let result = checked.get(card);
  if (result) return result;
  const hands = card.hands.filter(isPlayableHand);
  const sections = card.sections
    .filter((s) => hands.some((h) => h.section === s.id))
    .map((s) => ({ ...s, name: s.name.trim() || 'Unnamed section' }));
  const part: Card = { ...card, name: card.name.trim() || 'Untitled card', sections, hands };
  if (hands.length === 0) result = { card: null, reason: 'Finish at least one hand first.' };
  else {
    const verdict = validateCard(part);
    const error = verdict.issues.find((i) => i.severity === 'error');
    result = verdict.ok ? { card: part, reason: null } : { card: null, reason: error?.message ?? 'This card cannot be played.' };
  }
  checked.set(card, result);
  return result;
}

/**
 * The part of a card that can be played: unfinished or broken hands are left out, and blank names are filled in. The
 * result always passes `validateCard`, whole-card limits included. null = nothing playable; see `unplayableReason`.
 */
export const playableCard = (card: Card): Card | null => checkPlayable(card).card;

/** Why a card cannot be used in a game, for the player; null when it can. */
export const unplayableReason = (card: Card): string | null => checkPlayable(card).reason;
