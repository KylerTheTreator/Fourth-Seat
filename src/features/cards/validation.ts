/** Live hand and card checks, on top of the card module's validator. */
import { validateCard, validateHand } from '../../card';
import type { Card, CardHand } from '../../card';

export const tileCount = (hand: Pick<CardHand, 'groups'>): number =>
  hand.groups.reduce((total, group) => total + group.size, 0);

export interface HandProblem {
  severity: 'error' | 'warning';
  message: string;
}

/** Player-friendly problems with a hand, worst first. Empty = good to play. */
export function handProblems(hand: CardHand): HandProblem[] {
  return validateHand(hand)
    .map(({ severity, message }) => ({ severity, message }))
    .sort((a, b) => Number(a.severity === 'warning') - Number(b.severity === 'warning'));
}

export const isPlayableHand = (hand: CardHand): boolean => handProblems(hand).every((p) => p.severity !== 'error');

/** Card-wide warnings that only `validateCard` knows about (e.g. the same hand written twice), keyed by hand id. */
export function cardWarnings(card: Card): Map<string, string> {
  const warnings = new Map<string, string>();
  for (const issue of validateCard(card).issues) {
    if (issue.severity === 'warning' && issue.handId) warnings.set(issue.handId, issue.message);
  }
  return warnings;
}

/**
 * The part of a card that can be played: unfinished or broken hands are left out, and blank names are filled in, so the
 * result passes `validateCard`. null = nothing playable.
 */
export function playableCard(card: Card): Card | null {
  const hands = card.hands.filter(isPlayableHand);
  if (hands.length === 0) return null;
  const sections = card.sections
    .filter((s) => hands.some((h) => h.section === s.id))
    .map((s) => ({ ...s, name: s.name.trim() || 'Unnamed section' }));
  return { ...card, name: card.name.trim() || 'Untitled card', sections, hands };
}
