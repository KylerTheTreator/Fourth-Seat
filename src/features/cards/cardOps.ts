/** Pure edits to a whole card: hands and sections. */
import type { Card, CardHand, CardSection } from '../../card';
import { toDraft } from './handDraft';
import { randomId } from './ids';
import { LIMITS } from './shape';

/** A blank hand. Points and X/C carry over from `like` (the hand before it), else they are the usual ones. */
export function emptyHand(section: CardSection, like?: CardHand): CardHand {
  const pairs = /single|pair/i.test(section.name);
  return {
    id: randomId('h-'),
    section: section.id,
    groups: [],
    value: like?.value ?? (pairs ? 50 : 25),
    concealed: like?.concealed ?? pairs,
  };
}

/** Whether a blank hand should start with "any numbers" on: like the hand before it, or by the kind of section. */
export const startsWithAnyNumbers = (section: CardSection | undefined, before?: CardHand): boolean =>
  before ? toDraft(before).anyNumbers : /\blike\b|\bruns?\b|consecutive|quint/i.test(section?.name ?? '');

export const handsIn = (card: Card, section: string): CardHand[] => card.hands.filter((h) => h.section === section);

/** Add a hand after `afterId`, or at the end of its section. */
export function addHand(card: Card, hand: CardHand, afterId?: string): Card {
  if (card.hands.length >= LIMITS.hands) return card;
  const anchor = afterId ?? handsIn(card, hand.section).at(-1)?.id;
  const at = card.hands.findIndex((h) => h.id === anchor);
  const hands = [...card.hands];
  hands.splice(at < 0 ? hands.length : at + 1, 0, hand);
  return { ...card, hands };
}

export function updateHand(card: Card, hand: CardHand): Card {
  return { ...card, hands: card.hands.map((h) => (h.id === hand.id ? hand : h)) };
}

export function removeHand(card: Card, id: string): Card {
  return { ...card, hands: card.hands.filter((h) => h.id !== id) };
}

/** Another section for a hand; it goes to the end of it. */
export function moveToSection(card: Card, id: string, section: string): Card {
  const hand = card.hands.find((h) => h.id === id);
  if (!hand || hand.section === section) return card;
  return addHand(removeHand(card, id), { ...hand, section });
}

/** A copy right after the original, for "-or-" variants. */
export function duplicateHand(card: Card, id: string): { card: Card; id: string } {
  const source = card.hands.find((h) => h.id === id);
  if (!source) return { card, id };
  const copy = { ...structuredClone(source), id: randomId('h-') };
  return { card: addHand(card, copy, id), id: copy.id };
}

/** Swap a hand with its neighbour in the same section. */
export function moveHand(card: Card, id: string, step: -1 | 1): Card {
  const hand = card.hands.find((h) => h.id === id);
  if (!hand) return card;
  const peers = handsIn(card, hand.section);
  const other = peers[peers.findIndex((h) => h.id === id) + step];
  if (!other) return card;
  return { ...card, hands: card.hands.map((h) => (h.id === id ? other : h.id === other.id ? hand : h)) };
}

export function addSection(card: Card, name: string): Card {
  if (card.sections.length >= LIMITS.sections) return card;
  return { ...card, sections: [...card.sections, { id: randomId('s-'), name }] };
}

export function renameSection(card: Card, id: string, name: string): Card {
  return { ...card, sections: card.sections.map((s) => (s.id === id ? { ...s, name } : s)) };
}

export function moveSection(card: Card, id: string, step: -1 | 1): Card {
  const from = card.sections.findIndex((s) => s.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= card.sections.length) return card;
  const sections = [...card.sections];
  [sections[from], sections[to]] = [sections[to], sections[from]];
  return { ...card, sections };
}

/** Removes the section and its hands. */
export function removeSection(card: Card, id: string): Card {
  return {
    ...card,
    sections: card.sections.filter((s) => s.id !== id),
    hands: card.hands.filter((h) => h.section !== id),
  };
}
