/**
 * Public API of the card module.  Owner: Card team.
 * All functions are pure. Tiles are passed as kinds, not physical ids: `rack.map(kindOf)`.
 * Hands are compiled once and cached per object, so treat cards as immutable: copy a hand to edit it.
 */
import type { Card, CardHand } from './types';
import { CHALLENGE_CARD } from './challengeCard';
import { PRACTICE_CARD } from './practiceCard';
import { STARTER_CARD } from './starterCard';

export * from './types';

/** Cards shipped with the app; the first one is the default. */
export const BUNDLED_CARDS: readonly Card[] = [PRACTICE_CARD, STARTER_CARD, CHALLENGE_CARD];

/**
 * validateCard(input): validate any value (parsed JSON, editor draft, imported link). Never throws.
 * validateHand(hand): one hand, for live editor feedback. An empty array means valid.
 */
export { CARD_LIMITS, tooManyVariants, validateCard, validateHand } from './validate';

/** expandHand(hand): every distinct concrete version that can be built from the set. Memoised per hand object. */
export { expandHand } from './compile';

export {
  /**
   * findWinningHands(card, concealed, exposures): the card hands these 14 tiles win with, highest card value first;
   * empty = not Mahjong. Rules: docs/RULES.md R9.1.
   * `concealed` is the rack INCLUDING the winning tile (drawn or claimed); with exposures it must total 14.
   * Exposures must equal a whole group (same kind and size). C hands match only when `exposures` is empty.
   * For R9.3 compare payments, not values: a jokerless hand with `singlesAndPairs` false pays double.
   */
  findWinningHands,
  /** winningTiles(card, concealed, exposures): kinds (possibly 'J') that complete a 13-tile hand. */
  winningTiles,
  /**
   * handsMatchingExposures(card, exposures, publicTiles?): ids of X hands these exposures could still belong to.
   * Empty = dead hand (R10.1). No exposures = every X hand. With `publicTiles` (every discard including jokers, plus
   * the real tiles in OTHER players' exposures), hands that can no longer be completed by the public-information test
   * in R10.3 are left out too.
   */
  handsMatchingExposures,
  /**
   * analyzeHand(hand, tiles, exposures, knownDeadTiles?): analyse one hand. `tiles` = concealed tiles (any number,
   * normally 13 or 14). `knownDeadTiles` = everything visible elsewhere: discards (jokers too) and the REAL tiles in
   * other players' exposures. Leave out your own tiles, jokers in exposures (they can be exchanged back) and a discard
   * you could still claim.
   */
  analyzeHand,
  /**
   * analyzeCard(card, tiles, exposures, knownDeadTiles?, options?): the whole card, best first: possible, then
   * distance, then most live helpful tiles, then value. Well under 1 ms for a 55-hand card on a laptop.
   */
  analyzeCard,
} from './match';

/**
 * handNotation(hand): paper-card notation with colour groups. Works on unfinished drafts.
 * handText(hand): the same line as plain text. describeHand(hand): generated wording such as
 * 'Any 3 consecutive numbers, any 2 suits, matching dragons'. handNote(hand): what to print in parentheses.
 */
export { describeHand, handNotation, handNote, handText } from './notation';

/** true when no group has 3+ tiles (no jokers possible, no jokerless bonus). */
export const isSinglesAndPairs = (hand: CardHand): boolean => hand.groups.every((g) => g.size < 3);
