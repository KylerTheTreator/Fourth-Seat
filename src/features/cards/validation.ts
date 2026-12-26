/** Live hand and card checks. Falls back to the tile count alone if the card module cannot judge a hand. */
import { validateCard, validateHand } from '../../card';
import type { Card, CardHand, CardIssue } from '../../card';

export const tileCount = (hand: Pick<CardHand, 'groups'>): number =>
  hand.groups.reduce((total, group) => total + group.size, 0);

/** Issues for one hand, apart from the tile count (see `handProblems`). */
function ruleIssues(hand: CardHand): CardIssue[] {
  try {
    return validateHand(hand).filter((issue) => issue.code !== 'tile-count' && issue.code !== 'empty');
  } catch {
    return [];
  }
}

export interface HandProblem {
  severity: 'error' | 'warning';
  message: string;
}

/** Player-friendly problems with a hand, worst first. Empty = good to play. */
export function handProblems(hand: CardHand): HandProblem[] {
  const count = tileCount(hand);
  const problems: HandProblem[] = [];
  if (count === 0) problems.push({ severity: 'error', message: 'No tiles yet' });
  else if (count < 14) problems.push({ severity: 'error', message: `${14 - count} more to make 14` });
  else if (count > 14) problems.push({ severity: 'error', message: `${count - 14} too many (14 tiles in a hand)` });
  // Rule checks on a half-typed hand would only be noise.
  else problems.push(...ruleIssues(hand).map(({ severity, message }) => ({ severity, message })));
  return problems.sort((a, b) => Number(a.severity === 'warning') - Number(b.severity === 'warning'));
}

export const isPlayableHand = (hand: CardHand): boolean => handProblems(hand).every((p) => p.severity !== 'error');

/** Card-wide warnings that only `validateCard` knows about (e.g. the same hand written twice), keyed by hand id. */
export function cardWarnings(card: Card): Map<string, string> {
  const warnings = new Map<string, string>();
  try {
    for (const issue of validateCard(card).issues) {
      if (issue.severity === 'warning' && issue.handId) warnings.set(issue.handId, issue.message);
    }
  } catch {
    // No card-wide checks available.
  }
  return warnings;
}

/** The part of a card that can be played: unfinished or broken hands are left out. null = nothing playable. */
export function playableCard(card: Card): Card | null {
  const hands = card.hands.filter(isPlayableHand);
  if (hands.length === 0) return null;
  const sections = card.sections.filter((s) => hands.some((h) => h.section === s.id));
  return { ...card, name: card.name.trim() || 'Untitled card', sections, hands };
}
