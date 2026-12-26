/** One decision's working set: the view digested, the difficulty's profile, and scoring helpers shared by all phases. */
import { createRng, kindOf } from '../core';
import type { Rng, TileId } from '../core';
import type { SeatView } from '../engine/types';
import type { Card } from '../card/types';
import { Evaluator } from './evaluate';
import type { EvaluatorOptions } from './evaluate';
import { kindAt, know, shape } from './know';
import type { Knowledge } from './know';
import { plansFor } from './plans';
import type { ExposedShape } from './plans';
import { PROFILES } from './profiles';
import type { Profile } from './profiles';
import type { BotContext } from './types';

export interface Mind {
  view: SeatView;
  card: Card;
  rng: Rng;
  profile: Profile;
  knowledge: Knowledge;
  /** Evaluator for the hands that still fit the own exposures plus `extra`. */
  evaluator(extra?: readonly ExposedShape[], options?: EvaluatorOptions): Evaluator;
}

export function openMind({ view, card, difficulty, rng, temper }: BotContext): Mind {
  const profile = PROFILES[difficulty];
  const knowledge = know(view);
  const taste = tasteOf(view, profile, temper);
  const own = view.seats[view.seat].exposures.map(shape);
  return {
    view, card, rng, profile, knowledge,
    evaluator: (extra = [], options = {}) => new Evaluator(knowledge, plansFor(card, [...own, ...extra]), profile, taste, options),
  };
}

/**
 * A private liking per card hand. It must be the same at every decision (bots keep no memory), so it comes from the
 * temper the session gives; failing that, from the seat and, once play has begun, the first discard of the game.
 */
function tasteOf(view: SeatView, profile: Profile, temper: string | undefined): (handId: string) => number {
  if (profile.taste === 0) return () => 1;
  const salt = temper ?? `${view.cardId}:${view.seat}:${view.discards[0]?.tile ?? ''}`;
  return (handId) => Math.exp(profile.taste * (2 * createRng(`${salt}:${handId}`).next() - 1));
}

/** One physical tile of the given kind from `tiles`. */
export const tileOfKind = (tiles: readonly TileId[], kind: number): TileId | undefined => tiles.find((t) => kindAt(t) === kind);

/** Remove one tile id. */
export const without = (tiles: readonly TileId[], tile: TileId): TileId[] => tiles.filter((t) => t !== tile);

export const isBlankTile = (tile: TileId): boolean => kindOf(tile) === 'X';
